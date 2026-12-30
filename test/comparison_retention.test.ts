import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { connectWithSchema } from '../test-support/sqlite.ts';
import {
  deleteCliente,
  deleteComparativa,
  getComparativas,
  requireComparisonAccess,
  hasUnverifiedComparisons,
  purgeOldData,
  syncClientesEstadoAutomatico,
  updateClienteEstado,
} from '../src/js/db.ts';
import { HistoryNode, mountHistory } from '../test-support/history.ts';

function setup(t: TestContext) {
  const sql = connectWithSchema(t);
  sql.exec(`
    INSERT INTO clientes (id,nombre_empresa,cif,creado_en) VALUES
      (1,'Empresa','C1',datetime('now','-8 years')),
      (2,'Empresa','C2',datetime('now','-8 years'));
    INSERT INTO puntos_suministro(cliente_id,cups) VALUES (1,'P1'),(2,'P2');
    INSERT INTO comparativas(id,cliente_nombre,tipo_energia,datos_cliente_json,fecha,estado,estado_cambiado_en) VALUES
      (1,'Empresa','GAS','{"clientId":1,"currentGasCost":600,"companySnapshot":{"config":{},"logo":null}}',datetime('now','-2230 days'),'Aceptada',datetime('now','-2140 days')),
      (2,'Empresa','GAS','{"clientId":2,"currentGasCost":600,"companySnapshot":{"config":{},"logo":null}}',datetime('now','-500 days'),'Rechazada',datetime('now','-400 days'));
  `);
  const remaining = () => ({
    clients: sql
      .prepare('SELECT id FROM clientes ORDER BY id')
      .all()
      .map(row => row.id),
    points: sql
      .prepare('SELECT cups FROM puntos_suministro ORDER BY id')
      .all()
      .map(row => row.cups),
    history: sql
      .prepare('SELECT id FROM comparativas ORDER BY id')
      .all()
      .map(row => row.id),
  });
  return { sql, remaining };
}

test('la fecha de emisión no permite purgar una aceptada ni sus vínculos en dos arranques', async t => {
  const { remaining } = setup(t);
  for (let i = 0; i < 2; i++) {
    await purgeOldData();
    assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
  }
});

test('el borrado manual no deja sin titular una aceptada aunque tenga más de seis años', async t => {
  const { sql, remaining } = setup(t);
  sql.exec('UPDATE comparativas SET estado_cambiado_en=fecha WHERE id=1');
  const before = remaining();
  await assert.rejects(
    deleteCliente(1, async () => true),
    /OBLIGACION_LEGAL_RETENCION/,
  );
  assert.deepEqual(remaining(), before);
});

test('con un contrato vigente y bloqueo tampoco se pierde la aceptación antigua', async t => {
  const { sql, remaining } = setup(t);
  sql.exec(
    "INSERT INTO renovaciones(cliente_id,fecha_firma,fecha_vencimiento) VALUES (1,date('now','-1 day'),date('now','+180 days'))",
  );
  await updateClienteEstado(1, 'bloqueado');
  await purgeOldData();
  assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
  assert.equal(sql.prepare('SELECT cliente_id FROM renovaciones').get()?.cliente_id, 1);
});

test('una propuesta sin titular conserva todos sus resguardos incluso después del plazo de purga', async t => {
  const { sql, remaining } = setup(t);
  sql.exec(`
    UPDATE comparativas SET datos_cliente_json='{}',estado='Pendiente de aceptación',estado_cambiado_en=NULL WHERE id=1;
    INSERT INTO resguardos_comparativas(comparativa_id,cliente_id) VALUES (1,1),(1,2);
  `);
  await purgeOldData();
  await purgeOldData();
  assert.deepEqual(remaining(), { clients: [1, 2], points: ['P1', 'P2'], history: [1] });
  assert.equal(sql.prepare('SELECT count(*) AS n FROM resguardos_comparativas').get()?.n, 2);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
});

test('la fecha del rechazo posterior a la emisión protege el historial y la ficha', async t => {
  const { sql, remaining } = setup(t);
  sql.exec(
    "UPDATE comparativas SET estado='Rechazada', estado_cambiado_en=strftime('%Y-%m-%dT%H:%M:%fZ','now','-290 days') WHERE id=1",
  );
  await purgeOldData();
  assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
});

for (const [label, date] of [
  ['sin fecha', null],
  ['imposible', '2018-02-30'],
  ['anterior a la emisión', '0001-01-01'],
  ['futuro', '9999-12-30'],
] as const) {
  test('un rechazo ' + label + ' impide la purga y los dos borrados manuales', async t => {
    const { sql, remaining } = setup(t);
    sql.prepare("UPDATE comparativas SET estado='Rechazada', estado_cambiado_en=? WHERE id=1").run(date);
    await purgeOldData();
    assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
    const [record] = await getComparativas();
    await assert.rejects(deleteComparativa(1, record), /COMPARISON_DELETE_LOCKED/);
    await assert.rejects(
      deleteCliente(1, async () => true),
      /fecha/i,
    );
    assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
  });
}

test('el borrado de Historial vuelve a comprobar el bloqueo antes de eliminar una propuesta', async t => {
  const { remaining } = setup(t);
  const before = remaining();
  const [record] = await getComparativas();
  await updateClienteEstado(2, 'bloqueado');
  await assert.rejects(deleteComparativa(2, record), /COMPARISON_DELETE_LOCKED/);
  assert.deepEqual(remaining(), before);
});

test('un bloqueo contradictorio protege también la comparativa frente a la purga', async t => {
  const { sql, remaining } = setup(t);
  sql.exec("UPDATE clientes SET bloqueado_hasta=date('now','+1 year') WHERE id=2");
  await purgeOldData();
  assert.deepEqual(remaining().history, [1, 2]);
});

for (const change of [
  "estado_contrato='Firmado y Activado'",
  "estado_cobro='Cobrado'",
  "fecha_cobro=date('now')",
  "estado='Pendiente de aceptación', estado_cambiado_en=datetime('now')",
  "datos_cliente_json='{}'",
  'datos_cliente_json=\'{"clientId":77}\'',
]) {
  test('la purga aísla una propuesta dudosa sin frenar la limpieza válida · ' + change, async t => {
    const { sql, remaining } = setup(t);
    sql.exec(`UPDATE comparativas SET estado='Rechazada',estado_cambiado_en=fecha WHERE id=1;
      UPDATE comparativas SET ${change} WHERE id=1;`);
    await purgeOldData();
    assert.deepEqual(remaining().history, [1]);
  });
}

test('una rechazada reciente exige confirmación también al borrar toda la ficha', async t => {
  const { sql, remaining } = setup(t);
  sql.exec("UPDATE comparativas SET estado_cambiado_en=datetime('now','-1 day') WHERE id=2");
  await assert.rejects(deleteCliente(2), /confirm/i);
  await assert.rejects(deleteComparativa(2), /COMPARISON_DELETE_LOCKED/);
  assert.equal(await deleteCliente(2, async () => false), false);
  assert.deepEqual(remaining().history, [1, 2]);
  await deleteCliente(2, async () => true);
  assert.deepEqual(remaining(), { clients: [1], points: ['P1'], history: [1] });
});

test('una propuesta que ha cambiado de fecha durante la confirmación no se borra con la ficha', async t => {
  const { sql, remaining } = setup(t);
  const before = remaining();
  await assert.rejects(
    deleteCliente(2, async () => {
      sql.exec("UPDATE comparativas SET estado_cambiado_en=datetime('now') WHERE id=2");
      return true;
    }),
    /cambiad/i,
  );
  assert.deepEqual(remaining(), before);
});

test('si cambia el rechazo entre los dos borrados se revierte la ficha con todos sus vínculos', async t => {
  const { sql, remaining } = setup(t);
  const before = remaining();
  sql.exec(`CREATE TRIGGER cambio AFTER DELETE ON clientes BEGIN
    UPDATE comparativas SET estado_cambiado_en=datetime('now') WHERE id=2;
  END;`);
  await assert.rejects(
    deleteCliente(2, async () => true),
    /cambiad/i,
  );
  assert.deepEqual(remaining(), before);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
});

function historyView(confirm: (prompt: string) => Promise<boolean>) {
  const tbody = new HistoryNode();
  const banner = { hidden: true };
  const ownerNotice = { hidden: true };
  const notices: string[] = [];
  const document = {
    getElementById: (id: string) =>
      id === 'history-retention-review' ? banner : id === 'history-owner-review' ? ownerNotice : null,
    createElement: (tag: string) => new HistoryNode(tag),
    addEventListener() {},
    querySelector: (selector: string) => (selector === '#table-history tbody' ? tbody : null),
    querySelectorAll: () => [],
  };
  const view = mountHistory(
    document,
    { addEventListener() {} },
    {
      getComparativas,
      requireComparisonAccess,
      hasUnverifiedComparisons,
      deleteComparativa,
      showConfirm: confirm,
      showToast: (message: string) => {
        notices.push(message);
      },
    },
  );
  return { tbody, banner, notices, view, ownerNotice };
}

test('Historial avisa sin filas ni identificadores y retira el aviso al verificar el titular', async t => {
  const { sql } = setup(t);
  sql.exec(`UPDATE comparativas SET datos_cliente_json='{}' WHERE id=1;
    UPDATE clientes SET estado='bloqueado' WHERE id=2`);
  const { view, ownerNotice, tbody } = historyView(async () => false);
  await view.init();
  assert.equal(ownerNotice.hidden, false);
  assert.doesNotMatch(tbody.innerHTML, /Empresa/);
  assert.equal(tbody.children.length, 0);
  sql.exec(
    `UPDATE comparativas SET datos_cliente_json='{"clientId":1,"companySnapshot":{"config":{},"logo":null}}' WHERE id=1`,
  );
  await view.reload();
  assert.equal(ownerNotice.hidden, true);
  assert.equal(tbody.children.length, 1);
});

test('Historial avisa de aceptadas antiguas una sola vez sin incluir datos personales', async t => {
  const { sql } = setup(t);
  const { view, banner, notices, tbody } = historyView(async () => false);
  await view.init();
  await view.reload();
  assert.equal(banner.hidden, false);
  assert.equal(notices.length, 1);
  assert.doesNotMatch(notices[0], /Empresa|C1/);
  assert.match(tbody.children[1].innerHTML, /revisar conservación/i);
  sql.exec("UPDATE comparativas SET fecha=datetime('now','-10 days'),estado_cambiado_en=datetime('now') WHERE id=1");
  await view.reload();
  assert.equal(banner.hidden, true);
});

test('una fecha ISO con milisegundos no adelanta el último día completo de actividad', async t => {
  const { sql } = setup(t);
  sql.exec(`UPDATE comparativas SET fecha=strftime('%Y-%m-%dT%H:%M:%fZ','now','-395 days','-1 hour') WHERE id=1`);
  await syncClientesEstadoAutomatico();
  assert.equal(sql.prepare('SELECT estado FROM clientes WHERE id=1').get()?.estado, 'activo');
});

test('Historial señala una fecha de rechazo dudosa sin pedir permiso para destruirla', async t => {
  const { sql, remaining } = setup(t);
  sql.exec('UPDATE comparativas SET estado_cambiado_en=NULL WHERE id=2');
  let confirmations = 0;
  const { view, tbody } = historyView(async () => {
    confirmations++;
    return true;
  });
  await view.init();
  const row = tbody.children[0];
  assert.match(row.innerHTML, /btn-delete-history"[^>]*\bdisabled\b/);
  await row.required('.btn-delete-history').onclick();
  assert.equal(confirmations, 0);
  assert.deepEqual(remaining().history, [1, 2]);
});

test('un resguardo prevalece sobre un identificador añadido después de la migración', async t => {
  const { sql, remaining } = setup(t);
  const [record] = await getComparativas();
  assert.equal(record.id, 2);
  sql.exec('INSERT INTO resguardos_comparativas(comparativa_id,cliente_id) VALUES (2,1)');
  await assert.rejects(deleteComparativa(2, record), /COMPARISON_DELETE_LOCKED/);
  await assert.rejects(
    deleteCliente(2, async () => true),
    /titular/i,
  );
  await purgeOldData();
  assert.deepEqual(remaining().history, [1, 2]);
  assert.equal(sql.prepare('SELECT cliente_id FROM resguardos_comparativas').get()?.cliente_id, 1);
});

for (const mode of ['cancelar', 'confirmar', 'bloquear', 'cambiar titular', 'cambiar fecha'] as const) {
  test('borrado de una rechazada reciente en Historial · ' + mode, async t => {
    const { sql, remaining } = setup(t);
    sql.exec("UPDATE comparativas SET estado_cambiado_en=datetime('now','-1 day') WHERE id=2");
    let prompt = '';
    const { view, tbody } = historyView(async message => {
      prompt = message;
      if (mode === 'bloquear') await updateClienteEstado(2, 'bloqueado');
      if (mode === 'cambiar titular')
        sql.exec(`UPDATE comparativas SET datos_cliente_json=json_set(datos_cliente_json,'$.clientId',1) WHERE id=2`);
      if (mode === 'cambiar fecha') sql.exec("UPDATE comparativas SET estado_cambiado_en=datetime('now') WHERE id=2");
      return mode !== 'cancelar';
    });
    t.mock.method(console, 'error', () => {});
    await view.init();
    await tbody.children[0].required('.btn-delete-history').onclick();
    assert.deepEqual(remaining().history, mode === 'confirmar' ? [1] : [1, 2]);
    assert.match(prompt, /conservación|conservar/i);
  });
}

import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { connectWithSchema } from '../test-support/sqlite.ts';
import { HistoryNode, mountHistory } from '../test-support/history.ts';
import {
  deleteCliente,
  deleteComparativa,
  getClientesForSelect,
  getComparativas,
  purgeOldData,
  syncClientesEstadoAutomatico,
  updateComparativaEstado,
} from '../src/js/db.ts';

function setup(t: TestContext, status: string, days = 400) {
  const sql = connectWithSchema(t);
  sql.exec(`
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif) VALUES (1,'Original',datetime('now','-400 days'),'A1');
    INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (1,'ES0031000000000001AB','GAS');
  `);
  sql
    .prepare(`INSERT INTO comparativas(id,cliente_nombre,tipo_energia,datos_cliente_json,estado,fecha)
    VALUES (10,'Original','Gas','{"clientId":1,"companySnapshot":{},"currentGasCost":600}',?,datetime('now',?))`)
    .run(status, `-${days} days`);
  return sql;
}

for (const status of ['Aceptada ', 'Otro', '']) {
  test(`Historial protege el estado ${JSON.stringify(status)} también ante eventos de controles deshabilitados`, async t => {
    const sql = setup(t, status);
    const tbody = new HistoryNode();
    const document = {
      getElementById: () => null,
      createElement: (tag: string) => new HistoryNode(tag),
      addEventListener() {},
      querySelector: (selector: string) => (selector === '#table-history tbody' ? tbody : null),
      querySelectorAll: () => [],
    };
    const confirm = t.mock.fn(async () => true);
    const view = mountHistory(
      document,
      { addEventListener() {} },
      {
        getComparativas,
        deleteComparativa,
        updateComparativaEstado,
        showConfirm: confirm,
      },
    );
    await view.init();
    const row = tbody.children[0];
    assert.match(row.innerHTML, /<span>Por revisar<\/span>/);
    assert.match(row.innerHTML, /btn-delete-history"[^>]*\bdisabled\b/);
    const select = row.required('.m3-custom-status-select');
    assert.equal(select.getAttribute('aria-disabled'), 'true');
    assert.match(select.getAttribute('title') ?? '', /estado desconocido/i);
    const reject = select
      .querySelectorAll('.status-select-option')
      .find(o => o.getAttribute('data-value') === 'Rechazada');
    assert.ok(reject);
    await reject.onclick({ preventDefault() {}, stopPropagation() {} });
    await row.required('.btn-delete-history').onclick();
    assert.equal(confirm.mock.callCount(), 0);
    assert.equal(sql.prepare('SELECT estado FROM comparativas WHERE id=10').get()?.estado, status);
  });
}

for (const action of ['borrado', 'rechazo'] as const) {
  test(`una vista anterior no permite el ${action} si el estado almacenado deja de ser válido`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-03T12:00:00Z') });
    const sql = setup(t, 'Pendiente de aceptación');
    const [row] = await getComparativas();
    assert.equal(row.estado, 'Pendiente de aceptación');
    // Incluso un cambio reciente no debe abrir el margen de edición para un estado desconocido.
    const changedAt = new Date().toISOString();
    sql.prepare("UPDATE comparativas SET estado='Aceptada ', estado_cambiado_en=? WHERE id=?").run(changedAt, row.id);
    if (action === 'borrado') await assert.rejects(deleteComparativa(row.id), /COMPARISON_DELETE_LOCKED/);
    else await assert.rejects(updateComparativaEstado(row.id, 'Rechazada'), /COMPARISON_STATUS_LOCKED/);
    await purgeOldData();
    const saved = sql.prepare('SELECT estado, estado_cambiado_en FROM comparativas WHERE id=10').get();
    assert.equal(saved?.estado, 'Aceptada ');
    assert.equal(saved?.estado_cambiado_en, changedAt);
    assert.equal(sql.prepare('SELECT cliente_id FROM puntos_suministro').get()?.cliente_id, 1);
  });
}

test('una duda en el historial protege solo a su titular, incluso con contratos ya vencidos', async t => {
  const sql = setup(t, 'Aceptada ');
  sql.exec(`
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif)
      VALUES (2,'Original',datetime('now','-400 days'),'A2');
    INSERT INTO renovaciones (cliente_id,fecha_firma,fecha_vencimiento)
      VALUES (1,date('now','-500 days'),date('now','-135 days')),
             (2,date('now','-500 days'),date('now','-135 days'));
    INSERT INTO comparativas (cliente_nombre,tipo_energia,datos_cliente_json,estado,fecha)
      VALUES ('Original','Gas','{"clientId":1}','Rechazada',datetime('now','-120 days')),
             ('Original','Gas','{"clientId":2}','Rechazada',datetime('now','-120 days'));
  `);
  await purgeOldData();
  assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
  assert.deepEqual(
    (await getClientesForSelect('all')).map(c => c.id),
    [1],
  );
  assert.equal(sql.prepare('SELECT estado FROM clientes WHERE id=2').get()?.estado, 'inactivo');
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 3);
});

for (const days of [120, 400]) {
  test(`dos arranques conservan la ficha activa con un estado desconocido de ${days} días`, async t => {
    const sql = setup(t, 'Otro', days);
    for (let i = 0; i < 2; i++) {
      await purgeOldData();
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
      assert.deepEqual(
        (await getClientesForSelect('all')).map(c => c.id),
        [1],
      );
      await assert.rejects(deleteCliente(1), /estado desconocido/);
      assert.equal(sql.prepare('SELECT estado FROM comparativas WHERE id=10').get()?.estado, 'Otro');
      assert.equal(sql.prepare('SELECT cliente_id FROM puntos_suministro').get()?.cliente_id, 1);
    }
    sql.exec("UPDATE comparativas SET estado='Rechazada' WHERE id=10");
    assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
  });
}

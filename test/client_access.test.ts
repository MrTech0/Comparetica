import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { connectWithSchema } from '../test-support/sqlite.ts';
import { createReportActions } from '../src/js/views/history/reports.ts';
import { initBlockProtection } from '../src/js/views/clients/block.ts';
import { mockGlobals, testCore } from '../test-support/environment.ts';
import { invoke } from '../src/js/ipc.ts';
import * as db from '../src/js/db.ts';

test('solo un bloqueo confirmado cierra el PDF y retira las vistas antes de recargar', async t => {
  setup(t);
  const calls: string[] = [];
  const host = Object.assign(new EventTarget(), {
    __TAURI__: { core: testCore() },
    location: { reload: () => calls.push('recargar') },
  });
  mockGlobals(t, {
    window: host,
    document: {
      getElementById: (id: string) =>
        id === 'dialog-pdf-preview-close' ? { click: () => calls.push('cerrar PDF') } : null,
      body: { replaceChildren: (message: string) => calls.push(message) },
    },
  });
  t.after(initBlockProtection());
  await db.updateClienteEstado(1, 'inactivo');
  await assert.rejects(db.updateClienteEstado(404, 'bloqueado'));
  assert.deepEqual(calls, []);
  await db.updateClienteEstado(1, 'bloqueado');
  assert.deepEqual(calls, ['cerrar PDF', 'Bloqueo guardado. Actualizando la aplicación…', 'recargar']);
});

test('la respuesta tardía de una búsqueda no devuelve la ficha tras bloquearla', async t => {
  setup(t);
  const core = testCore();
  const original = core.invoke;
  const read = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  core.invoke = async (...call) => {
    const result = await original(...call);
    if (call[0] === 'db_select' && call[1].query.includes('FROM clientes c')) {
      read.resolve();
      await resume.promise;
    }
    return result;
  };
  const rows = db.searchClientes('U1');
  await read.promise;
  await db.updateClienteEstado(1, 'bloqueado');
  resume.resolve();
  await assert.rejects(rows, /caducado/);
  assert.deepEqual(await db.searchClientes('U1'), []);
});

test('un bloqueo no modifica las instantáneas de la consultora ni se incluye en el alta del agente principal', async t => {
  const sql = setup(t);
  sql.exec(`UPDATE clientes SET agente_id=NULL, bloqueado_en='?' WHERE id=1;
    UPDATE comparativas SET datos_cliente_json='{"clientId":1}' WHERE id=1;`);
  assert.equal((await db.checkAgenteSetupStatus()).unassignedCount, 1);
  await db.crearAgentePrincipal('Principal');
  assert.equal(sql.prepare('SELECT agente_id FROM clientes WHERE id=1').get()?.agente_id, null);
  assert.deepEqual(
    (await db.getComparativas()).map(r => r.id),
    [2],
  );
  assert.equal(
    sql.prepare('SELECT datos_cliente_json FROM comparativas WHERE id=1').get()?.datos_cliente_json,
    '{"clientId":1}',
  );
});

test('una fila abierta antes del bloqueo no puede iniciar vista previa, descarga ni borrador', async t => {
  t.mock.method(console, 'error', () => {});
  setup(t);
  assert.equal(await db.hasUnverifiedComparisons(), false);
  const [record] = await db.getComparativas();
  const outputs: string[] = [];
  const actions = createReportActions(globalThis.window, {
    requireComparisonAccess: db.requireComparisonAccess,
    getComparisonRecipient: db.getComparisonRecipient,
    generatePDFReport: async () => {
      outputs.push('pdf');
      return 'prueba';
    },
    invoke,
    showToast: () => {},
  });
  await actions.reprint(record, true);
  await db.updateClienteEstado(record.id, 'bloqueado');
  await actions.reprint(record, true);
  await actions.reprint(record, false);
  await actions.draft(record);
  assert.deepEqual(outputs, ['pdf']);
});

function setup(t: TestContext) {
  const sql = connectWithSchema(t);
  sql.exec(`
 INSERT INTO agentes(id,nombre) VALUES(1,'Origen'),(2,'Destino');
 INSERT INTO clientes(id,nombre_empresa,cif,estado,agente_id,email,creado_en) VALUES
 (1,'Comercial','U1','activo',1,'uno@example.invalid',datetime('now','-200 days')),
 (2,'Comercial','U2','activo',1,'dos@example.invalid',datetime('now','-200 days')),
 (3,'Pausa','U3','inactivo',NULL,NULL,datetime('now'));
 INSERT INTO puntos_suministro(cliente_id,cups) VALUES (1,'P1'),(2,'P2');
 INSERT INTO renovaciones(id,cliente_id,fecha_firma,fecha_vencimiento,tipo_energia,comercializadora_actual,tarifa_actual,duracion_meses) VALUES
 (1,1,'2021-01-01','2022-01-01','Luz','A','T',12),(2,2,'2021-01-01','2022-01-01','Luz','A','T',12);
 INSERT INTO comparativas(id,cliente_nombre,tipo_energia,datos_cliente_json,ahorro_gas_anual) VALUES
 (1,'Comercial','GAS','{"clientId":1,"currentGasCost":600,"companySnapshot":{"config":{},"logo":null}}',30),
 (2,'Comercial','GAS','{"clientId":2,"currentGasCost":600,"companySnapshot":{"config":{},"logo":null}}',40);
 `);
  return sql;
}
for (const state of [
  "estado='bloqueado'",
  "estado='activo',bloqueado_hasta='2099-01-01'",
  "bloqueado_en='?'",
  "estado='bloqueado',bloqueado_hasta='2020-01-01'",
  "estado='?'",
]) {
  test('la consulta ordinaria excluye restricciones sin ocultar al homónimo · ' + state, async t => {
    const sql = setup(t);
    const old = (await db.getComparativas()).find(c => c.id === 1)!;
    sql.exec('UPDATE clientes SET ' + state + ' WHERE id=1');
    assert.deepEqual(
      (await db.getClientes()).map(c => c.id),
      [2, 3],
    );
    assert.equal((await db.getClientesPaginated()).totalCount, 2);
    assert.equal(await db.getClienteResumenPorId(1, { soloActivos: false }), null);
    assert.deepEqual(await db.searchClientes('P1', 50, false), []);
    assert.deepEqual(await db.getPuntosSuministroByCliente(1), []);
    assert.deepEqual(
      (await db.getRenovaciones()).map(r => r.id),
      [2],
    );
    assert.equal(await db.getComparisonRecipient(old), null);
    assert.deepEqual(
      (await db.getComparativas()).map(r => r.id),
      [2],
    );
    assert.equal((await db.getAgentes()).find(a => a.id === 1)?.num_clientes, 1);
  });
}
test('una restricción contradictoria prevalece sobre la inactividad automática', async t => {
  const sql = setup(t);
  sql.exec("UPDATE clientes SET bloqueado_hasta='?' WHERE id=1; DELETE FROM comparativas; DELETE FROM renovaciones");
  assert.equal((await db.syncClientesEstadoAutomatico()).transitionedCount, 1);
  assert.equal(sql.prepare('SELECT estado FROM clientes WHERE id=1').get()?.estado, 'activo');
});
test('un editor abierto no sustituye la ficha, los puntos ni el bloqueo', async t => {
  const sql = setup(t);
  await db.updateClienteEstado(1, 'bloqueado');
  await assert.rejects(db.updateClienteEstado(1, 'activo'));
  await assert.rejects(db.updateCliente(1, 'Otra', 'U1', '', 'P3'));
  await assert.rejects(
    db.saveClienteConPuntos({
      id: 1,
      nombre: 'Otra',
      cif: 'U1',
      representante: '',
      email: null,
      agenteId: null,
      puntos: [],
      estado: 'activo',
    }),
  );
  await assert.rejects(db.syncPuntosSuministroCliente(1, []));
  assert.equal(sql.prepare('SELECT cups FROM puntos_suministro WHERE cliente_id=1').get()?.cups, 'P1');
  assert.equal(sql.prepare('SELECT nombre_empresa FROM clientes WHERE id=1').get()?.nombre_empresa, 'Comercial');
  await db.updateClienteEstado(3, 'activo');
  assert.equal((await db.getClienteResumenPorId(3))?.estado, 'activo');
});
test('un bloqueo entre lectura y acción impide alta, aceptación, firma, cancelación y cobro', async t => {
  const sql = setup(t);
  const [row] = await db.getComparativas();
  await db.updateClienteEstado(row.id, 'bloqueado');
  await assert.rejects(
    db.addComparativa('Comercial', null, 'GAS', JSON.parse(row.datos_cliente_json), null, 0, null, 0, 0),
  );
  await assert.rejects(db.updateComparativaEstado(row.id, 'Aceptada'));
  sql.prepare("UPDATE comparativas SET estado='Aceptada' WHERE id=?").run(row.id);
  await assert.rejects(db.updateComparativaContrato(row.id, 'Firmado y Activado'));
  sql.prepare("UPDATE comparativas SET estado_contrato='Firmado y Activado' WHERE id=?").run(row.id);
  await assert.rejects(db.cancelarFirmaPorRenovacion(row.id));
  await assert.rejects(db.updateComparativaCobro(row.id, 'Cobrado', '2026-01-01'));
  assert.equal(sql.prepare('SELECT count(*) n FROM comparativas').get()?.n, 2);
});
test('no se insertan ni completan contratos tras el bloqueo', async t => {
  const sql = setup(t);
  const renewal = {
    cliente_id: 1,
    tipo_energia: 'Luz' as const,
    cups: 'P1',
    comercializadora_actual: 'A',
    tarifa_actual: 'T',
    fecha_firma: '2026-01-01',
    fecha_vencimiento: '2027-01-01',
    duracion_meses: 12,
    fecha_aviso_personalizada: null,
    notas: '',
  };
  await db.updateClienteEstado(1, 'bloqueado');
  await assert.rejects(db.addRenovacion(renewal));
  await assert.rejects(db.marcarRenovacionCompletada(1));
  await db.marcarRenovacionCompletada(2);
  await db.addRenovacion({ ...renewal, cliente_id: 2, cups: 'P2' });
  assert.equal(sql.prepare('SELECT count(*) n FROM renovaciones WHERE cliente_id=1').get()?.n, 1);
});
test('transferir y eliminar es atómico, la reasignación simple omite fichas reservadas', async t => {
  const sql = setup(t);
  await db.updateClienteEstado(1, 'bloqueado');
  await assert.rejects(db.transferirYEliminarAgente(1, 2));
  assert.equal(sql.prepare('SELECT agente_id FROM clientes WHERE id=2').get()?.agente_id, 1);
  await db.reassignAgenteClientes(1, 2);
  assert.equal(sql.prepare('SELECT agente_id FROM clientes WHERE id=1').get()?.agente_id, 1);
  assert.equal(sql.prepare('SELECT agente_id FROM clientes WHERE id=2').get()?.agente_id, 2);
});
test('sin titular o con resguardo se conserva el historial sin entregarlo al uso ordinario', async t => {
  const sql = setup(t);
  sql.exec(
    `UPDATE comparativas SET datos_cliente_json='{}' WHERE id=1; INSERT INTO resguardos_comparativas(comparativa_id,cliente_id) VALUES(2,1)`,
  );
  assert.deepEqual(await db.getComparativas(), []);
  assert.equal(await db.hasUnverifiedComparisons(), true);
  await assert.rejects(db.updateComparativaEstado(2, 'Aceptada'));
  assert.equal(sql.prepare('SELECT count(*) n FROM comparativas').get()?.n, 2);
});

import { connectSqlite, connectWithSchema, prepareSql } from '../test-support/sqlite.ts';
import { mockGlobals, type Invocation } from '../test-support/environment.ts';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  isComparisonStatus,
  isContractStatus,
  type EstadoComparativa,
  type EstadoContrato,
  canManageCommissionCollection,
  getComparisonStatusLock,
} from '../src/js/comparison_status.ts';
import {
  cancelarFirmaPorRenovacion,
  deleteComparativa,
  getComparativas,
  updateComparativaEstado,
  updateComparativaContrato,
  updateComparativaCobro,
} from '../src/js/db.ts';

// Reproducir acciones de antiguos editores que permiten solicitar transiciones hoy inválidas.
const changePayment = updateComparativaCobro as (
  id: number,
  status: string,
  date: string | null,
) => ReturnType<typeof updateComparativaCobro>;
// Una fila antigua puede contener un estado de cobro que el editor no reconoce.
const canCollect = canManageCommissionCollection as (row: {
  estado: EstadoComparativa;
  estado_contrato: EstadoContrato;
  estado_cobro: string;
}) => boolean;
const start = Date.parse('2026-10-03T12:00:00.000Z');

test('una comparativa aceptada mientras se confirmaba su borrado se conserva en SQLite', async t => {
  const f = setup(t);
  await updateComparativaEstado(1, 'Aceptada');
  await assert.rejects(deleteComparativa(1), /COMPARISON_DELETE_LOCKED/);
  assert.equal(f.record().estado, 'Aceptada');
});

for (const state of [null, 'Pendiente de aceptación']) {
  test(`el estado ${state} sigue permitiendo aceptar o eliminar una propuesta`, async t => {
    const sql = connectSqlite(t);
    sql.exec(`CREATE TABLE comparativas (id INTEGER PRIMARY KEY, estado TEXT, estado_cambiado_en TEXT,
      estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT, fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP, datos_cliente_json TEXT DEFAULT '{"clientId":1}');
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, estado TEXT, bloqueado_en TEXT, bloqueado_hasta TEXT);
    INSERT INTO clientes (id,estado) VALUES (1,'activo');
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);`);
    sql.prepare('INSERT INTO comparativas(id,estado) VALUES (1,?),(2,?)').run(state, state);
    await deleteComparativa(1);
    await updateComparativaEstado(2, 'Aceptada');
    assert.deepEqual(
      sql
        .prepare('SELECT id,estado FROM comparativas')
        .all()
        .map(row => [row.id, row.estado]),
      [[2, 'Aceptada']],
    );
  });
}

test('una comparativa rechazada sin constancia del rechazo se preserva incluso con confirmación', async t => {
  const sql = connectWithSchema(t);
  sql.exec(`INSERT INTO clientes (id,nombre_empresa,cif) VALUES (1,'Ficticia','C1');
    INSERT INTO comparativas (id,cliente_nombre,tipo_energia,datos_cliente_json,estado)
    VALUES (1,'Ficticia','GAS','{"clientId":1,"currentGasCost":600}','Rechazada');`);
  const [record] = await getComparativas();
  await assert.rejects(deleteComparativa(1, record), /COMPARISON_DELETE_LOCKED/);
  assert.equal(sql.prepare('SELECT estado FROM comparativas').get()?.estado, 'Rechazada');
});

test('el borrado individual conserva una pendiente si no se puede determinar su fecha', async t => {
  const sql = connectSqlite(t);
  sql.exec(`
    CREATE TABLE comparativas (id INTEGER PRIMARY KEY, estado TEXT, fecha TIMESTAMP, datos_cliente_json TEXT,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, estado TEXT, bloqueado_en TEXT, bloqueado_hasta TEXT);
    INSERT INTO clientes (id,estado) VALUES (1,'activo');
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
    INSERT INTO comparativas (id,estado,fecha,datos_cliente_json) VALUES (1,'Pendiente de aceptación','2019-02-29 12:00:00','{"clientId":1}');
  `);
  await assert.rejects(deleteComparativa(1), /COMPARISON_DELETE_LOCKED/);
  assert.equal(sql.prepare('SELECT fecha FROM comparativas WHERE id=1').get()?.fecha, '2019-02-29 12:00:00');
});

function setup(
  t: TestContext,
  state: EstadoComparativa = 'Pendiente de aceptación',
  changedAt: string | null = null,
  {
    contract = 'Pendiente',
    persistent = false,
    payment = 'Pendiente',
    collectedOn = null,
  }: { contract?: EstadoContrato; persistent?: boolean; payment?: string; collectedOn?: string | null } = {},
) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const folder = persistent ? mkdtempSync(join(tmpdir(), 'comparetica-status-')) : null;
  const filename = folder ? join(folder, 'history.sqlite') : ':memory:';
  let sql = new DatabaseSync(filename);
  sql.exec(`CREATE TABLE comparativas (id INTEGER PRIMARY KEY, fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP, datos_cliente_json TEXT DEFAULT '{"clientId":1}', estado TEXT, estado_cambiado_en TEXT,
    estado_contrato TEXT, motivo_rechazo_scoring TEXT, estado_cobro TEXT DEFAULT 'Pendiente', fecha_cobro TEXT);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, estado TEXT, bloqueado_en TEXT, bloqueado_hasta TEXT);
    INSERT INTO clientes (id,estado) VALUES (1,'activo');
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);`);
  sql
    .prepare(
      `INSERT INTO comparativas (id, estado, estado_cambiado_en, estado_contrato, motivo_rechazo_scoring, estado_cobro, fecha_cobro)
       VALUES (1, ?, ?, ?, '', ?, ?)`,
    )
    .run(state, changedAt, contract, payment, collectedOn);
  const window = {
    __TAURI__: {
      core: {
        invoke: async (...[command, { query, params }]: Invocation<'db_execute'>) => {
          assert.equal(command, 'db_execute');
          const result = prepareSql(sql, { query, params }).run();
          return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
        },
      },
    },
  };
  t.after(() => {
    sql.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });
  mockGlobals(t, { window });
  const find = () => sql.prepare('SELECT * FROM comparativas WHERE id = 1').get();
  return {
    find,
    record() {
      const row = find();
      assert.ok(row);
      const { estado, estado_contrato, estado_cambiado_en, estado_cobro } = row;
      assert.ok(isComparisonStatus(estado) && isContractStatus(estado_contrato));
      assert.ok(estado_cambiado_en === null || typeof estado_cambiado_en === 'string');
      assert.ok(typeof estado_cobro === 'string');
      return { ...row, estado, estado_contrato, estado_cambiado_en, estado_cobro, fecha_cobro: row.fecha_cobro };
    },
    reopen() {
      assert.ok(folder);
      sql.close();
      sql = new DatabaseSync(filename);
    },
  };
}

for (const contract of ['Pendiente', 'En trámite', 'Rechazado por Scoring'] as const) {
  test(`commission collection cannot be saved before signing a ${contract} contract`, async t => {
    const f = setup(t, 'Aceptada');
    await updateComparativaContrato(1, contract);
    const before = f.record();
    await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-03'));
    assert.deepEqual(f.record(), before);
  });
}

for (const state of ['Pendiente de aceptación', 'Rechazada'] as const) {
  test(`commission collection cannot be saved for a ${state} comparison even if its contract says signed`, async t => {
    // Una fila antigua puede contener una combinación que el editor ya no permite guardar.
    const f = setup(t, state, null, { contract: 'Firmado y Activado' });
    await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-03'));
    assert.equal(f.record().estado_cobro, 'Pendiente');
  });
}

test('a signed accepted comparison can record a collection once, keeping its date and collected status permanently', async t => {
  const f = setup(t, 'Aceptada');
  await updateComparativaContrato(1, 'Firmado y Activado');
  await updateComparativaCobro(1, 'Cobrado', '2026-10-03');
  assert.equal(f.record().estado_cobro, 'Cobrado');
  assert.equal(f.record().fecha_cobro, '2026-10-03');
  const before = f.record();
  await assert.rejects(() => changePayment(1, 'Pendiente', null));
  assert.deepEqual(f.record(), before);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-04'));
  assert.deepEqual(f.record(), before);
});

test('a stale collection dialog cannot edit an existing collection after the contract returns to En trámite', async t => {
  // Reproducir el registro antiguo sin volver a habilitar esa transición en el guardado.
  const f = setup(t, 'Aceptada', null, { contract: 'En trámite', payment: 'Cobrado', collectedOn: '2026-10-03' });
  const before = f.record();
  await assert.rejects(() => changePayment(1, 'Pendiente', null));
  assert.deepEqual(f.record(), before);
});

for (const state of ['Aceptada', 'Rechazada'] as const) {
  test(`persistence allows editing ${state} at 4999 ms and resets the grace period`, async t => {
    const f = setup(t);
    await updateComparativaEstado(1, state);
    t.mock.timers.tick(4999);
    const next = state === 'Aceptada' ? 'Rechazada' : 'Aceptada';
    await updateComparativaEstado(1, next);
    assert.equal(f.record().estado, next);
    assert.equal(f.record().estado_cambiado_en, new Date(start + 4999).toISOString());
  });
  test(`persistence rejects changes to ${state} at 5000 ms, retaining its state and timestamp`, async t => {
    const f = setup(t);
    await updateComparativaEstado(1, state);
    const original = f.record();
    t.mock.timers.tick(5000);
    await assert.rejects(() => updateComparativaEstado(1, 'Pendiente de aceptación'));
    assert.deepEqual(f.record(), original);
  });
  for (const contract of ['En trámite', 'Firmado y Activado', 'Rechazado por Scoring'] as const) {
    test(`persistence immediately retains ${state} when the contract becomes ${contract}`, async t => {
      const f = setup(t, state, new Date(start).toISOString(), {
        contract: state === 'Aceptada' ? 'Pendiente' : contract,
      });
      if (state === 'Aceptada') await updateComparativaContrato(1, contract, 'Motivo');
      const original = f.record();
      await assert.rejects(() => updateComparativaEstado(1, 'Pendiente de aceptación'));
      assert.deepEqual(f.record(), original);
    });
  }
}

test('returning to pending acceptance within the grace period clears the timestamp and permits later acceptance', async t => {
  const f = setup(t);
  await updateComparativaEstado(1, 'Aceptada');
  t.mock.timers.tick(4000);
  await updateComparativaEstado(1, 'Pendiente de aceptación');
  assert.equal(f.record().estado_cambiado_en, null);
  t.mock.timers.tick(10000);
  await updateComparativaEstado(1, 'Aceptada');
  assert.equal(f.record().estado, 'Aceptada');
});

for (const timestamp of [null, 'fecha inválida'] as const) {
  test(`an accepted legacy record with timestamp ${timestamp} stays locked`, async t => {
    const f = setup(t, 'Aceptada', timestamp);
    await assert.rejects(() => updateComparativaEstado(1, 'Rechazada'));
    assert.equal(f.record().estado, 'Aceptada');
  });
}

test('unrecognized status values cannot enter the history through JavaScript', async t => {
  const f = setup(t, 'Aceptada', new Date(start).toISOString());
  const before = f.record();
  const changeState = updateComparativaEstado as (
    id: number,
    state: string,
  ) => ReturnType<typeof updateComparativaEstado>;
  const changeContract = updateComparativaContrato as (
    id: number,
    state: string,
  ) => ReturnType<typeof updateComparativaContrato>;
  await assert.rejects(() => changeState(1, 'Pendiente'), /INVALID_COMPARISON_STATUS/);
  await assert.rejects(() => changeState(1, 'Por revisar'), /INVALID_COMPARISON_STATUS/);
  await assert.rejects(() => changeContract(1, 'Aceptada'), /INVALID_CONTRACT_STATUS/);
  assert.deepEqual(f.record(), before);
});

for (const state of ['Pendiente de aceptación', 'Rechazada'] as const) {
  test(`a stale contract editor cannot sign a ${state} comparison`, async t => {
    const f = setup(t, state);
    const before = f.record();
    await assert.rejects(() => updateComparativaContrato(1, 'Firmado y Activado'), /CONTRACT_STATUS_LOCKED/);
    assert.deepEqual(f.record(), before);
  });
}

test('a stale editor cannot replace a signature or add a scoring rejection', async t => {
  const f = setup(t, 'Aceptada');
  await updateComparativaContrato(1, 'Firmado y Activado');
  const before = f.record();
  for (const contract of ['Pendiente', 'En trámite', 'Rechazado por Scoring'] as const) {
    await assert.rejects(() => updateComparativaContrato(1, contract, 'Motivo'), /CONTRACT_STATUS_LOCKED/);
    assert.deepEqual(f.record(), before);
  }
});

test('missing rows do not report a successful contract change', async t => {
  setup(t, 'Aceptada');
  await assert.rejects(() => updateComparativaContrato(2, 'En trámite'), /CONTRACT_STATUS_LOCKED/);
});

test('an unrecognized collection status cannot be overwritten by a pending payment', async t => {
  const f = setup(t, 'Aceptada', null, { contract: 'Firmado y Activado', payment: 'Desconocido' });
  const before = f.record();
  assert.equal(canCollect(before), false);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-03'), /COMMISSION_COLLECTION_LOCKED/);
  assert.deepEqual(f.record(), before);
});

test('only cancelling the renewal can return an unpaid signature to En trámite', async t => {
  const f = setup(t, 'Aceptada', new Date(start).toISOString());
  await assert.rejects(() => cancelarFirmaPorRenovacion(1), /CONTRACT_STATUS_LOCKED/);
  await updateComparativaContrato(1, 'Firmado y Activado');
  await cancelarFirmaPorRenovacion(1);
  assert.equal(f.record().estado_contrato, 'En trámite');
  await assert.rejects(() => updateComparativaEstado(1, 'Rechazada'), /COMPARISON_STATUS_LOCKED/);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-03'), /COMMISSION_COLLECTION_LOCKED/);
  await assert.rejects(() => cancelarFirmaPorRenovacion(1), /CONTRACT_STATUS_LOCKED/);
});

test('reopening SQLite preserves the deadline, signed contract and final payment', async t => {
  const f = setup(t, 'Pendiente de aceptación', null, { persistent: true });
  await updateComparativaEstado(1, 'Aceptada');
  t.mock.timers.tick(4999);
  f.reopen();
  assert.deepEqual(getComparisonStatusLock(f.record()), { locked: false, reason: null, remainingMs: 1 });
  t.mock.timers.tick(1);
  assert.deepEqual(getComparisonStatusLock(f.record()), { locked: true, reason: 'elapsed', remainingMs: 0 });
  await assert.rejects(() => updateComparativaEstado(1, 'Rechazada'), /COMPARISON_STATUS_LOCKED/);
  await updateComparativaContrato(1, 'Firmado y Activado');
  f.reopen();
  assert.equal(canCollect(f.record()), true);
  await updateComparativaCobro(1, 'Cobrado', '2026-10-03');
  const paid = f.record();
  f.reopen();
  assert.equal(canCollect(f.record()), false);
  await assert.rejects(() => cancelarFirmaPorRenovacion(1), /CONTRACT_STATUS_LOCKED/);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-04'), /COMMISSION_COLLECTION_LOCKED/);
  assert.deepEqual(f.record(), paid);
});

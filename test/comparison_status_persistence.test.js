import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canManageCommissionCollection, getComparisonStatusLock } from '../src/js/comparison_status.ts';
import {
  cancelarFirmaPorRenovacion,
  deleteComparativa,
  updateComparativaEstado,
  updateComparativaContrato,
  updateComparativaCobro,
} from '../src/js/db.js';

const start = Date.parse('2026-10-03T12:00:00.000Z');

test('una comparativa aceptada mientras se confirmaba su borrado se conserva en SQLite', async t => {
  const f = setup(t);
  await updateComparativaEstado(1, 'Aceptada');
  await assert.rejects(deleteComparativa(1), /COMPARISON_DELETE_LOCKED/);
  assert.equal(f.record().estado, 'Aceptada');
});

test('una comparativa rechazada sí se puede eliminar del historial', async t => {
  const f = setup(t, 'Rechazada');
  await deleteComparativa(1);
  assert.equal(f.record(), undefined);
});

function setup(
  t,
  state = 'Pendiente de aceptación',
  changedAt = null,
  { contract = 'Pendiente', persistent = false, payment = 'Pendiente', collectedOn = null } = {},
) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const originalWindow = globalThis.window;
  const folder = persistent ? mkdtempSync(join(tmpdir(), 'comparetica-status-')) : null;
  const filename = folder ? join(folder, 'history.sqlite') : ':memory:';
  let sql = new DatabaseSync(filename);
  sql.exec(`CREATE TABLE comparativas (id INTEGER PRIMARY KEY, estado TEXT, estado_cambiado_en TEXT,
    estado_contrato TEXT, motivo_rechazo_scoring TEXT, estado_cobro TEXT DEFAULT 'Pendiente', fecha_cobro TEXT);`);
  sql
    .prepare(
      `INSERT INTO comparativas (id, estado, estado_cambiado_en, estado_contrato, motivo_rechazo_scoring, estado_cobro, fecha_cobro)
       VALUES (1, ?, ?, ?, '', ?, ?)`,
    )
    .run(state, changedAt, contract, payment, collectedOn);
  globalThis.window = {
    __TAURI__: {
      core: {
        invoke: async (command, { query, params }) => {
          assert.equal(command, 'db_execute');
          // Rust enlaza por posición, en el orden de aparición de los parámetros de SQLite.
          const parameterNames = [...new Set(query.match(/\$\d+/g))];
          const bindings = Object.fromEntries(parameterNames.map((name, index) => [name, params[index]]));
          const result = sql.prepare(query).run(bindings);
          return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
        },
      },
    },
  };
  t.after(() => {
    sql.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });
  return {
    record: () => sql.prepare('SELECT * FROM comparativas WHERE id = 1').get(),
    reopen() {
      assert.ok(folder);
      sql.close();
      sql = new DatabaseSync(filename);
    },
  };
}

for (const contract of ['Pendiente', 'En trámite', 'Rechazado por Scoring']) {
  test(`commission collection cannot be saved before signing a ${contract} contract`, async t => {
    const f = setup(t, 'Aceptada');
    await updateComparativaContrato(1, contract);
    const before = f.record();
    await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-03'));
    assert.deepEqual(f.record(), before);
  });
}

for (const state of ['Pendiente de aceptación', 'Rechazada']) {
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
  await assert.rejects(() => updateComparativaCobro(1, 'Pendiente', null));
  assert.deepEqual(f.record(), before);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-04'));
  assert.deepEqual(f.record(), before);
});

test('a stale collection dialog cannot edit an existing collection after the contract returns to En trámite', async t => {
  // Reproducir el registro antiguo sin volver a habilitar esa transición en el guardado.
  const f = setup(t, 'Aceptada', null, { contract: 'En trámite', payment: 'Cobrado', collectedOn: '2026-10-03' });
  const before = f.record();
  await assert.rejects(() => updateComparativaCobro(1, 'Pendiente', null));
  assert.deepEqual(f.record(), before);
});

for (const state of ['Aceptada', 'Rechazada']) {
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
  for (const contract of ['En trámite', 'Firmado y Activado', 'Rechazado por Scoring']) {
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

for (const timestamp of [null, 'fecha inválida']) {
  test(`an accepted legacy record with timestamp ${timestamp} stays locked`, async t => {
    const f = setup(t, 'Aceptada', timestamp);
    await assert.rejects(() => updateComparativaEstado(1, 'Rechazada'));
    assert.equal(f.record().estado, 'Aceptada');
  });
}

test('unrecognized status values cannot enter the history through JavaScript', async t => {
  const f = setup(t, 'Aceptada', new Date(start).toISOString());
  const before = f.record();
  await assert.rejects(() => updateComparativaEstado(1, 'Pendiente'), /INVALID_COMPARISON_STATUS/);
  await assert.rejects(() => updateComparativaContrato(1, 'Aceptada'), /INVALID_CONTRACT_STATUS/);
  assert.deepEqual(f.record(), before);
});

for (const state of ['Pendiente de aceptación', 'Rechazada']) {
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
  for (const contract of ['Pendiente', 'En trámite', 'Rechazado por Scoring']) {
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
  assert.equal(canManageCommissionCollection(before), false);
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
  assert.equal(canManageCommissionCollection(f.record()), true);
  await updateComparativaCobro(1, 'Cobrado', '2026-10-03');
  const paid = f.record();
  f.reopen();
  assert.equal(canManageCommissionCollection(f.record()), false);
  await assert.rejects(() => cancelarFirmaPorRenovacion(1), /CONTRACT_STATUS_LOCKED/);
  await assert.rejects(() => updateComparativaCobro(1, 'Cobrado', '2026-10-04'), /COMMISSION_COLLECTION_LOCKED/);
  assert.deepEqual(f.record(), paid);
});

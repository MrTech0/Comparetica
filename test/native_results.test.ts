import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { mockGlobals } from '../test-support/environment.ts';
import { checkDbStatus, getCompanyLogo, getDb, importClientesBatch, importRenovacionesBatch } from '../src/js/db.ts';
import type { TauriCommands } from '../src/js/tauri_commands.ts';

function bridge(t: TestContext, expected: keyof TauriCommands) {
  let response: unknown;
  const invoke = async (command: string) => {
    assert.equal(command, expected);
    return response;
  };
  mockGlobals(t, { window: { __TAURI__: { core: { invoke } } } });
  return (value: unknown) => {
    response = value;
  };
}

test('la sesión exige tres indicadores booleanos y conserva los estados de bienvenida y migración', async t => {
  const reply = bridge(t, 'db_check_status');
  const initial = { is_initialized: false, is_unlocked: false, needs_migration: false };
  for (const needs_migration of [false, true]) {
    const status = { ...initial, needs_migration };
    reply(status);
    assert.deepEqual(await checkDbStatus(), status);
  }
  for (const value of [
    null,
    {},
    { ...initial, is_initialized: 1 },
    { ...initial, needs_migration: 'false' },
    { ...initial, is_unlocked: true },
    { ...initial, is_initialized: true, needs_migration: true },
  ]) {
    reply(value);
    await assert.rejects(checkDbStatus(), /estado de la base de datos/i);
  }
});

test('la lectura conserva filas y columnas adicionales y rechaza resultados ajenos a SQLite sin revelar datos', async t => {
  const reply = bridge(t, 'db_select');
  const db = await getDb();
  const rows = [{ id: 1, total: -1.5, extra: null, texto: 'prueba' }];
  Object.setPrototypeOf(rows[0], null);
  reply(rows);
  assert.equal(await db.select('SELECT 1'), rows);
  reply([]);
  assert.deepEqual(await db.select('SELECT 1'), []);
  for (const value of [
    null,
    {},
    [null],
    ['texto'],
    [[]],
    [true],
    [{ id: 2 }, { dato: { valor: 'reservado' } }],
    [{ dato: true }],
    [{ dato: Infinity }],
    [{ dato: undefined }],
  ]) {
    reply(value);
    await assert.rejects(db.select('SELECT reservado', ['privado']), {
      message: 'Respuesta de lectura de SQLite inválida.',
    });
  }
});

test('una escritura exige un número de filas no negativo y un identificador entero con signo', async t => {
  const reply = bridge(t, 'db_execute');
  const db = await getDb();
  const ok = { rowsAffected: 0, lastInsertId: -1 };
  reply(ok);
  assert.deepEqual(await db.execute('UPDATE ejemplo'), ok);
  for (const value of [
    null,
    {},
    { rowsAffected: 1 },
    { ...ok, rowsAffected: '0' },
    { ...ok, rowsAffected: -1 },
    { ...ok, rowsAffected: 1.5 },
    { ...ok, lastInsertId: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    reply(value);
    await assert.rejects(db.execute('UPDATE privado'), /resultado de la escritura/i);
  }
});

test('el resumen de clientes cuenta cada fila una vez y respeta la opción de actualizar', async t => {
  const reply = bridge(t, 'db_import_clientes_batch');
  const rows = [{ nombre_empresa: 'Empresa', cif: 'A' }];
  reply([1, 1, 1]);
  assert.deepEqual(await importClientesBatch([...rows, ...rows, ...rows], true), { added: 1, updated: 1, skipped: 1 });
  reply([0, 0, 1]);
  assert.deepEqual(await importClientesBatch(rows), { added: 0, updated: 0, skipped: 1 });
  for (const value of [
    null,
    '100',
    ['1', 0, 0],
    [1, 0],
    [1, 0, 0, 0],
    [-1, 0, 2],
    [0.5, 0, 0.5],
    [0, 1, 0],
    [0, 0, 0],
    [2, 0, 0],
  ]) {
    reply(value);
    assert.equal(await importClientesBatch(rows), null);
  }
});

test('el lote de renovaciones requiere exactamente una inserción por fila', async t => {
  assert.equal(await importRenovacionesBatch([]), 0);
  const reply = bridge(t, 'db_import_renovaciones_batch');
  const rows = [{ cliente_id: 1, fecha_firma: '2026-01-01', fecha_vencimiento: '2027-01-01' }];
  reply(1);
  assert.equal(await importRenovacionesBatch(rows), 1);
  for (const value of [null, 0, 2, '1']) {
    reply(value);
    assert.equal(await importRenovacionesBatch(rows), null);
  }
});

test('solo se migra el logotipo nativo si es texto y se distingue la ausencia de un error de formato', async t => {
  const logo = 'data:image/png;base64,AAAA';
  let response: unknown = null;
  let writes = 0;
  const invoke = async (command: string) => {
    if (command === 'db_select') return [];
    if (command === 'get_company_logo') return response;
    assert.equal(command, 'db_execute');
    writes++;
    return { rowsAffected: 1, lastInsertId: 1 };
  };
  mockGlobals(t, { localStorage: undefined, window: { __TAURI__: { core: { invoke } } } });
  assert.equal(await getCompanyLogo(), null);
  response = { contenido: 'reservado' };
  await assert.rejects(getCompanyLogo(), { message: 'Formato de logotipo anterior inválido.' });
  assert.equal(writes, 0);
  response = logo;
  assert.equal(await getCompanyLogo(), logo);
  assert.equal(writes, 1);
});

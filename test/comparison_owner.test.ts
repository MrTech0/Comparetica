import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectSqlite } from '../test-support/sqlite.ts';
import {
  getComparativas,
  getComparisonRecipient,
  deleteCliente,
  deleteComparativa,
  getClientes,
  purgeOldData,
  syncClientesEstadoAutomatico,
  saveClienteConPuntos,
  updateCliente,
} from '../src/js/db.ts';

const migration = readFileSync(new URL('../src-tauri/src/db/comparison_links.sql', import.meta.url), 'utf8');
const cups = 'ES0031000000000001AB';

function setup(t: TestContext) {
  const sql = connectSqlite(t);
  sql.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE clientes(id INTEGER PRIMARY KEY,nombre_empresa TEXT,creado_en TEXT,cif TEXT,representante TEXT,
      cups TEXT,email TEXT,agente_id INTEGER,estado TEXT DEFAULT 'activo',bloqueado_en TEXT,bloqueado_hasta TEXT);
    CREATE TABLE puntos_suministro(cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
      cups TEXT,tipo_energia TEXT,direccion_alias TEXT,notas TEXT);
    CREATE TABLE comparativas(id INTEGER PRIMARY KEY,cliente_nombre TEXT,cliente_cups TEXT,tipo_energia TEXT,
      datos_cliente_json TEXT,estado TEXT DEFAULT 'Aceptada',fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      tarifa_luz_propuesta_id INTEGER,tarifa_gas_propuesta_id INTEGER,ahorro_gas_anual REAL DEFAULT 80,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE renovaciones(cliente_id INTEGER,fecha_firma TEXT,fecha_vencimiento TEXT);
    CREATE TABLE tarifas_luz (id INTEGER,nombre TEXT,comercializadora_id INTEGER);
    CREATE TABLE tarifas_gas (id INTEGER,nombre TEXT,comercializadora_id INTEGER);
    CREATE TABLE comercializadoras (id INTEGER,nombre TEXT);
    CREATE TABLE ajustes(clave TEXT PRIMARY KEY,valor TEXT,actualizado_en TEXT);
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif,email)
      VALUES (1,'Original',datetime('now','-400 days'),'A1','original@example.invalid');
    INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (1,'${cups}','GAS');
  `);
  const proposal = (point: string | null, data = '{"companySnapshot":{},"currentGasCost":600}') =>
    sql
      .prepare(
        "INSERT INTO comparativas(cliente_nombre,cliente_cups,tipo_energia,datos_cliente_json) VALUES ('Original',?,'Gas',?)",
      )
      .run(point, data);
  const rename = async () => {
    await saveClienteConPuntos({
      id: 1,
      nombre: 'Renombrado',
      cif: 'A1',
      representante: '',
      email: 'original@example.invalid',
      agenteId: null,
      puntos: [{ cups: 'ES0031000000000002AB', tipoEnergia: 'GAS', direccionAlias: 'Principal' }],
    });
    await updateCliente(1, 'Nuevo', 'A1', '', 'ES0031000000000002AB', 'original@example.invalid');
    sql.exec(`INSERT INTO clientes (id,nombre_empresa,creado_en,cif,email)
        VALUES (2,'Original',datetime('now'),'B2','otro@example.invalid');
      INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (2,'${cups}','GAS');`);
  };
  return { sql, proposal, rename };
}

test('al reutilizar nombre y CUPS solo la ficha original conserva el historial demostrado', async t => {
  const { sql, proposal, rename } = setup(t);
  proposal(cups.toLowerCase());
  sql.exec(migration);
  await rename();
  const [record] = await getComparativas();
  assert.equal(record.cliente_nombre, 'Original');
  assert.equal(record.cliente_email, 'original@example.invalid');
  assert.equal(await getComparisonRecipient(record), 'original@example.invalid');
  assert.deepEqual(
    (await getClientes()).map(c => [c.id, c.tiene_aceptada]),
    [
      [1, 1],
      [2, 0],
    ],
  );
  await assert.rejects(deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
  await purgeOldData();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM puntos_suministro').get()?.n, 2);
});

test('un nombre reutilizado no revela el correo ni deja desprotegida la ficha antigua si falta el CUPS', async t => {
  const { sql, proposal, rename } = setup(t);
  proposal(null);
  sql.exec(migration);
  await rename();
  const [record] = await getComparativas();
  assert.equal(record.cliente_email, null);
  assert.equal(await getComparisonRecipient(record), null);
  assert.deepEqual(
    (await getClientes()).map(c => c.tiene_aceptada),
    [0, 0],
  );
  await assert.rejects(deleteCliente(1), /titular/i);
  await deleteCliente(2);
  for (let i = 0; i < 2; i++) {
    await purgeOldData();
    assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
    assert.deepEqual(
      (await getClientes()).map(c => [c.id, c.estado]),
      [[1, 'activo']],
    );
  }
  assert.equal(sql.prepare('SELECT count(*) AS n FROM puntos_suministro').get()?.n, 1);
  assert.equal((await getComparativas()).length, 1);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
});

test('la incertidumbre impide que la purga retire el resguardo del posible titular', async t => {
  const { sql, proposal } = setup(t);
  proposal(cups, '{"clientId":"1","companySnapshot":{}}');
  sql.exec("UPDATE comparativas SET estado='Rechazada'");
  sql.exec(migration);
  assert.equal((await getComparativas())[0].cliente_email, null);
  await assert.rejects(deleteComparativa(1), /COMPARISON_DELETE_LOCKED/);
  await assert.rejects(deleteCliente(1), /titular/i);
  sql.exec("UPDATE comparativas SET fecha=datetime('now','-400 days'), estado_cambiado_en=datetime('now','-366 days')");
  await purgeOldData();
  assert.deepEqual(
    (await getClientes()).map(row => row.id),
    [1],
  );
  assert.equal(sql.prepare('SELECT cliente_id FROM resguardos_comparativas').get()?.cliente_id, 1);
});

test('se exige una única ficha compatible, ya existente en la fecha de la propuesta', async t => {
  const { sql, proposal } = setup(t);
  proposal(cups);
  proposal(cups);
  proposal(cups);
  proposal(cups);
  sql.exec(`
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif) VALUES (2,'Original',datetime('now','-10 days'),'B2');
    INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (2,'${cups}','GAS');
    UPDATE comparativas SET fecha=datetime('now','-30 days') WHERE id=2;
    UPDATE comparativas SET fecha=datetime('now','-500 days') WHERE id=3;
    UPDATE comparativas SET fecha='2019-02-29' WHERE id=4;
  `);
  sql.exec(migration);
  assert.deepEqual(
    sql
      .prepare("SELECT json_extract(datos_cliente_json,'$.clientId') AS titular FROM comparativas ORDER BY id")
      .all()
      .map(row => row.titular),
    [null, 1, null, null],
  );
});

test('energía distinta, CUPS incorrecto, alta dudosa y JSON inválido impiden la vinculación', async t => {
  const { sql, proposal } = setup(t);
  proposal(cups);
  proposal('ES0031000000000002AB');
  proposal(cups, '{');
  proposal(cups, '{"clientId":null}');
  proposal(cups, '{"clientId":91}');
  proposal(cups);
  sql.exec(`
    UPDATE comparativas SET tipo_energia='LUZ' WHERE id=1;
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif) VALUES (2,'Otra','fecha incorrecta','B2');
    INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (2,'${cups}','GAS');
    UPDATE comparativas SET cliente_nombre='Otra' WHERE id=6;
  `);
  const data = () => sql.prepare('SELECT datos_cliente_json FROM comparativas ORDER BY id').all();
  const before = data();
  sql.exec(migration);
  assert.deepEqual(data(), before);
});

test('un alta sin hora exige un día anterior y una segunda ficha con fecha incierta impide resolver la duda', async t => {
  const { sql, proposal } = setup(t);
  proposal(cups);
  proposal(cups);
  proposal(cups);
  sql.exec(`
    UPDATE clientes SET creado_en='2024-02-29';
    UPDATE comparativas SET fecha='2024-02-29 23:59:59' WHERE id=1;
    UPDATE comparativas SET fecha='2024-03-01T00:00:00.000Z' WHERE id=2;
    UPDATE comparativas SET cliente_nombre='Gemela' WHERE id=3;
    INSERT INTO clientes (id,nombre_empresa,creado_en,cif) VALUES (2,'Gemela',NULL,'B2'),(3,'Gemela','2020-03-01','C3');
    INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia) VALUES (2,'${cups}','GAS'), (3,'${cups}','GAS');
  `);
  sql.exec(migration);
  assert.deepEqual(
    sql
      .prepare("SELECT json_extract(datos_cliente_json,'$.clientId') AS titular FROM comparativas ORDER BY id")
      .all()
      .map(row => row.titular),
    [null, 1, null],
  );
});

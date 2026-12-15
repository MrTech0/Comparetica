import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.js';
import test from 'node:test';
import * as db from '../src/js/db.js';

function database(t) {
  const sql = connectSqlite(t);
  sql.exec(`
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, nombre_empresa TEXT, cif TEXT UNIQUE,
      representante TEXT, cups TEXT, email TEXT, agente_id INTEGER, estado TEXT DEFAULT 'activo',
      bloqueado_en TEXT, bloqueado_hasta TEXT, creado_en TEXT);
    INSERT INTO clientes (id, nombre_empresa, cif, estado) VALUES
      (1,'Empresa Á','AAA', 'activo'), (2,'Anterior','BBB',NULL), (3,'Baja','CCC','inactivo'), (4,'Bloqueo','DDD','bloqueado');
    CREATE TABLE puntos_suministro (id INTEGER PRIMARY KEY, cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
      cups TEXT NOT NULL, direccion_alias TEXT, tipo_energia TEXT, notas TEXT, UNIQUE(cliente_id, cups));
    INSERT INTO puntos_suministro (cliente_id, cups) VALUES (1,'ORIGINAL');
    CREATE TABLE comparativas (cliente_nombre TEXT, fecha TEXT, estado TEXT);
    CREATE TABLE renovaciones (id INTEGER PRIMARY KEY, cliente_id INTEGER REFERENCES clientes(id),
      tipo_energia TEXT, cups TEXT, comercializadora_actual TEXT, tarifa_actual TEXT, fecha_firma TEXT,
      duracion_meses INTEGER, fecha_vencimiento TEXT, fecha_aviso_personalizada TEXT, notas TEXT,
      estado_renovacion TEXT NOT NULL DEFAULT 'Pendiente');
  `);
  return sql;
}

test('renovaciones ordena vencimientos, admite estados antiguos nulos y excluye clientes inactivos y bloqueados', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO renovaciones (id,cliente_id,fecha_vencimiento) VALUES
    (1,1,'2027-01-02'), (2,2,'2026-12-01'), (3,3,'2026-11-15'), (4,4,'2026-11-16')`);
  const rows = await db.getRenovaciones();
  assert.deepEqual(
    rows.map(row => [row.id, row.cliente_nombre, row.cliente_cif]),
    [
      [2, 'Anterior', 'BBB'],
      [1, 'Empresa Á', 'AAA'],
    ],
  );
});

test('una renovación fallida se puede reintentar y completar sin alterar otros contratos', async t => {
  const sql = database(t);
  const input = {
    cliente_id: 1,
    tipo_energia: 'Gas',
    cups: 'ES01',
    comercializadora_actual: "D'Ávila",
    tarifa_actual: 'RL.2',
    fecha_firma: '2026-02-01',
    duracion_meses: 12,
    fecha_vencimiento: '2027-02-01',
    fecha_aviso_personalizada: null,
    notas: "Prueba ' ?",
  };
  await assert.rejects(db.addRenovacion({ ...input, cliente_id: 99 }), /FOREIGN KEY/);
  assert.deepEqual(await db.getRenovaciones(), []);
  await db.addRenovacion(input);
  const [row] = await db.getRenovaciones();
  assert.deepEqual(
    { ...row },
    { ...input, id: 1, cliente_nombre: 'Empresa Á', cliente_cif: 'AAA', estado_renovacion: 'Pendiente' },
  );
  sql.exec('INSERT INTO renovaciones(id,cliente_id) VALUES (2,2)');
  await db.marcarRenovacionCompletada(1);
  assert.deepEqual(
    sql
      .prepare('SELECT estado_renovacion FROM renovaciones ORDER BY id')
      .all()
      .map(row => row.estado_renovacion),
    ['Renovado', 'Pendiente'],
  );
  await assert.rejects(db.marcarRenovacionCompletada(99));
});

const points = [
  { cups: ' es01 ', direccionAlias: 'Tienda', tipoEnergia: 'LUZ' },
  { cups: 'ES01', direccionAlias: 'Otro', tipoEnergia: 'GAS' },
];

test('si falla el segundo punto se conserva el listado original y se puede reintentar', async t => {
  database(t);
  const list = async () => (await db.getPuntosSuministroByCliente(1)).map(point => point.cups);
  await assert.rejects(db.syncPuntosSuministroCliente(1, points), /UNIQUE/);
  assert.deepEqual(await list(), ['ORIGINAL']);
  await db.syncPuntosSuministroCliente(1, points.slice(0, 1));
  assert.deepEqual(await list(), ['ES01']);
});

test('la ficha y sus suministros se guardan juntos al crear y editar un cliente', async t => {
  const sql = database(t);
  const input = { nombre: 'Nueva', cif: 'NUEVO', representante: 'Ana', email: null, agenteId: 4, puntos: points };
  await assert.rejects(db.saveClienteConPuntos(input), /UNIQUE/);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM clientes WHERE cif='NUEVO'").get().n, 0);
  await db.saveClienteConPuntos({ ...input, puntos: points.slice(0, 1) });
  const created = sql.prepare("SELECT * FROM clientes WHERE cif='NUEVO'").get();
  assert.equal(created.cups, 'ES01');
  assert.equal((await db.getPuntosSuministroByCliente(created.id))[0].direccion_alias, 'Tienda');
  await assert.rejects(db.saveClienteConPuntos({ ...input, id: 1, cif: 'AAA', estado: 'inactivo' }), /UNIQUE/);
  assert.equal(sql.prepare('SELECT nombre_empresa FROM clientes WHERE id=1').get().nombre_empresa, 'Empresa Á');
  assert.equal((await db.getPuntosSuministroByCliente(1))[0].cups, 'ORIGINAL');
  await db.saveClienteConPuntos({ ...input, id: 1, cif: 'AAA', estado: 'inactivo', puntos: points.slice(1) });
  const saved = sql.prepare('SELECT * FROM clientes WHERE id=1').get();
  assert.deepEqual([saved.nombre_empresa, saved.cups, saved.estado, saved.agente_id], ['Nueva', 'ES01', 'inactivo', 4]);
  assert.equal((await db.getPuntosSuministroByCliente(1))[0].tipo_energia, 'GAS');
});

test('si no se puede borrar un cliente, se conserva su historial y se mantiene el plazo de retención', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO comparativas VALUES ('Empresa Á',datetime('now'),'Pendiente de aceptación');
    INSERT INTO renovaciones(cliente_id) VALUES (1)`);
  await assert.rejects(db.deleteCliente(1), /FOREIGN KEY/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 1);
  sql.exec("DELETE FROM renovaciones; INSERT INTO comparativas VALUES ('Empresa Á',datetime('now'),'Aceptada')");
  await assert.rejects(db.deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 2);
  sql.exec("DELETE FROM comparativas WHERE estado='Aceptada'");
  await db.deleteCliente(1);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE id=1').get().n, 0);
});

test('si falla la última fase de la purga, se puede reintentar sin perder el historial', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO comparativas VALUES ('Empresa Á',datetime('now','-2 years'),'Rechazada');
    UPDATE clientes SET creado_en=datetime('now','-2 years') WHERE id=1;
    CREATE TRIGGER espera BEFORE DELETE ON clientes BEGIN SELECT RAISE(ABORT,'fallo al borrar'); END`);
  await assert.rejects(db.purgeOldData(), /fallo al borrar/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 1);
  sql.exec('DROP TRIGGER espera');
  await db.purgeOldData();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE id=1').get().n, 0);
});

test('vaciar las tablas conserva todos los datos si una tabla no admite el borrado', async t => {
  const sql = database(t);
  sql.exec(`CREATE TABLE comercializadoras(id INTEGER PRIMARY KEY AUTOINCREMENT);
    CREATE TABLE tarifas_luz(id INTEGER);
    CREATE TABLE tarifas_gas(id INTEGER);
    INSERT INTO comercializadoras DEFAULT VALUES;
    INSERT INTO comparativas VALUES ('Empresa Á',datetime('now'),'Aceptada');
    CREATE TRIGGER espera BEFORE DELETE ON comercializadoras BEGIN SELECT RAISE(ABORT,'fallo al vaciar'); END`);
  await assert.rejects(db.clearAllTables(), /fallo al vaciar/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes').get().n, 4);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 1);
  sql.exec('DROP TRIGGER espera');
  await db.clearAllTables();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes').get().n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get().n, 0);
});

test('la transición automática a inactivo se puede reintentar sin dejar clientes a medias', async t => {
  const sql = database(t);
  sql.exec(`CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT);
    INSERT INTO ajustes VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":30}');
    UPDATE clientes SET creado_en=datetime('now','-2 years');
    CREATE TRIGGER espera BEFORE UPDATE OF estado ON clientes WHEN NEW.id=2 BEGIN SELECT RAISE(ABORT,'estado temporalmente bloqueado'); END`);
  const estados = () =>
    sql
      .prepare('SELECT estado FROM clientes ORDER BY id')
      .all()
      .map(row => row.estado);
  const original = estados();
  const log = t.mock.method(console, 'error', () => {});
  const failed = await db.syncClientesEstadoAutomatico();
  log.mock.restore();
  assert.match(failed.error, /temporalmente bloqueado/);
  assert.deepEqual(estados(), original);
  sql.exec('DROP TRIGGER espera');
  assert.deepEqual(await db.syncClientesEstadoAutomatico(), { transitionedCount: 2 });
  assert.deepEqual(estados(), ['inactivo', 'inactivo', 'inactivo', 'bloqueado']);
});

test('si falla la creación del agente de importación se puede reintentar sin asignar otro comercial', async t => {
  const sql = database(t);
  sql.exec(`CREATE TABLE agentes (id INTEGER PRIMARY KEY, nombre TEXT, email TEXT, telefono TEXT, activo INTEGER);
    INSERT INTO agentes (id,nombre,activo) VALUES (10,'Predeterminado',1);
    CREATE TRIGGER espera BEFORE INSERT ON agentes BEGIN SELECT RAISE(ABORT,'fallo al crear agente'); END`);
  const original = globalThis.window.__TAURI__.core.invoke;
  globalThis.window.__TAURI__.core.invoke = async (command, args) => {
    if (command !== 'db_import_clientes_batch') return original(command, args);
    for (const row of args.rows)
      sql
        .prepare('INSERT INTO clientes (nombre_empresa,cif,agente_id) VALUES (?,?,?)')
        .run(row.nombre_empresa, row.cif, row.agente_id);
    return [args.rows.length, 0, 0];
  };
  const rows = [{ nombre_empresa: 'Ficticio', cif: 'PRUEBA', agente_nombre: 'Equipo' }];
  await assert.rejects(db.importClientesBatch(rows), /fallo al crear agente/);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM clientes WHERE cif='PRUEBA'").get().n, 0);
  sql.exec('DROP TRIGGER espera');
  await db.importClientesBatch(rows);
  assert.equal(
    sql.prepare("SELECT nombre FROM agentes JOIN clientes ON agente_id=agentes.id WHERE cif='PRUEBA'").get().nombre,
    'Equipo',
  );
});

test('una renovación ya cerrada o cancelada no se puede volver a marcar desde una fila antigua', async t => {
  const sql = database(t);
  sql.exec("INSERT INTO renovaciones(id,cliente_id,estado_renovacion) VALUES (1,1,'Cancelado'),(2,1,'Renovado')");
  for (const id of [1, 2]) await assert.rejects(db.marcarRenovacionCompletada(id));
  assert.equal(
    sql.prepare('SELECT estado_renovacion FROM renovaciones WHERE id=1').get().estado_renovacion,
    'Cancelado',
  );
});

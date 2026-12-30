import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { getTauri } from '../src/js/ipc.ts';
import test, { type TestContext } from 'node:test';
import * as db from '../src/js/db.ts';
import { getClientSupplyError, type EntradaSuministro } from '../src/js/domain/supplies.ts';

test('un CUPS no se repite en una ficha aunque cambien las mayúsculas o la energía', () => {
  const first: EntradaSuministro = { cups: 'ES0031000000000002AB', tipoEnergia: 'GAS', direccionAlias: 'Principal' };
  assert.match(
    getClientSupplyError([first, { ...first, cups: first.cups.toLowerCase(), tipoEnergia: 'LUZ' }]) ?? '',
    /repetid|duplicad/i,
  );
});

function database(t: TestContext) {
  const sql = connectSqlite(t);
  sql.exec(`
    CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT, actualizado_en TEXT);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, nombre_empresa TEXT, cif TEXT UNIQUE,
      representante TEXT, cups TEXT, email TEXT, agente_id INTEGER, estado TEXT DEFAULT 'activo',
      bloqueado_en TEXT, bloqueado_hasta TEXT, creado_en TEXT);
    INSERT INTO clientes (id, nombre_empresa, cif, estado) VALUES
      (1,'Empresa Á','AAA', 'activo'), (2,'Anterior','BBB',NULL), (3,'Baja','CCC','inactivo'), (4,'Bloqueo','DDD','bloqueado');
    CREATE TABLE puntos_suministro (id INTEGER PRIMARY KEY, cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
      cups TEXT NOT NULL, direccion_alias TEXT, tipo_energia TEXT, notas TEXT, UNIQUE(cliente_id, cups));
    INSERT INTO puntos_suministro (cliente_id, cups) VALUES (1,'ORIGINAL');
    CREATE TABLE comparativas (cliente_nombre TEXT, fecha TEXT, estado TEXT, datos_cliente_json TEXT,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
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
    tipo_energia: 'Gas' as const,
    cups: 'ES01',
    comercializadora_actual: "D'Ávila",
    tarifa_actual: 'RL.2',
    fecha_firma: '2026-02-01',
    duracion_meses: 12,
    fecha_vencimiento: '2027-02-01',
    fecha_aviso_personalizada: null,
    notas: "Prueba ' ?",
  };
  await assert.rejects(db.addRenovacion({ ...input, cliente_id: 99 }), /disponible/);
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

const points: EntradaSuministro[] = [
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
  assert.equal(sql.prepare("SELECT count(*) AS n FROM clientes WHERE cif='NUEVO'").get()?.n, 0);
  await db.saveClienteConPuntos({ ...input, puntos: points.slice(0, 1) });
  const created = sql.prepare("SELECT * FROM clientes WHERE cif='NUEVO'").get();
  assert.ok(created && typeof created.id === 'number');
  assert.equal(created.cups, 'ES01');
  assert.equal((await db.getPuntosSuministroByCliente(created.id))[0].direccion_alias, 'Tienda');
  await assert.rejects(db.saveClienteConPuntos({ ...input, id: 1, cif: 'AAA', estado: 'inactivo' }), /UNIQUE/);
  assert.equal(sql.prepare('SELECT nombre_empresa FROM clientes WHERE id=1').get()?.nombre_empresa, 'Empresa Á');
  assert.equal((await db.getPuntosSuministroByCliente(1))[0].cups, 'ORIGINAL');
  await db.saveClienteConPuntos({ ...input, id: 1, cif: 'AAA', estado: 'inactivo', puntos: points.slice(1) });
  const saved = sql.prepare('SELECT * FROM clientes WHERE id=1').get();
  assert.ok(saved);
  assert.deepEqual([saved.nombre_empresa, saved.cups, saved.estado, saved.agente_id], ['Nueva', 'ES01', 'inactivo', 4]);
  assert.equal((await db.getPuntosSuministroByCliente(1))[0].tipo_energia, 'GAS');
});

test('si no se puede borrar un cliente, se conserva su historial y se mantiene el plazo de retención', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Empresa Á',datetime('now'),'Pendiente de aceptación','{"clientId":1}');
    INSERT INTO renovaciones(cliente_id,fecha_firma,fecha_vencimiento) VALUES (1,'','2020-01-01')`);
  await assert.rejects(db.deleteCliente(1), /FOREIGN KEY/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 1);
  sql.exec(
    "DELETE FROM renovaciones; INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Empresa Á',datetime('now'),'Aceptada','{\"clientId\":1}')",
  );
  await assert.rejects(db.deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 2);
  sql.exec("DELETE FROM comparativas WHERE estado='Aceptada'");
  await db.deleteCliente(1);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE id=1').get()?.n, 0);
});

test('si falla la última fase de la purga, se puede reintentar sin perder el historial', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json,estado_cambiado_en)
    VALUES ('Empresa Á',datetime('now','-2 years'),'Rechazada','{"clientId":1}',datetime('now','-400 days'));
    UPDATE clientes SET creado_en=datetime('now','-2 years') WHERE id=1;
    CREATE TRIGGER espera BEFORE DELETE ON clientes BEGIN SELECT RAISE(ABORT,'fallo al borrar'); END`);
  await assert.rejects(db.purgeOldData(), /fallo al borrar/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 1);
  sql.exec('DROP TRIGGER espera');
  await db.purgeOldData();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE id=1').get()?.n, 0);
});

test('el borrado de la ficha revierte la cascada si falla el último paso y conserva las aceptadas ajenas', async t => {
  const sql = database(t);
  sql.exec(`PRAGMA foreign_keys=ON;
    INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES
      ('Empresa Á',datetime('now'),'Pendiente de aceptación','{"clientId":1}'),
      ('Anterior',datetime('now','-7 years'),'Aceptada','{"clientId":2}');
    CREATE TRIGGER espera BEFORE DELETE ON comparativas BEGIN SELECT RAISE(ABORT,'fallo al borrar'); END`);
  await assert.rejects(
    db.deleteCliente(1, async () => true),
    /fallo al borrar/,
  );
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes').get()?.n, 4);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 2);
  assert.equal(sql.prepare('SELECT cliente_id FROM puntos_suministro').get()?.cliente_id, 1);
  sql.exec('DROP TRIGGER espera');
  await db.deleteCliente(1, async () => true);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes').get()?.n, 3);
  assert.equal(sql.prepare('SELECT estado FROM comparativas').get()?.estado, 'Aceptada');
});

test('la transición automática a inactivo se puede reintentar sin dejar clientes a medias', async t => {
  const sql = database(t);
  sql.exec(`INSERT INTO ajustes (clave, valor) VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":30}');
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
  assert.match(failed.error ?? '', /temporalmente bloqueado/);
  assert.deepEqual(estados(), original);
  sql.exec('DROP TRIGGER espera');
  assert.deepEqual(await db.syncClientesEstadoAutomatico(), { transitionedCount: 2 });
  assert.deepEqual(estados(), ['inactivo', 'inactivo', 'inactivo', 'bloqueado']);
});

test('una renovación ya cerrada o cancelada no se puede volver a marcar desde una fila antigua', async t => {
  const sql = database(t);
  sql.exec("INSERT INTO renovaciones(id,cliente_id,estado_renovacion) VALUES (1,1,'Cancelado'),(2,1,'Renovado')");
  for (const id of [1, 2]) await assert.rejects(db.marcarRenovacionCompletada(id));
  assert.equal(
    sql.prepare('SELECT estado_renovacion FROM renovaciones WHERE id=1').get()?.estado_renovacion,
    'Cancelado',
  );
});

function cartera(t: TestContext) {
  const sql = database(t);
  sql.exec(`
 CREATE TABLE agentes (id INTEGER PRIMARY KEY,nombre TEXT,telefono TEXT,email TEXT,activo INTEGER);
 INSERT INTO agentes (id,nombre,activo) VALUES (10,'María',1),(11,'Patricia',1),(12,'Baja',0);
 UPDATE clientes SET agente_id=10 WHERE id IN (1,2)`);
  return sql;
}

test('la transferencia de cartera deja intactos a los clientes sin asignar', async t => {
  const sql = cartera(t);
  await db.reassignAgenteClientes(10, 11);
  assert.deepEqual(
    sql
      .prepare('SELECT agente_id FROM clientes ORDER BY id')
      .all()
      .map(row => row.agente_id),
    [11, 11, null, null],
  );
});

test('la transferencia y el borrado se deshacen juntos si falla el último paso y admiten reintento', async t => {
  const sql = cartera(t);
  const transfer = () => db.transferirYEliminarAgente(10, 11);
  sql.exec("CREATE TRIGGER espera BEFORE DELETE ON agentes BEGIN SELECT RAISE(ABORT,'fallo al borrar'); END");
  await assert.rejects(transfer, /fallo al borrar/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE agente_id=10').get()?.n, 2);
  sql.exec('DROP TRIGGER espera');
  await transfer();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM agentes WHERE id=10').get()?.n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE agente_id=11').get()?.n, 2);
});

test('la transferencia rechaza un destino inexistente, inactivo o idéntico', async t => {
  const sql = cartera(t);
  for (const id of [10, 12, 99])
    await assert.rejects(async () => db.transferirYEliminarAgente(10, id), /destino|activo/i);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE agente_id=10').get()?.n, 2);
});

test('la asignación del comercial principal se revierte si falla la escritura de un cliente', async t => {
  const sql = cartera(t);
  sql.exec(
    "CREATE TRIGGER espera BEFORE UPDATE OF agente_id ON clientes BEGIN SELECT RAISE(ABORT,'fallo de asignación'); END",
  );
  await assert.rejects(async () => db.crearAgentePrincipal('Tercero'), /fallo de asignación/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM agentes').get()?.n, 3);
  sql.exec('DROP TRIGGER espera');
  await db.crearAgentePrincipal('Tercero');
  assert.equal(
    sql
      .prepare("SELECT count(*) AS n FROM clientes c JOIN agentes a ON a.id=c.agente_id WHERE a.nombre='Tercero'")
      .get()?.n,
    1,
  );
});

test('una ficha de agente repetida no se crea dos veces y un cambio perdido no indica éxito', async t => {
  const sql = cartera(t);
  await assert.rejects(db.addAgente(' MARÍA '), /existe|duplicado/i);
  await assert.rejects(db.updateAgente(77, 'Desaparecido'), /agente/i);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM agentes').get()?.n, 3);
});

test('una lectura fallida de agentes no dispara un alta inicial ni devuelve una tabla vacía', async t => {
  database(t);
  t.mock.method(console, 'error', () => {});
  await assert.rejects(db.getAgentes(), /agentes/);
  await assert.rejects(db.checkAgenteSetupStatus(), /agentes/);
});

test('no se duplica un documento antiguo con minúsculas, guiones o espacios', async t => {
  const sql = cartera(t);
  sql.exec("UPDATE clientes SET cif='b-12345674' WHERE id=1");
  const input = {
    nombre: 'Nueva',
    cif: 'B12345674',
    representante: '',
    email: null,
    agenteId: 11,
    puntos: points.slice(0, 1),
  };
  await assert.rejects(db.saveClienteConPuntos(input), /CIF|UNIQUE/);
  await assert.rejects(db.saveClienteConPuntos({ ...input, id: 2 }), /CIF|UNIQUE/);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes').get()?.n, 4);
});

test('el borrado de un homónimo conserva las comparativas ajenas y las antiguas ambiguas', async t => {
  const sql = cartera(t);
  sql.exec(`UPDATE clientes SET nombre_empresa='Igual' WHERE id IN (1,2);
 INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Igual',datetime('now'),'Aceptada','{"clientId":2}'),
 ('Igual',datetime('now'),'Rechazada','{"clientId":2}'),('Igual',datetime('now'),'Rechazada',NULL),
 ('Antes',datetime('now'),'Rechazada','{"clientId":1}');
 UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada'`);
  const { clients } = await db.getClientesPaginated(1, 25, 'Igual');
  assert.deepEqual(
    clients.map(c => [c.id, c.tiene_aceptada]),
    [
      [1, 0],
      [2, 1],
    ],
  );
  await db.deleteCliente(1, async () => true);
  assert.deepEqual(
    sql
      .prepare('SELECT cliente_nombre FROM comparativas')
      .all()
      .map(r => r.cliente_nombre),
    ['Igual', 'Igual', 'Igual'],
  );
});

test('el cambio de nombre no elimina la protección de una aceptación reciente por identificador', async t => {
  const sql = cartera(t);
  sql.exec(
    `INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Antes',datetime('now'),'Aceptada','{"clientId":1}')`,
  );
  await assert.rejects(db.deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
});

test('el filtro encuentra puntos secundarios y corrige una página fuera de rango', async t => {
  const sql = cartera(t);
  sql.exec("INSERT INTO puntos_suministro(cliente_id,cups) VALUES (1,'SEGUNDO')");
  const result = await db.getClientesPaginated(9, 1, 'SEGUNDO');
  assert.deepEqual([result.page, result.totalCount, result.clients[0]?.id], [1, 1, 1]);
  assert.equal((await db.searchClientes('SEGUNDO'))[0]?.id, 1);
});

test('la purga mantiene una ficha renombrada con una comparativa vigente identificada', async t => {
  const sql = cartera(t);
  sql.exec(`UPDATE clientes SET creado_en=datetime('now','-2 years') WHERE id=2;
 INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Nombre anterior',datetime('now'),'Aceptada','{"clientId":2}')`);
  await db.purgeOldData();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM clientes WHERE id=2').get()?.n, 1);
});

test('la revisión de inactividad limita las lecturas aunque crezca la cartera y respeta las comparativas recientes', async t => {
  const sql = cartera(t);
  sql.exec(`INSERT INTO ajustes (clave, valor) VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":30}');
 WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i+1 FROM n WHERE i<109)
 INSERT INTO clientes(id,cif,nombre_empresa,creado_en) SELECT i,'DOC'||i,'Nombre'||i,datetime('now','-150 days') FROM n;
 INSERT INTO renovaciones(cliente_id,fecha_firma,fecha_vencimiento) SELECT id,'',date('now','-90 days') FROM clientes WHERE id>11;
 INSERT INTO comparativas (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Nombre anterior',datetime('now'),'Aceptada','{"clientId":10}'),
 ('Nombre11',datetime('now','-430 days'),'Aceptada','{"clientId":11}'),
 ('Nombre12',datetime('now'),'Rechazada','{"clientId":12}'),
 ('Nombre13',datetime('now','-45 days'),'Rechazada','{"clientId":13}');`);
  const core = getTauri()?.core;
  assert.ok(core);
  const invoke = core.invoke;
  let reads = 0;
  core.invoke = async (command, args) => {
    if (command === 'db_select') reads++;
    return invoke(command, args);
  };
  const result = await db.syncClientesEstadoAutomatico();
  assert.equal(result.transitionedCount, 98);
  assert.deepEqual(
    sql
      .prepare("SELECT id FROM clientes WHERE id>=10 AND estado='activo' ORDER BY id")
      .all()
      .map(row => row.id),
    [10, 12],
  );
  assert.ok(reads <= 5, 'Se hicieron ' + reads + ' lecturas al revisar 100 fichas');
});

test('el alta manual exige la misma duración y fechas válidas que el formulario antes de escribir en SQLite', async t => {
  const sql = database(t);
  const input = {
    cliente_id: 1,
    tipo_energia: 'Luz' as const,
    cups: 'ES0031000000000002AB',
    comercializadora_actual: 'Ejemplo',
    tarifa_actual: 'Ejemplo',
    notas: '',
    fecha_firma: '2028-02-29',
    duracion_meses: 12,
    fecha_vencimiento: '2029-02-28',
    fecha_aviso_personalizada: null,
  };
  for (const duracion_meses of [0, 1.5, 100]) {
    await assert.rejects(db.addRenovacion({ ...input, duracion_meses }), /duración/i);
  }
  for (const fecha_vencimiento of ['2028-02-28', '2029-02-29', '']) {
    await assert.rejects(db.addRenovacion({ ...input, fecha_vencimiento }), /fechas/i);
  }
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM renovaciones').get()?.n, 0);
  await db.addRenovacion(input);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM renovaciones').get()?.n, 1);
});

test('la lista y la página calculan las aceptadas sin volver a leer el historial por cada ficha', async t => {
  const sql = cartera(t);
  let visits = 0;
  sql.function('leer_titular', value => {
    visits++;
    return value;
  });
  sql.exec(`
    WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i+1 FROM n WHERE i<109)
    INSERT INTO clientes(id,cif,nombre_empresa) SELECT i,'DOC'||i,'Igual' FROM n;
    ALTER TABLE comparativas RENAME TO muestras;
    CREATE VIEW comparativas AS SELECT rowid AS rowid, estado, leer_titular(datos_cliente_json) AS datos_cliente_json FROM muestras;
    INSERT INTO muestras (cliente_nombre,fecha,estado,datos_cliente_json) SELECT 'Antes',datetime('now'),'Aceptada',json_object('clientId',id)
      FROM clientes WHERE id>=10 AND id%2=0;
    INSERT INTO muestras (cliente_nombre,fecha,estado,datos_cliente_json) VALUES ('Igual',datetime('now'),'Aceptada','{"clientId":"11"}'),
      ('Igual',datetime('now'),'Aceptada','{}'), ('Igual',datetime('now'),'Aceptada','{'),
      ('Igual',datetime('now'),'Rechazada','{"clientId":11}'),
      ('Igual',datetime('now'),'Aceptada','{"clientId":10}');
  `);
  const verify = (clients: Awaited<ReturnType<typeof db.getClientes>>) => {
    for (const client of clients) assert.equal(client.tiene_aceptada, Number(client.id >= 10 && client.id % 2 === 0));
    // El criterio de titularidad valida y extrae varios campos de cada JSON.
    assert.ok(visits <= 55 * 5, 'Se leyeron los datos de las comparativas ' + visits + ' veces para 55 filas');
    visits = 0;
  };
  const clients = await db.getClientes();
  assert.equal(clients.length, 103);
  verify(clients);
  const page = await db.getClientesPaginated(2, 25, 'Igual');
  assert.equal(page.totalCount, 100);
  assert.equal(page.clients[0]?.id, 35);
  verify(page.clients);
});

test('la selección sin límite conserva el orden y los homónimos sin acceder al historial', async t => {
  const sql = database(t);
  sql.exec(`
    DROP TABLE comparativas;
    WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i+1 FROM n WHERE i<109)
    INSERT INTO clientes(id,cif,nombre_empresa) SELECT i,'DOC'||i,'Nombre' FROM n;
  `);
  assert.equal((await db.getClientesForSelect()).length, 100);
  const clients = await db.getClientesForSelect('all');
  assert.equal(clients.length, 102);
  assert.deepEqual(clients[0], { id: 2, nombre_empresa: 'Anterior', cif: 'BBB', estado: null, cups: null });
  assert.equal(clients.at(-1)?.id, 109);
  assert.deepEqual(
    (await db.getClientesForSelect(3, false)).map(c => c.id),
    [2, 3, 1],
  );
});

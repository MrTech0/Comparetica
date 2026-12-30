import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { testCore } from '../test-support/environment.ts';
import {
  deleteCliente,
  purgeOldData,
  saveClientInactivityParams,
  syncClientesEstadoAutomatico,
  updateClienteEstado,
} from '../src/js/db.ts';

function database(t: TestContext) {
  const sql = connectSqlite(t);
  sql.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, actualizado_en TEXT);
    CREATE TABLE comparativas (cliente_nombre TEXT, estado TEXT, fecha TIMESTAMP, datos_cliente_json TEXT,
      estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, nombre_empresa TEXT, cif TEXT, creado_en TEXT, estado TEXT DEFAULT 'activo',
      bloqueado_en TEXT, bloqueado_hasta DATE);
    CREATE TABLE puntos_suministro (cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE, cups TEXT);
    CREATE TABLE renovaciones (cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
      fecha_firma DATE DEFAULT '', fecha_vencimiento DATE);
  `);
  return sql;
}

function clients(sql: ReturnType<typeof connectSqlite>) {
  return sql
    .prepare('SELECT nombre_empresa FROM clientes ORDER BY id')
    .all()
    .map(row => row.nombre_empresa);
}

test('dos purgas conservan el suministro y todos los contratos si alguno sigue vigente', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('Con contrato', datetime('now', '-400 days'));
    INSERT INTO puntos_suministro VALUES (1, 'ES01');
    INSERT INTO renovaciones VALUES
      (1, date('now','-2 years'), date('now','-1 year')),
      (1, date('now','-15 days'), date('now','+350 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Con contrato', 'Rechazada', datetime('now','-380 days'), '{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha;
  `);

  await purgeOldData();
  await purgeOldData();

  assert.deepEqual(clients(sql), ['Con contrato']);
  assert.equal(sql.prepare('SELECT cups FROM puntos_suministro').get()?.cups, 'ES01');
  assert.equal(sql.prepare('SELECT count(*) AS n FROM renovaciones').get()?.n, 2);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 0);
});

test('la purga respeta el último día del margen configurado para cada contrato', async t => {
  const sql = database(t);
  await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 45 });
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES
      ('Último día', datetime('now','-366 days')), ('Fuera de plazo', datetime('now','-366 days')),
      ('Vence hoy', datetime('now','-400 days')), ('Sin contrato', datetime('now','-364 days'));
    INSERT INTO puntos_suministro VALUES (2, 'ES02');
    INSERT INTO renovaciones (cliente_id, fecha_vencimiento) VALUES
      (1, date('now','localtime','-45 days')), (2, date('now','localtime','-46 days')),
      (3, date('now','localtime')), (1, date('now','localtime','-2 years'));
  `);

  await purgeOldData();

  assert.deepEqual(clients(sql), ['Último día', 'Vence hoy', 'Sin contrato']);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM puntos_suministro').get()?.n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM renovaciones').get()?.n, 3);
});

test('el margen inicial y el formato anterior de ajustes se aplican sin reescribirlos', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES
      ('En plazo', datetime('now','-400 days')), ('Vencido', datetime('now','-400 days'));
    INSERT INTO renovaciones (cliente_id, fecha_vencimiento) VALUES
      (1, date('now','localtime','-30 days')), (2, date('now','localtime','-31 days'));
  `);
  await purgeOldData();
  assert.deepEqual(clients(sql), ['En plazo']);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM ajustes').get()?.n, 0);

  sql.exec(`INSERT INTO ajustes (clave, valor) VALUES
    ('client_inactivity_params','{"cliente_inactivo_meses_nuevo":3,"cliente_inactivo_dias_vencimiento":15}')`);
  await purgeOldData();
  assert.deepEqual(clients(sql), []);
});

test('la purga conserva las renovaciones si no puede confirmar la fecha de vencimiento', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES
      ('Vacía', datetime('now','-400 days')), ('Nula', datetime('now','-400 days')),
      ('Imposible', datetime('now','-400 days')), ('Incoherente', datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES
      (1, '', ''), (2, '', NULL), (3, '', '2020-02-31'), (4, '2021-10-10', '2020-01-01'),
      (1, '', '2020-01-01');
  `);
  await purgeOldData();
  assert.deepEqual(clients(sql), ['Vacía', 'Nula', 'Imposible', 'Incoherente']);
});

test('la purga se adapta si se amplía el margen antes de borrar las fichas', async t => {
  const sql = database(t);
  await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 30 });
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('En el nuevo margen', datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES (1, '', date('now','localtime','-40 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('En el nuevo margen', 'Rechazada', datetime('now','-380 days'), '{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha;
    CREATE TRIGGER ampliar AFTER DELETE ON comparativas BEGIN
      UPDATE ajustes SET valor='{"mesesNuevo":3,"diasVencimiento":60}' WHERE clave='client_inactivity_params';
    END;
  `);
  await purgeOldData();
  await purgeOldData();
  assert.deepEqual(clients(sql), ['En el nuevo margen']);
});

test('una configuración dañada impide borrar contratos incluso después de 30 días', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('Con contrato', datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES (1, '', date('now','localtime','-60 days'));
  `);
  for (const raw of ['{', 'null', '{"mesesNuevo":3,"diasVencimiento":-1}', '{"mesesNuevo":3}']) {
    sql.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('client_inactivity_params', ?)").run(raw);
    await purgeOldData();
    assert.deepEqual(clients(sql), ['Con contrato'], raw);
  }
});

test('si los plazos son ilegibles no se purgan ni las fichas sin contratos ni el historial', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('Antigua', datetime('now','-400 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Rechazo','Rechazada',datetime('now','-2 years'),'{"clientId":1}'),
      ('Propuesta','Pendiente de aceptación',datetime('now','-7 years'),'{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';
    INSERT INTO ajustes (clave, valor) VALUES ('client_inactivity_params','{');
  `);
  await purgeOldData();
  assert.deepEqual(clients(sql), ['Antigua']);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 2);

  await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 30 });
  await purgeOldData();
  assert.deepEqual(clients(sql), []);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 0);
});

test('la purga vuelve a comprobar los plazos dentro del lote antes de borrar el historial', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('Antigua', datetime('now','-400 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Rechazo','Rechazada',datetime('now','-2 years'),'{"clientId":1}'),
      ('Propuesta','Pendiente de aceptación',datetime('now','-7 years'),'{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';
  `);
  const core = testCore();
  const invoke = core.invoke;
  core.invoke = async (...call) => {
    if (call[0] === 'db_execute_batch') {
      sql.exec("INSERT INTO ajustes (clave, valor) VALUES ('client_inactivity_params','null')");
    }
    return invoke(...call);
  };
  await purgeOldData();
  assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 2);
});

test('una clave antigua no enmascara un plazo actual inválido o contradictorio', async t => {
  const sql = database(t);
  t.mock.method(console, 'error', () => {});
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES ('Con contrato', datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES (1, '', date('now','localtime','-60 days'));
  `);
  for (const days of [null, 0, '30', 1.5, 15, 181]) {
    const raw = JSON.stringify({ mesesNuevo: 3, diasVencimiento: days, cliente_inactivo_dias_vencimiento: 30 });
    sql.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('client_inactivity_params', ?)").run(raw);
    const result = await syncClientesEstadoAutomatico();
    assert.match(result.error ?? '', /plazos de inactividad/, raw);
    await purgeOldData();
    assert.deepEqual(clients(sql), ['Con contrato'], raw);
    assert.equal(sql.prepare('SELECT estado FROM clientes').get()?.estado, 'activo');
  }
});

test('las fechas de alta o bloqueo dudosas impiden borrar la ficha por antigüedad', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en, estado, bloqueado_en, bloqueado_hasta) VALUES
      ('Sin alta', '', 'activo', NULL, NULL),
      ('Alta imposible', '2020-02-31 10:00:00', 'activo', NULL, NULL),
      ('Plazo invertido', datetime('now','-400 days'), 'bloqueado', '2022-01-30T00:00:00Z', '2021-01-01'),
      ('Cumplido', datetime('now','-400 days'), 'bloqueado', '2015-01-01T00:00:00.000Z', '2021-01-01');
  `);
  await purgeOldData();
  assert.deepEqual(clients(sql), ['Sin alta', 'Alta imposible', 'Plazo invertido']);
});

test('un bloqueo protege hasta su último día y se conserva si faltan datos o son incoherentes', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, estado, bloqueado_hasta) VALUES
      ('Normal', 'activo', NULL), ('Hoy', 'bloqueado', date('now','localtime')),
      ('Vencido', 'bloqueado', date('now','localtime','-1 day')), ('Sin fecha', 'bloqueado', NULL),
      ('Imposible', 'bloqueado', '2021-02-29'), ('Futura', 'activo', date('now','+1 year')),
      ('Solo inicio', 'inactivo', NULL);
    UPDATE clientes SET creado_en=datetime('now','-400 days');
    UPDATE clientes SET bloqueado_en=datetime('now','-1 day') WHERE id=7;
    INSERT INTO puntos_suministro VALUES (1, 'ES01');
  `);
  await updateClienteEstado(1, 'bloqueado');
  await purgeOldData();
  await purgeOldData();
  assert.deepEqual(clients(sql), ['Normal', 'Hoy', 'Sin fecha', 'Imposible', 'Futura', 'Solo inicio']);
  assert.equal(sql.prepare('SELECT cups FROM puntos_suministro').get()?.cups, 'ES01');
});

test('la purga respeta los plazos por estado y conserva clientes con comparativas vigentes', async t => {
  const sql = database(t);

  // Una hora de margen a cada lado evita depender del segundo en que se ejecuta la purga.
  sql.exec(`
    INSERT INTO comparativas (cliente_nombre,estado,fecha) VALUES
      ('Pendiente antigua', 'Pendiente de aceptación', datetime('now', '-365 days', '-1 hour')),
      ('Pendiente reciente', 'Pendiente de aceptación', datetime('now', '-365 days', '+1 hour')),
      ('Rechazada antigua', 'Rechazada', datetime('now', '-365 days', '-1 hour')),
      ('Rechazada reciente', 'Rechazada', datetime('now', '-365 days', '+1 hour')),
      ('Sin estado antigua', NULL, datetime('now', '-365 days', '-1 hour')),
      ('Sin estado reciente', NULL, datetime('now', '-365 days', '+1 hour')),
      ('Aceptada antigua', 'Aceptada', datetime('now', '-6 years', '-1 hour')),
      ('Aceptada vigente', 'Aceptada', datetime('now', '-6 years', '+1 hour'));
    UPDATE comparativas SET datos_cliente_json='{"clientId":1}';
    UPDATE comparativas SET datos_cliente_json='{"clientId":2}' WHERE cliente_nombre='Aceptada antigua';
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';

    INSERT INTO clientes (nombre_empresa,creado_en) VALUES
      ('Aceptada vigente', datetime('now', '-7 years')),
      ('Aceptada antigua', datetime('now', '-7 years')),
      ('Sin historial antiguo', datetime('now', '-365 days', '-1 hour')),
      ('Sin historial reciente', datetime('now', '-365 days', '+1 hour'));
  `);

  await purgeOldData();

  const comparisons = sql.prepare('SELECT cliente_nombre FROM comparativas ORDER BY cliente_nombre').all();
  assert.deepEqual(
    comparisons.map(row => row.cliente_nombre),
    ['Aceptada antigua', 'Aceptada vigente', 'Pendiente reciente', 'Rechazada reciente', 'Sin estado reciente'],
  );
  const clients = sql.prepare('SELECT nombre_empresa FROM clientes ORDER BY nombre_empresa').all();
  assert.deepEqual(
    clients.map(row => row.nombre_empresa),
    ['Aceptada antigua', 'Aceptada vigente', 'Sin historial reciente'],
  );
});

test('dos arranques conservan la ficha activa ante cualquier contrato dudoso hasta que se corrija', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES
      ('Vacío',datetime('now','-400 days')), ('Nulo',datetime('now','-400 days')),
      ('Imposible',datetime('now','-400 days')), ('Invertido',datetime('now','-400 days')),
      ('Firma imposible',datetime('now','-400 days')), ('Con propuesta',datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES
      (1,'',''),(1,'','2020-01-01'),(2,'',NULL),(3,'','2020-02-31'),
      (4,'2020-05-01','2020-01-01'),(5,'2020-02-31','2020-05-01');
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Con propuesta','Rechazada',datetime('now'),'{"clientId":6}');
  `);
  for (let i = 0; i < 2; i++) {
    await purgeOldData();
    assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
    assert.equal(sql.prepare("SELECT count(*) AS n FROM clientes WHERE estado='activo'").get()?.n, 6);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM renovaciones').get()?.n, 6);
  }
  sql.exec(
    `UPDATE renovaciones SET fecha_vencimiento=date('now','localtime','-31 days'),fecha_firma='' WHERE cliente_id=1`,
  );
  assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
  assert.equal(sql.prepare('SELECT estado FROM clientes WHERE id=1').get()?.estado, 'inactivo');
  await purgeOldData();
  assert.deepEqual(clients(sql), ['Nulo', 'Imposible', 'Invertido', 'Firma imposible', 'Con propuesta']);
});

test('la revisión respeta el margen por día local, la firma vacía del CSV y las propuestas recientes con contrato', async t => {
  const sql = database(t);
  await saveClientInactivityParams({ mesesNuevo: 1, diasVencimiento: 45 });
  sql.exec(`
    INSERT INTO clientes (nombre_empresa, creado_en) VALUES
      ('En plazo',datetime('now','-300 days')), ('Fuera',datetime('now','-300 days')),
      ('Actividad',datetime('now','-300 days')), ('Antigua',datetime('now','-300 days'));
    INSERT INTO renovaciones (cliente_id,fecha_vencimiento) VALUES
      (1,date('now','localtime','-45 days')), (2,date('now','localtime','-46 days')),
      (3,date('now','localtime','-60 days')), (4,date('now','localtime','-60 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES
      ('Actividad','Rechazada',datetime('now','-40 days'),'{"clientId":3}'),
      ('Antigua','Pendiente de aceptación',datetime('now','-46 days'),'{"clientId":4}');
  `);
  assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 2 });
  assert.deepEqual(
    sql
      .prepare("SELECT id FROM clientes WHERE estado='activo' ORDER BY id")
      .all()
      .map(row => row.id),
    [1, 3],
  );
});

test('dos arranques conservan las fechas dudosas, sus fichas y suministros sin frenar la purga válida', async t => {
  const sql = database(t);
  const dates = [
    null,
    '',
    '0000-00-00',
    '01/12/2026',
    '2020-02-31',
    'ilegible',
    '0000-01-01',
    '1900-02-29',
    '2019-02-29 12:00:00',
    '2018-03-01 24:00:00',
    '2018-03-01 12:60:00',
    '2018-03-01 12:34:60',
    '2018-02-30T00:00:00.000Z',
    '2018-01-01 00:00:00 extra',
    2451545,
  ];
  const insert = sql.prepare(
    'INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES (?, ?, ?, ?)',
  );
  const states = ['Aceptada', 'Pendiente de aceptación', 'Rechazada', null];
  for (const [i, date] of dates.entries()) {
    sql
      .prepare("INSERT INTO clientes (nombre_empresa, creado_en) VALUES (?,datetime('now','-400 days'))")
      .run('Ficha ' + i);
    sql.prepare('INSERT INTO puntos_suministro VALUES (?,?)').run(i + 1, 'ES' + i);
    insert.run('Antes ' + i, 'Aceptada', date, JSON.stringify({ clientId: i + 1 }));
    insert.run('Historial ' + i, states[i % states.length], date, '{}');
  }
  const read = () => sql.prepare('SELECT * FROM comparativas ORDER BY rowid').all();
  const original = read();
  sql.exec(`
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Antigua','Rechazada','2000-02-29','{"clientId":1}'),
      ('Antigua','Pendiente de aceptación','2000-02-29 23:59:59','{"clientId":1}'),
      ('Antigua',NULL,'2000-02-29T23:59:59.999Z','{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE cliente_nombre='Antigua' AND estado='Rechazada';
  `);
  for (let i = 0; i < 2; i++) {
    await purgeOldData();
    assert.deepEqual(read(), original);
    assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
    assert.equal(clients(sql).length, dates.length);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM puntos_suministro').get()?.n, dates.length);
  }
});

test('la actividad de una ficha no se descarta al ignorar o normalizar una fecha inválida', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa,creado_en) VALUES
      ('Pendiente',datetime('now','-400 days')), ('Rechazo',datetime('now','-400 days')),
      ('Aceptada',datetime('now','-400 days')), ('Control',datetime('now','-400 days'));
    INSERT INTO renovaciones VALUES (2,'',date('now','-90 days'));
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES
      ('Pendiente','Pendiente de aceptación',NULL,'{"clientId":1}'),
      ('Pendiente','Rechazada',datetime('now','-200 days'),'{"clientId":1}'),
      ('Rechazo','Rechazada','01/12/2026','{"clientId":2}'),
      ('Antes','Aceptada','2020-02-31','{"clientId":3}'),
      ('Control','Rechazada',datetime('now','-200 days'),'{"clientId":4}');
  `);
  await syncClientesEstadoAutomatico();
  assert.deepEqual(
    sql
      .prepare("SELECT id FROM clientes WHERE estado='activo' ORDER BY id")
      .all()
      .map(row => row.id),
    [1, 2, 3],
  );
  sql.exec("UPDATE comparativas SET fecha=datetime('now','-500 days')");
  assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 3 });
});

test('el borrado de la ficha se detiene antes de eliminar historial si alguna fecha es dudosa', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa,creado_en) VALUES ('Nueva',datetime('now','-400 days'));
    INSERT INTO puntos_suministro VALUES (1,'ES01');
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Nueva','Rechazada',datetime('now'),'{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha;
  `);
  for (const [state, date] of [
    ['Aceptada', '01/12/2026'],
    ['Aceptada', null],
    ['Rechazada', ''],
    ['Pendiente de aceptación', '2020-02-31'],
    [null, 'ilegible'],
  ] as const) {
    sql
      .prepare(
        "INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES ('Anterior', ?, ?, '{\"clientId\":1}')",
      )
      .run(state, date);
    await assert.rejects(deleteCliente(1), /fecha/i);
    assert.deepEqual(clients(sql), ['Nueva']);
    assert.equal(sql.prepare('SELECT cups FROM puntos_suministro').get()?.cups, 'ES01');
    assert.equal(sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 2);
    sql.exec("DELETE FROM comparativas WHERE cliente_nombre='Anterior'");
  }
  await deleteCliente(1, async () => true);
  assert.deepEqual(clients(sql), []);
});

test('en el segundo exacto de vencimiento se mantiene la protección y solo se purga al superarlo', async t => {
  const sql = database(t);
  // La vista obtiene la misma hora de SQLite que cada sentencia de borrado, sin esperas ni reloj simulado.
  sql.exec(`
    ALTER TABLE comparativas RENAME TO muestras;
    CREATE VIEW comparativas AS
      SELECT rowid AS rowid, cliente_nombre, estado, datetime('now', CASE WHEN estado='Aceptada' THEN '-6 years' ELSE '-365 days' END, fecha) AS fecha,
        datos_cliente_json, CASE WHEN estado='Rechazada' THEN datetime('now','-365 days',fecha) END AS estado_cambiado_en,
        estado_contrato,estado_cobro,fecha_cobro FROM muestras;
    CREATE TRIGGER borrar INSTEAD OF DELETE ON comparativas BEGIN
      DELETE FROM muestras WHERE cliente_nombre=OLD.cliente_nombre;
    END;
    INSERT INTO clientes (nombre_empresa) VALUES ('En el límite');
    INSERT INTO muestras (cliente_nombre,estado,fecha,datos_cliente_json) VALUES
      ('En el límite','Aceptada','0 seconds','{"clientId":1}'),('Anterior','Aceptada','-1 second','{"clientId":1}'),
      ('Posterior','Aceptada','+1 second','{"clientId":1}'),('Hoy','Rechazada','0 seconds','{"clientId":1}'),
      ('Antes','Rechazada','-1 second','{"clientId":1}'),('Después','Rechazada','+1 second','{"clientId":1}');
  `);
  await assert.rejects(deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
  await purgeOldData();
  assert.deepEqual(
    sql
      .prepare('SELECT cliente_nombre FROM muestras ORDER BY rowid')
      .all()
      .map(row => row.cliente_nombre),
    ['En el límite', 'Anterior', 'Posterior', 'Hoy', 'Después'],
  );
  sql.exec(`
    DROP VIEW comparativas;
    ALTER TABLE muestras RENAME TO comparativas;
    UPDATE comparativas SET fecha=datetime('now','-6 years','-1 second');
  `);
  await assert.rejects(deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
  assert.deepEqual(clients(sql), ['En el límite']);
});

test('una fecha sin hora se conserva hasta que haya transcurrido su último día completo', async t => {
  const sql = database(t);
  sql.exec(`
    INSERT INTO clientes (nombre_empresa) VALUES ('Día límite');
    INSERT INTO comparativas (cliente_nombre,estado,fecha,datos_cliente_json) VALUES
      ('Día límite','Aceptada',date('now','-6 years'),'{"clientId":1}'),
      ('Propuesta','Rechazada',date('now','-365 days'),'{"clientId":1}'),
      ('Anterior','Rechazada',date('now','-366 days'),'{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';
  `);
  await purgeOldData();
  assert.deepEqual(
    sql
      .prepare('SELECT cliente_nombre FROM comparativas ORDER BY rowid')
      .all()
      .map(row => row.cliente_nombre),
    ['Día límite', 'Propuesta'],
  );
  await assert.rejects(deleteCliente(1), /OBLIGACION_LEGAL_RETENCION/);
});

import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { testCore } from '../test-support/environment.ts';
import { deleteCliente, saveClientInactivityParams } from '../src/js/db.ts';

function setup(t: TestContext) {
  const sql = connectSqlite(t);
  sql.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE clientes(id INTEGER PRIMARY KEY, nombre_empresa TEXT, cif TEXT, estado TEXT,
      bloqueado_en TEXT, bloqueado_hasta TEXT);
    CREATE TABLE puntos_suministro(id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE, cups TEXT);
    CREATE TABLE renovaciones(cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE, fecha_firma TEXT, fecha_vencimiento TEXT);
    CREATE TABLE comparativas(estado TEXT, fecha TEXT, datos_cliente_json TEXT,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER, cliente_id INTEGER);
    CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT, actualizado_en TEXT);
    INSERT INTO clientes VALUES (1,'Empresa','A1','inactivo',NULL,NULL);
    INSERT INTO puntos_suministro(cliente_id,cups) VALUES (1,'P1');
    INSERT INTO renovaciones VALUES (1,'',date('now','localtime','-46 days'));
    INSERT INTO comparativas (estado,fecha,datos_cliente_json) VALUES ('Pendiente de aceptación',datetime('now'),'{"clientId":1}'),
      ('Rechazada',datetime('now'),'{"clientId":1}');
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';
  `);
  const counts = () =>
    ['clientes', 'puntos_suministro', 'renovaciones', 'comparativas'].map(
      table => sql.prepare('SELECT count(*) AS n FROM ' + table).get()?.n,
    );
  return { sql, counts };
}

test('el borrado manual respeta el último día del margen elegido y comprueba todos los contratos', async t => {
  const { sql, counts } = setup(t);
  await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 45 });
  sql.exec("INSERT INTO renovaciones VALUES (1,'',date('now','localtime','-45 days'))");
  for (const dates of [
    "fecha_firma=''",
    "fecha_vencimiento=date('now','+1 year')",
    'fecha_vencimiento=NULL',
    "fecha_vencimiento='2020-02-31'",
    "fecha_firma='2021-01-02',fecha_vencimiento='2021-01-01'",
  ]) {
    sql.exec('UPDATE renovaciones SET ' + dates + ' WHERE rowid=2');
    await assert.rejects(
      deleteCliente(1, async () => true),
      /contrato/i,
    );
    assert.deepEqual(counts(), [1, 1, 2, 2]);
  }
  sql.exec("UPDATE renovaciones SET fecha_firma='2020-01-01'");
  await deleteCliente(1, async () => true);
  assert.deepEqual(counts(), [0, 0, 0, 0]);
});

test('si el margen guardado es ilegible se conserva el contrato', async t => {
  const { sql, counts } = setup(t);
  sql.exec("INSERT INTO ajustes VALUES ('client_inactivity_params','null',NULL)");
  await assert.rejects(
    deleteCliente(1, async () => true),
    /plazos|contrato/i,
  );
  assert.deepEqual(counts(), [1, 1, 1, 2]);
});

test('el bloqueo protege hasta su último día y mientras sea dudoso', async t => {
  const { sql, counts } = setup(t);
  for (const block of [
    "bloqueado_hasta=date('now','localtime')",
    "bloqueado_hasta='2021-02-29'",
    "bloqueado_hasta=NULL,estado='bloqueado'",
    "bloqueado_en='2021-01-03',bloqueado_hasta='2021-01-02'",
  ]) {
    sql.exec('UPDATE clientes SET ' + block);
    await assert.rejects(
      deleteCliente(1, async () => true),
      /bloqueo/i,
    );
    assert.deepEqual(counts(), [1, 1, 1, 2]);
  }
  sql.exec("UPDATE clientes SET bloqueado_en='2021-01-01'");
  // Haber superado el plazo no devuelve el expediente al operador.
  await assert.rejects(
    deleteCliente(1, async () => assert.fail('No debe ofrecerse la ficha')),
    /bloqueo/i,
  );
  assert.deepEqual(counts(), [1, 1, 1, 2]);
  sql.exec("UPDATE clientes SET estado='inactivo',bloqueado_en=NULL,bloqueado_hasta=NULL");
  await deleteCliente(1, async () => true);
  assert.deepEqual(counts(), [0, 0, 0, 0]);
});

test('un estado de comparativa desconocido impide borrar el historial', async t => {
  const { sql, counts } = setup(t);
  sql.exec("UPDATE comparativas SET estado='Otro'");
  await assert.rejects(
    deleteCliente(1, async () => true),
    /estado/i,
  );
  assert.deepEqual(counts(), [1, 1, 1, 2]);
});

for (const [change, statement] of Object.entries({
  aceptación: "UPDATE comparativas SET estado='Aceptada' WHERE rowid=1",
  'nueva aceptada': `INSERT INTO comparativas (estado,fecha,datos_cliente_json) VALUES ('Aceptada',datetime('now'),'{"clientId":1}')`,
  'fecha dudosa': "UPDATE comparativas SET fecha=''",
  'titularidad incierta': 'INSERT INTO resguardos_comparativas VALUES (8,1)',
  bloqueo: "UPDATE clientes SET estado='bloqueado',bloqueado_hasta=date('now','+1 year')",
  contrato: "UPDATE renovaciones SET fecha_vencimiento=date('now','+1 day')",
  margen: `INSERT INTO ajustes VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":60}',NULL)`,
  identidad: "UPDATE clientes SET cif='B2'",
  'nueva pendiente': `INSERT INTO comparativas (estado,fecha,datos_cliente_json) VALUES (NULL,datetime('now'),'{"clientId":1}')`,
  'suministro sustituido':
    "DELETE FROM puntos_suministro; INSERT INTO puntos_suministro(cliente_id,cups) VALUES (1,'P2')",
  'ficha ya borrada': 'DELETE FROM clientes',
})) {
  test('el borrado manual se cancela si cambia la ficha antes de la transacción · ' + change, async t => {
    const { sql, counts } = setup(t);
    const core = testCore();
    const invoke = core.invoke;
    let before: ReturnType<typeof counts> | undefined;
    core.invoke = async (...call) => {
      if (call[0] === 'db_execute_batch') {
        sql.exec(statement);
        before = counts();
      }
      return invoke(...call);
    };
    await assert.rejects(
      deleteCliente(1, async () => true),
      /cambiad/i,
    );
    assert.deepEqual(counts(), before);
  });
}

test('si solo se elimina parte del historial se recuperan también la ficha, los suministros y los contratos', async t => {
  const { sql, counts } = setup(t);
  sql.exec(
    "CREATE TRIGGER omitir BEFORE DELETE ON comparativas WHEN OLD.estado='Rechazada' BEGIN SELECT RAISE(IGNORE); END;",
  );
  await assert.rejects(
    deleteCliente(1, async () => true),
    /cambiad/i,
  );
  assert.deepEqual(counts(), [1, 1, 1, 2]);
  sql.exec('DROP TRIGGER omitir');
  await deleteCliente(1, async () => true);
  assert.deepEqual(counts(), [0, 0, 0, 0]);
});

test('un año cero o negativo no acredita el fin de un bloqueo ni de un contrato', async t => {
  const { sql, counts } = setup(t);
  for (const date of ['0000-01-01', '-0001-01-01']) {
    sql.prepare('UPDATE renovaciones SET fecha_firma=?, fecha_vencimiento=?').run('', date);
    await assert.rejects(
      deleteCliente(1, async () => true),
      /contrato/i,
    );
    sql.prepare("UPDATE renovaciones SET fecha_firma=?, fecha_vencimiento='2020-01-01'").run(date);
    await assert.rejects(
      deleteCliente(1, async () => true),
      /contrato/i,
    );
    sql.exec("UPDATE renovaciones SET fecha_firma=''");
    sql.prepare("UPDATE clientes SET estado='bloqueado', bloqueado_hasta=?").run(date);
    await assert.rejects(
      deleteCliente(1, async () => true),
      /bloqueo/i,
    );
    sql.exec("UPDATE clientes SET estado='activo',bloqueado_hasta=NULL");
    assert.deepEqual(counts(), [1, 1, 1, 2]);
  }
});

test('si no se reconoce el estado de la ficha se conserva por precaución', async t => {
  const { sql, counts } = setup(t);
  sql.exec("UPDATE clientes SET estado='Bloqueado'");
  await assert.rejects(
    deleteCliente(1, async () => true),
    /bloqueo|estado/i,
  );
  assert.deepEqual(counts(), [1, 1, 1, 2]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { getDb, purgeOldData } from '../src/js/db.js';

test('la purga respeta los plazos por estado y conserva clientes con comparativas vigentes', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  t.mock.method(await getDb(), 'execute', async (query, params = []) => sql.prepare(query).run(...params));

  // Una hora de margen a cada lado evita depender del segundo en que se ejecuta la purga.
  sql.exec(`
    CREATE TABLE comparativas (cliente_nombre TEXT, estado TEXT, fecha TEXT);
    INSERT INTO comparativas VALUES
      ('Pendiente antigua', 'Pendiente de aceptación', datetime('now', '-365 days', '-1 hour')),
      ('Pendiente reciente', 'Pendiente de aceptación', datetime('now', '-365 days', '+1 hour')),
      ('Rechazada antigua', 'Rechazada', datetime('now', '-365 days', '-1 hour')),
      ('Rechazada reciente', 'Rechazada', datetime('now', '-365 days', '+1 hour')),
      ('Sin estado antigua', NULL, datetime('now', '-365 days', '-1 hour')),
      ('Sin estado reciente', NULL, datetime('now', '-365 days', '+1 hour')),
      ('Aceptada antigua', 'Aceptada', datetime('now', '-6 years', '-1 hour')),
      ('Aceptada vigente', 'Aceptada', datetime('now', '-6 years', '+1 hour'));

    CREATE TABLE clientes (nombre_empresa TEXT, creado_en TEXT);
    INSERT INTO clientes VALUES
      ('Aceptada vigente', datetime('now', '-7 years')),
      ('Aceptada antigua', datetime('now', '-7 years')),
      ('Sin historial antiguo', datetime('now', '-365 days', '-1 hour')),
      ('Sin historial reciente', datetime('now', '-365 days', '+1 hour'));
  `);

  await purgeOldData();

  const comparisons = sql.prepare('SELECT cliente_nombre FROM comparativas ORDER BY cliente_nombre').all();
  assert.deepEqual(
    comparisons.map(row => row.cliente_nombre),
    ['Aceptada vigente', 'Pendiente reciente', 'Rechazada reciente', 'Sin estado reciente'],
  );
  const clients = sql.prepare('SELECT nombre_empresa FROM clientes ORDER BY nombre_empresa').all();
  assert.deepEqual(
    clients.map(row => row.nombre_empresa),
    ['Aceptada vigente', 'Sin historial reciente'],
  );
});

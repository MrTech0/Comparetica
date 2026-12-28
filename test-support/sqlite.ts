import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import { mockGlobals, type Invocation } from './environment.ts';

type DatabaseCall = Invocation<'db_select' | 'db_execute' | 'db_execute_batch'>;

// Rust enlaza los parámetros por posición, en el orden de aparición en SQLite.
export function prepareSql(sql: DatabaseSync, { query, params }: TauriCommands['db_execute']['args']) {
  const statement = sql.prepare(query);
  const values = (params ?? []).map(value => {
    assert.ok(value === null || typeof value === 'string' || typeof value === 'number', 'Parámetro SQLite no válido');
    return value;
  });
  const names = [...new Set(query.match(/\$\d+/g))];
  if (!names.length) {
    return { all: () => statement.all(...values), run: () => statement.run(...values) };
  }
  assert.equal(names.length, values.length);
  const named = Object.fromEntries(names.map((name, i) => [name, values[i]]));
  return { all: () => statement.all(named), run: () => statement.run(named) };
}

// Solo se sustituye el transporte a Tauri. SQLite ejecuta las consultas y las restricciones reales.
export function connectSqlite(t: TestContext) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());

  async function invoke(...[command, args]: DatabaseCall) {
    if (command === 'db_select') return prepareSql(sql, args).all();
    if (command === 'db_execute') {
      const result = prepareSql(sql, args).run();
      return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
    }
    assert.equal(command, 'db_execute_batch');
    sql.exec('BEGIN');
    try {
      for (const statement of args.statements) {
        const result = prepareSql(sql, statement).run();
        if (statement.expected_rows != null && result.changes !== statement.expected_rows) {
          throw new Error('DB_UNEXPECTED_ROWS');
        }
      }
      sql.exec('COMMIT');
      return null;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  }

  mockGlobals(t, { window: { __TAURI__: { core: { invoke } } } });
  return sql;
}

// Compartir las tablas e índices del esquema nativo con las pruebas de integración y las mediciones.
export function connectWithSchema(t: TestContext) {
  const schema = readFileSync(new URL('../src-tauri/src/db/schema.rs', import.meta.url), 'utf8');
  const tables = schema.match(/CREATE TABLE IF NOT EXISTS \w+\s*\([\s\S]*?\n\s*\);/g);
  const indexes = schema.match(/CREATE INDEX IF NOT EXISTS idx_\w+ ON \w+\(cliente_id\);/g);
  assert.ok(tables && tables.length === 9);
  assert.ok(indexes && indexes.length === 2);
  const sql = connectSqlite(t);
  sql.exec('PRAGMA foreign_keys = ON;');
  sql.exec(tables.join('\n') + indexes.join('\n'));
  sql.exec(readFileSync(new URL('../src-tauri/src/db/comparison_links.sql', import.meta.url), 'utf8'));
  return sql;
}

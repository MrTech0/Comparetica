import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
// Solo se sustituye el transporte a Tauri. SQLite ejecuta las consultas y las restricciones reales.
export function connectSqlite(t) {
  const previous = globalThis.window;
  const sql = new DatabaseSync(':memory:');
  t.after(() => {
    sql.close();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const run = ({ query, params = [] }, method) => {
    const statement = sql.prepare(query);
    const names = [...new Set(query.match(/\$\d+/g))];
    if (names.length) assert.equal(names.length, params.length);
    return names.length
      ? statement[method](Object.fromEntries(names.map((n, i) => [n, params[i]])))
      : statement[method](...params);
  };
  globalThis.window = {
    __TAURI__: {
      core: {
        async invoke(command, args) {
          if (command === 'db_select') return run(args, 'all');
          if (command === 'db_execute') {
            const result = run(args, 'run');
            return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
          }
          assert.equal(command, 'db_execute_batch');
          sql.exec('BEGIN');
          try {
            for (const statement of args.statements) run(statement, 'run');
            sql.exec('COMMIT');
          } catch (error) {
            sql.exec('ROLLBACK');
            throw error;
          }
        },
      },
    },
  };
  return sql;
}

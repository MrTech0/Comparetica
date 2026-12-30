import { invoke } from '../ipc.ts';
import type { SqlStatement, TauriCommands } from '../tauri_commands.ts';
import { z } from '../validation.ts';

const execution = z.object({
  rowsAffected: z.int().check(z.nonnegative()),
  lastInsertId: z.int(),
}) satisfies z.ZodMiniType<TauriCommands['db_execute']['result']>;

// Recorrer las filas sin reconstruir el resultado ni reunir errores por cada celda.
function validRows(rows: TauriCommands['db_select']['result']) {
  if (!Array.isArray(rows)) return false;
  for (const row of rows) {
    if (row === null || typeof row !== 'object') return false;
    const prototype = Object.getPrototypeOf(row);
    if (prototype !== Object.prototype && prototype !== null) return false;
    for (const key in row) {
      const value = row[key];
      if (value !== null && typeof value !== 'string' && !Number.isFinite(value)) return false;
    }
  }
  return true;
}

type Params = TauriCommands['db_execute']['args']['params'];

// Una sola llamada nativa por operación. Nunca se mantiene una transacción abierta entre llamadas de Tauri.
let readGeneration = 0;
export function invalidateClientReads() {
  readGeneration++;
}

const db = {
  async select(query: string, params: Params = []) {
    const generation = readGeneration;
    const rows = await invoke('db_select', { query, params });
    if (generation !== readGeneration) throw new Error('La consulta ha caducado. Actualiza la vista.');
    if (!validRows(rows)) throw new Error('Respuesta de lectura de SQLite inválida.');
    return rows;
  },
  async execute(query: string, params: Params = []) {
    const result = await invoke('db_execute', { query, params });
    if (!z.validate(execution, result))
      throw new Error('No se pudo verificar el resultado de la escritura. Revisa los datos antes de repetirla.');
    return result;
  },
  async executeBatch(statements: SqlStatement[]) {
    if (statements.length) await invoke('db_execute_batch', { statements });
  },
};

export async function getDb() {
  return db;
}

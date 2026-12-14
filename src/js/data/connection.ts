import { invoke } from '../ipc.ts';
import type { SqlStatement, TauriCommands } from '../tauri_commands.ts';

type Params = TauriCommands['db_execute']['args']['params'];

// Una sola llamada nativa por operación. Nunca se mantiene una transacción abierta entre llamadas de Tauri.
const db = {
  select(query: string, params: Params = []) {
    return invoke('db_select', { query, params });
  },
  execute(query: string, params: Params = []) {
    return invoke('db_execute', { query, params });
  },
  async executeBatch(statements: SqlStatement[]) {
    if (statements.length) await invoke('db_execute_batch', { statements });
  },
};

export async function getDb() {
  return db;
}

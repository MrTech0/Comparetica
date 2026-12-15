import { invoke } from '../ipc.ts';
import type { ClienteImportRow } from '../tauri_commands.ts';

export async function importClientesBatch(rows: ClienteImportRow[], updateExisting = false) {
  const [added, updated, skipped] = await invoke('db_import_clientes_batch', { rows, updateExisting });
  return { added, updated, skipped };
}

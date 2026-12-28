import { invoke } from '../ipc.ts';
import type { ClienteImportRow, TauriCommands } from '../tauri_commands.ts';
import { z } from '../validation.ts';

const count = z.int().check(z.nonnegative());
const summary = z.tuple([count, count, count]) satisfies z.ZodMiniType<
  TauriCommands['db_import_clientes_batch']['result']
>;

export async function importClientesBatch(rows: ClienteImportRow[], updateExisting = false) {
  const expected = rows.length;
  const result = await invoke('db_import_clientes_batch', { rows, updateExisting });
  // Rust ya ha confirmado el lote. Un resumen ilegible no equivale a una escritura rechazada.
  if (!z.validate(summary, result)) return null;
  const [added, updated, skipped] = result;
  if (added + updated + skipped !== expected || (!updateExisting && updated !== 0)) return null;
  return { added, updated, skipped };
}

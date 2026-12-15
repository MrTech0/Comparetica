import { getDb } from './connection.ts';
import { invoke } from '../ipc.ts';
import type { RenovacionImportRow } from '../tauri_commands.ts';

interface RenovacionManual {
  cliente_id: number;
  tipo_energia: 'Luz' | 'Gas';
  cups: string;
  comercializadora_actual: string;
  tarifa_actual: string;
  fecha_firma: string;
  duracion_meses: number;
  fecha_vencimiento: string;
  fecha_aviso_personalizada: string | null;
  notas: string;
}

export async function getRenovaciones() {
  const db = await getDb();
  const rows = await db.select(`
    SELECT r.*, c.nombre_empresa as cliente_nombre, c.cif as cliente_cif
    FROM renovaciones r
    JOIN clientes c ON r.cliente_id = c.id
    WHERE (c.estado = 'activo' OR c.estado IS NULL)
    ORDER BY r.fecha_vencimiento ASC;
  `);
  return Array.isArray(rows) ? rows : [];
}

export async function addRenovacion(input: RenovacionManual) {
  const db = await getDb();
  return db.execute(
    `INSERT INTO renovaciones (
    cliente_id, tipo_energia, cups, comercializadora_actual, tarifa_actual, fecha_firma,
    duracion_meses, fecha_vencimiento, fecha_aviso_personalizada, notas
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      input.cliente_id,
      input.tipo_energia,
      input.cups,
      input.comercializadora_actual,
      input.tarifa_actual,
      input.fecha_firma,
      input.duracion_meses,
      input.fecha_vencimiento,
      input.fecha_aviso_personalizada,
      input.notas,
    ],
  );
}

export async function marcarRenovacionCompletada(id: number) {
  const db = await getDb();
  const result = await db.execute(
    "UPDATE renovaciones SET estado_renovacion = 'Renovado' WHERE id = ? AND COALESCE(estado_renovacion, 'Pendiente') = 'Pendiente';",
    [id],
  );
  if (result.rowsAffected === 0) throw new Error('La renovación no existe o ya no está pendiente.');
}

export async function importRenovacionesBatch(rows: RenovacionImportRow[]) {
  if (!rows || rows.length === 0) return 0;
  return invoke('db_import_renovaciones_batch', { rows });
}

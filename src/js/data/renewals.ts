import { manualContractError } from '../domain/renewals.ts';
import { ordinaryClient, activeClient, requireClientChange } from './client_access.ts';
import { getDb } from './connection.ts';
import { invoke } from '../ipc.ts';
import type { RenovacionImportRow } from '../tauri_commands.ts';

export interface RenovacionManual {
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

export interface Renovacion {
  id: number;
  cliente_id: number;
  cliente_nombre: string;
  cliente_cif: string | null;
  tipo_energia: string | null;
  cups: string | null;
  comercializadora_actual: string | null;
  tarifa_actual: string | null;
  fecha_firma: string | null;
  duracion_meses: number | null;
  fecha_vencimiento: string;
  fecha_aviso_personalizada: string | null;
  notas: string | null;
  estado_renovacion: string | null;
}

export async function getRenovaciones(): Promise<Renovacion[]> {
  const db = await getDb();
  const rows = await db.select(`
    SELECT r.*, c.nombre_empresa as cliente_nombre, c.cif as cliente_cif
    FROM renovaciones r
    JOIN clientes c ON r.cliente_id = c.id
    WHERE ${activeClient}
    ORDER BY r.fecha_vencimiento ASC;
  `);
  const optional = (value: (typeof rows)[number][string]) => (value == null ? null : String(value));
  return rows.map(row => ({
    id: Number(row.id),
    cliente_id: Number(row.cliente_id),
    cliente_nombre: String(row.cliente_nombre),
    fecha_vencimiento: String(row.fecha_vencimiento ?? ''),
    duracion_meses: row.duracion_meses == null ? null : Number(row.duracion_meses),
    cliente_cif: optional(row.cliente_cif),
    tipo_energia: optional(row.tipo_energia),
    cups: optional(row.cups),
    comercializadora_actual: optional(row.comercializadora_actual),
    tarifa_actual: optional(row.tarifa_actual),
    fecha_firma: optional(row.fecha_firma),
    fecha_aviso_personalizada: optional(row.fecha_aviso_personalizada),
    notas: optional(row.notas),
    estado_renovacion: optional(row.estado_renovacion),
  }));
}

export async function addRenovacion(input: RenovacionManual) {
  const error = manualContractError(input.fecha_firma, input.fecha_vencimiento, input.duracion_meses);
  if (error) throw new Error(error);
  const db = await getDb();
  return requireClientChange(
    await db.execute(
      `INSERT INTO renovaciones (
    cliente_id, tipo_energia, cups, comercializadora_actual, tarifa_actual, fecha_firma,
    duracion_meses, fecha_vencimiento, fecha_aviso_personalizada, notas
  ) SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10 FROM clientes WHERE id=$1 AND ${ordinaryClient('clientes')};`,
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
    ),
  );
}

export async function marcarRenovacionCompletada(id: number) {
  const db = await getDb();
  const result = await db.execute(
    `UPDATE renovaciones SET estado_renovacion = 'Renovado' WHERE id = ? AND EXISTS (SELECT 1 FROM clientes WHERE id=renovaciones.cliente_id AND ${ordinaryClient('clientes')}) AND COALESCE(estado_renovacion, 'Pendiente') = 'Pendiente';`,
    [id],
  );
  if (result.rowsAffected === 0) throw new Error('La renovación no existe o ya no está pendiente.');
}

export async function importRenovacionesBatch(rows: RenovacionImportRow[]) {
  const expected = rows.length;
  if (expected === 0) return 0;
  const inserted = await invoke('db_import_renovaciones_batch', { rows });
  return inserted === expected ? inserted : null;
}

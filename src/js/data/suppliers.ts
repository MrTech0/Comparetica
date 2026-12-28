import { getDb } from './connection.ts';

export interface Comercializadora {
  id: number;
  nombre: string;
  creado_en: string | null;
}

export async function getComercializadoras(): Promise<Comercializadora[]> {
  const db = await getDb();
  const rows = await db.select('SELECT id,nombre,creado_en FROM comercializadoras ORDER BY nombre ASC;');
  return rows.map(row => ({
    id: Number(row.id),
    nombre: String(row.nombre),
    creado_en: row.creado_en == null ? null : String(row.creado_en),
  }));
}

export async function addComercializadora(nombre: string) {
  const db = await getDb();
  if (!nombre.trim()) throw new Error('El nombre de la comercializadora es obligatorio.');
  return db.execute('INSERT INTO comercializadoras (nombre) VALUES ($1);', [nombre.trim()]);
}

export async function deleteComercializadora(id: number) {
  const db = await getDb();
  return db.execute('DELETE FROM comercializadoras WHERE id = $1;', [id]);
}

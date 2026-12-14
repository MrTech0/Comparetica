import type { EntradaSuministro, RegistroSuministro } from '../domain/supplies.ts';
import type { SqlStatement } from '../tauri_commands.ts';
import { getDb } from './connection.ts';

export async function getPuntosSuministroByCliente(clienteId: number): Promise<RegistroSuministro[]> {
  const db = await getDb();
  const rows = await db.select('SELECT * FROM puntos_suministro WHERE cliente_id = $1 ORDER BY id ASC;', [clienteId]);
  return rows.map(row => ({
    id: Number(row.id),
    cliente_id: Number(row.cliente_id),
    cups: String(row.cups),
    direccion_alias: row.direccion_alias == null ? null : String(row.direccion_alias),
    tipo_energia: row.tipo_energia == null ? null : String(row.tipo_energia),
    notas: row.notas == null ? null : String(row.notas),
    creado_en: row.creado_en == null ? null : String(row.creado_en),
  }));
}

export function supplyStatements(
  client: { id: number } | { cif: string },
  points: EntradaSuministro[],
): SqlStatement[] {
  const statements: SqlStatement[] = [];
  if ('id' in client) {
    statements.push({ query: 'DELETE FROM puntos_suministro WHERE cliente_id = ?', params: [client.id] });
  }
  for (const point of points) {
    const cups = point.cups?.trim().toUpperCase();
    if (!cups) continue;
    // En un alta el CIF único identifica la ficha recién insertada incluso después de insertar varios puntos.
    const reference = 'id' in client ? '?' : '(SELECT id FROM clientes WHERE cif = ?)';
    statements.push({
      query: `INSERT INTO puntos_suministro (cliente_id, cups, direccion_alias, tipo_energia, notas)
             VALUES (${reference}, ?, ?, ?, ?)`,
      params: [
        'id' in client ? client.id : client.cif,
        cups,
        point.direccionAlias || 'Principal',
        point.tipoEnergia || 'LUZ',
        point.notas || '',
      ],
    });
  }
  return statements;
}

export async function syncPuntosSuministroCliente(clienteId: number, puntosArray: EntradaSuministro[]) {
  const db = await getDb();
  await db.executeBatch(supplyStatements({ id: clienteId }, puntosArray));
}

import type { EntradaSuministro, RegistroSuministro } from '../domain/supplies.ts';
import type { SqlStatement } from '../tauri_commands.ts';
import { accessibleOwners, ordinaryClient } from './client_access.ts';
import { getDb } from './connection.ts';

export async function getPuntosSuministroByCliente(clienteId: number): Promise<RegistroSuministro[]> {
  const db = await getDb();
  const rows = await db.select(
    `SELECT * FROM puntos_suministro WHERE cliente_id = $1 AND EXISTS(SELECT 1 FROM clientes WHERE id=puntos_suministro.cliente_id AND ${ordinaryClient('clientes')}) ORDER BY id ASC;`,
    [clienteId],
  );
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
    statements.push({
      query: `DELETE FROM puntos_suministro WHERE cliente_id = ? AND EXISTS(SELECT 1 FROM clientes WHERE id=puntos_suministro.cliente_id AND ${ordinaryClient('clientes')})`,
      params: [client.id],
    });
  }
  for (const point of points) {
    const cups = point.cups?.trim().toUpperCase();
    if (!cups) continue;
    // En un alta el CIF único identifica la ficha recién insertada incluso después de insertar varios puntos.
    const reference = 'id' in client ? '?' : '(SELECT id FROM clientes WHERE cif = ?)';
    statements.push({
      query: `INSERT INTO puntos_suministro (cliente_id, cups, direccion_alias, tipo_energia, notas)
             SELECT owner.id, ?, ?, ?, ? FROM (${accessibleOwners}) owner WHERE owner.id = ${reference}`,
      expected_rows: 1,
      params: [
        cups,
        point.direccionAlias || 'Principal',
        point.tipoEnergia || 'LUZ',
        point.notas || '',
        'id' in client ? client.id : client.cif,
      ],
    });
  }
  return statements;
}

export async function syncPuntosSuministroCliente(clienteId: number, puntosArray: EntradaSuministro[]) {
  const db = await getDb();
  const statements = supplyStatements({ id: clienteId }, puntosArray);
  // Una lista vacía solo borra. El DELETE vuelve a comprobar el acceso dentro del lote.
  if (statements.length === 1) {
    const [client] = await db.select(`${accessibleOwners} AND id=?`, [clienteId]);
    if (!client) throw new Error('La ficha seleccionada ya no está disponible.');
  }
  await db.executeBatch(statements);
}

import type { EntradaSuministro } from '../domain/supplies.ts';
import type { SqlStatement } from '../tauri_commands.ts';
import { normalizeDocument } from '../utils/validators.ts';
import { getDb } from './connection.ts';
import { ordinaryClient, requireClientChange } from './client_access.ts';
import { supplyStatements } from './supplies.ts';

interface FichaCliente {
  id?: number;
  nombre: string;
  cif: string;
  representante: string;
  email: string | null;
  agenteId: number | null;
  puntos: EntradaSuministro[];
  estado?: 'activo' | 'inactivo';
}

async function uniqueDocument(value: string, id?: number) {
  const cif = normalizeDocument(value);
  if (!cif) throw new Error('El CIF/DNI es obligatorio.');
  const db = await getDb();
  const matches = await db.select(
    "SELECT id FROM clientes WHERE upper(replace(replace(trim(cif),' ',''),'-','')) = ?",
    [cif],
  );
  if (matches.some(row => row.id !== id)) throw new Error('Ya existe un cliente con ese CIF/DNI.');
  return cif;
}

function clientStatement(
  id: number | undefined,
  nombre: string,
  cif: string,
  representante: string,
  cups: string,
  email: string | null,
  agenteId: number | null,
): SqlStatement {
  const params = [nombre, cif, representante, cups, email, agenteId];
  return id === undefined
    ? {
        query:
          'INSERT INTO clientes (nombre_empresa, cif, representante, cups, email, agente_id) VALUES (?, ?, ?, ?, ?, ?);',
        params,
      }
    : {
        query: `UPDATE clientes SET nombre_empresa = ?, cif = ?, representante = ?, cups = ?, email = ?, agente_id = ? WHERE id = ? AND ${ordinaryClient('clientes')}`,
        expected_rows: 1,
        params: [...params, id],
      };
}

export async function addCliente(
  nombre: string,
  cif: string,
  representante: string,
  cups: string,
  email: string | null = null,
  agenteId: number | null = null,
) {
  const db = await getDb();
  const { query, params } = clientStatement(
    undefined,
    nombre,
    await uniqueDocument(cif),
    representante,
    cups,
    email,
    agenteId,
  );
  return db.execute(query, params);
}

export async function updateCliente(
  id: number,
  nombre: string,
  cif: string,
  representante: string,
  cups: string,
  email: string | null = null,
  agenteId: number | null = null,
) {
  const db = await getDb();
  const { query, params } = clientStatement(
    id,
    nombre,
    await uniqueDocument(cif, id),
    representante,
    cups,
    email,
    agenteId,
  );
  return requireClientChange(await db.execute(query, params));
}

export async function saveClienteConPuntos({
  id,
  nombre,
  cif,
  representante,
  email,
  agenteId,
  puntos,
  estado,
}: FichaCliente) {
  const db = await getDb();
  cif = await uniqueDocument(cif, id);
  const cups = puntos[0]?.cups?.trim().toUpperCase() ?? '';
  const statements = [
    clientStatement(id, nombre, cif, representante, cups, email, agenteId),
    ...supplyStatements(id === undefined ? { cif } : { id }, puntos),
  ];
  if (id !== undefined && estado !== undefined) {
    if (estado !== 'activo' && estado !== 'inactivo') throw new Error('Estado de cliente inválido.');
    statements.push({
      query: `UPDATE clientes SET estado = ? WHERE id = ? AND ${ordinaryClient('clientes')}`,
      expected_rows: 1,
      params: [estado, id],
    });
  }
  await db.executeBatch(statements);
}

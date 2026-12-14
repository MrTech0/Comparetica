import type { EntradaSuministro } from '../domain/supplies.ts';
import type { SqlStatement } from '../tauri_commands.ts';
import { getDb } from './connection.ts';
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
        query:
          'UPDATE clientes SET nombre_empresa = ?, cif = ?, representante = ?, cups = ?, email = ?, agente_id = ? WHERE id = ?;',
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
  const { query, params } = clientStatement(undefined, nombre, cif, representante, cups, email, agenteId);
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
  const { query, params } = clientStatement(id, nombre, cif, representante, cups, email, agenteId);
  return db.execute(query, params);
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
  const cups = puntos[0]?.cups?.trim().toUpperCase() ?? '';
  const statements = [
    clientStatement(id, nombre, cif, representante, cups, email, agenteId),
    ...supplyStatements(id === undefined ? { cif } : { id }, puntos),
  ];
  if (id !== undefined && estado !== undefined) {
    if (estado !== 'activo' && estado !== 'inactivo') throw new Error('Estado de cliente inválido.');
    statements.push({
      query: 'UPDATE clientes SET estado = ?, bloqueado_en = NULL, bloqueado_hasta = NULL WHERE id = ?;',
      params: [estado, id],
    });
  }
  await db.executeBatch(statements);
}

import { ordinaryClient } from './client_access.ts';
import { getDb } from './connection.ts';

export interface Agente {
  id: number;
  nombre: string;
  telefono: string | null;
  email: string | null;
  activo: 0 | 1;
  num_clientes: number;
}

export async function getAgentes(onlyActive = false): Promise<Agente[]> {
  const db = await getDb();
  const rows =
    await db.select(`SELECT a.*,(SELECT COUNT(*) FROM clientes c WHERE c.agente_id=a.id AND ${ordinaryClient('c')}) AS num_clientes
   FROM agentes a ${onlyActive ? 'WHERE a.activo = 1' : ''} ORDER BY a.nombre,a.id`);
  return rows.map(a => ({
    id: Number(a.id),
    nombre: String(a.nombre),
    telefono: a.telefono == null ? null : String(a.telefono),
    email: a.email == null ? null : String(a.email),
    activo: a.activo === 1 ? 1 : 0,
    num_clientes: Number(a.num_clientes),
  }));
}

type Contact = string | null;
async function validateAgent(name: string, phone: Contact, email: Contact, id?: number) {
  const db = await getDb();
  const clean = name.trim();
  if (!clean) throw new Error('El nombre del agente es obligatorio.');
  const key = (value: unknown) =>
    String(value ?? '')
      .trim()
      .toLowerCase();
  const others = await db.select('SELECT id,nombre,telefono,email FROM agentes');
  if (
    others.some(
      a => a.id !== id && key(a.nombre) === key(clean) && key(a.telefono) === key(phone) && key(a.email) === key(email),
    )
  ) {
    throw new Error('Ya existe un agente con estos datos.');
  }
  return [clean, phone?.trim() || null, email?.trim() || null];
}
const insert = 'INSERT INTO agentes (nombre,telefono,email,activo) VALUES (?,?,?,1)';
export async function addAgente(nombre: string, telefono: Contact = null, email: Contact = null) {
  const db = await getDb();
  return db.execute(insert, await validateAgent(nombre, telefono, email));
}

export async function crearAgentePrincipal(nombre: string, telefono: Contact = null, email: Contact = null) {
  const db = await getDb();
  // El identificador proviene de la inserción en esta misma conexión y transacción.
  return db.executeBatch([
    { query: insert, params: await validateAgent(nombre, telefono, email) },
    {
      query: `UPDATE clientes SET agente_id=last_insert_rowid() WHERE agente_id IS NULL AND ${ordinaryClient('clientes')}`,
      params: [],
    },
  ]);
}

function checked<T extends { rowsAffected: number }>(result: T) {
  if (!result.rowsAffected) throw new Error('Ya no existe el agente seleccionado.');
  return result;
}

export async function updateAgente(id: number, nombre: string, telefono: Contact = null, email: Contact = null) {
  const db = await getDb();
  const values = await validateAgent(nombre, telefono, email, id);
  return checked(await db.execute('UPDATE agentes SET nombre=?, telefono=?, email=? WHERE id=?', [...values, id]));
}

export async function toggleAgenteEstado(id: number, activo: boolean) {
  const db = await getDb();
  return checked(await db.execute('UPDATE agentes SET activo=? WHERE id=?', [activo ? 1 : 0, id]));
}

async function assignment(from: number | null, to: number) {
  const db = await getDb();
  const active = await db.select('SELECT id FROM agentes WHERE id=? AND activo=1', [to]);
  if (from === to || !active.length) throw new Error('Selecciona otro agente de destino activo.');
  return from == null
    ? {
        query: `UPDATE clientes SET agente_id=? WHERE agente_id IS NULL AND ${ordinaryClient('clientes')}`,
        params: [to],
      }
    : {
        query: `UPDATE clientes SET agente_id=? WHERE agente_id=? AND ${ordinaryClient('clientes')}`,
        params: [to, from],
      };
}

export async function reassignAgenteClientes(from: number | null, to: number) {
  const db = await getDb();
  const { query, params } = await assignment(from, to);
  return db.execute(query, params);
}

export async function transferirYEliminarAgente(from: number, to: number) {
  const db = await getDb();
  const move = await assignment(from, to);
  try {
    await db.executeBatch([
      move,
      {
        query: 'DELETE FROM agentes WHERE id=? AND NOT EXISTS (SELECT 1 FROM clientes WHERE agente_id=?)',
        params: [from, from],
        expected_rows: 1,
      },
    ]);
  } catch (error) {
    if ((error instanceof Error ? error.message : error) === 'DB_UNEXPECTED_ROWS')
      throw new Error(
        'No se puede eliminar el agente. Se ha cancelado la transferencia. Puede desactivarlo para conservar las asignaciones.',
      );
    throw error;
  }
}

export async function deleteAgente(id: number) {
  const db = await getDb();
  const result = await db.execute(
    'DELETE FROM agentes WHERE id=? AND NOT EXISTS (SELECT 1 FROM clientes WHERE agente_id=?)',
    [id, id],
  );
  if (!result.rowsAffected) {
    const [row] = await db.select(
      `SELECT COUNT(*) AS total FROM clientes WHERE agente_id=? AND ${ordinaryClient('clientes')}`,
      [id],
    );
    if (row?.total) throw new Error('TIENE_CLIENTES_ASIGNADOS:' + row.total);
    throw new Error('No se puede eliminar el agente seleccionado. Compruebe si puede desactivarlo.');
  }
  return checked(result);
}

export async function checkAgenteSetupStatus() {
  const db = await getDb();
  const agents = (await db.select('SELECT id,nombre FROM agentes WHERE activo=1 ORDER BY id')).map(a => ({
    id: Number(a.id),
    nombre: String(a.nombre),
  }));
  const [unassigned] = await db.select(
    `SELECT COUNT(*) AS total FROM clientes WHERE agente_id IS NULL AND ${ordinaryClient('clientes')}`,
  );
  return { hasAgents: agents.length > 0, agents, unassignedCount: Number(unassigned.total) };
}

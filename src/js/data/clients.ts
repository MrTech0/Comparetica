import { getDb } from './connection.ts';
import { getClientInactivityParams } from './settings.js';
import type { Cliente, ClienteResumen, EstadoCliente, PaginaClientes } from '../domain/clients.ts';
import type { TauriCommands } from '../tauri_commands.ts';

type Row = TauriCommands['db_select']['result'][number];
const optional = (value: Row[string]) => (value == null ? null : String(value));
function summary(row: Row): ClienteResumen {
  const status = row.estado;
  if (status != null && status !== 'activo' && status !== 'inactivo' && status !== 'bloqueado')
    throw new Error('Estado de cliente desconocido.');
  return {
    id: Number(row.id),
    nombre_empresa: String(row.nombre_empresa),
    cif: String(row.cif),
    cups: optional(row.cups),
    estado: status ?? null,
  };
}
function client(row: Row): Cliente {
  return {
    ...summary(row),
    representante: optional(row.representante),
    email: optional(row.email),
    agente_id: row.agente_id == null ? null : Number(row.agente_id),
    bloqueado_en: optional(row.bloqueado_en),
    bloqueado_hasta: optional(row.bloqueado_hasta),
    creado_en: optional(row.creado_en),
    tiene_aceptada: row.tiene_aceptada === 1 ? 1 : 0,
  };
}

// Antes de guardar clientId solo se disponía del nombre. Ante la duda se
// mantiene la protección de las aceptadas, sin borrar historial ambiguo.
const owner = `CASE WHEN json_valid(datos_cliente_json) THEN json_extract(datos_cliente_json,'$.clientId') END`;
const identifiedOrNamed = `(CASE WHEN ${owner} IS NULL THEN cliente_nombre=? ELSE ${owner}=? END)`;
const uniqueName = '(SELECT COUNT(*) FROM clientes other WHERE other.nombre_empresa=comp.cliente_nombre)=1';
const belongs = `(CASE WHEN ${owner} IS NULL THEN comp.cliente_nombre=c.nombre_empresa AND ${uniqueName} ELSE ${owner}=c.id END)`;
const accepted = `EXISTS (SELECT 1 FROM comparativas comp WHERE ${belongs} AND comp.estado='Aceptada') AS tiene_aceptada`;
const active = "(c.estado = 'activo' OR c.estado IS NULL)";
const byTerm = `(c.nombre_empresa LIKE ? OR c.cif LIKE ? OR c.cups LIKE ? OR EXISTS (
 SELECT 1 FROM puntos_suministro p WHERE p.cliente_id=c.id AND p.cups LIKE ?))`;

export async function getClientes({ soloActivos = false } = {}): Promise<Cliente[]> {
  const db = await getDb();
  const rows = await db.select(
    `SELECT c.*, ${accepted} FROM clientes c ${soloActivos ? 'WHERE ' + active : ''} ORDER BY c.nombre_empresa,c.id`,
  );
  return rows.map(client);
}

export async function getClientesPaginated(
  page = 1,
  pageSize = 25,
  search = '',
  agentId: number | string | null = null,
  statusFilter: EstadoCliente | null = null,
): Promise<PaginaClientes> {
  const db = await getDb();
  const size = Math.max(1, Math.trunc(pageSize) || 25);
  const clauses: string[] = [];
  const params: (number | string)[] = [];
  if (search.trim()) {
    clauses.push(byTerm);
    params.push(...Array<string>(4).fill('%' + search.trim() + '%'));
  }
  if (agentId != null && agentId !== '' && Number.isInteger(Number(agentId))) {
    clauses.push('c.agente_id=?');
    params.push(Number(agentId));
  }
  if (statusFilter === 'activo') clauses.push(active);
  else if (statusFilter) {
    clauses.push('c.estado=?');
    params.push(statusFilter);
  }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const [count] = await db.select(`SELECT COUNT(*) AS total FROM clientes c ${where}`, params);
  const totalCount = Number(count.total);
  const totalPages = Math.max(1, Math.ceil(totalCount / size));
  const current = Math.min(totalPages, Math.max(1, Math.trunc(page) || 1));
  const rows = await db.select(
    `SELECT c.*, a.nombre AS agente_nombre, ${accepted}
 FROM clientes c LEFT JOIN agentes a ON c.agente_id=a.id ${where} ORDER BY c.nombre_empresa,c.id LIMIT ? OFFSET ?`,
    [...params, size, (current - 1) * size],
  );
  return {
    clients: rows.map(r => ({ ...client(r), agente_nombre: optional(r.agente_nombre) })),
    totalCount,
    page: current,
    pageSize: size,
    totalPages,
  };
}

export async function getClientesForSelect(limit = 100, soloActivos = true) {
  return searchClientes('', limit, soloActivos);
}
export async function searchClientes(term: string, limit = 50, soloActivos = true): Promise<ClienteResumen[]> {
  const db = await getDb();
  const search = term.trim();
  const params = search ? Array<string>(4).fill('%' + search + '%') : [];
  const rows = await db.select(
    `SELECT id,nombre_empresa,cif,cups,estado FROM clientes c
 WHERE ${search ? byTerm : '1'} ${soloActivos ? 'AND ' + active : ''} ORDER BY nombre_empresa,id LIMIT ?`,
    [...params, limit],
  );
  return rows.map(summary);
}

/**
 * Actualiza el estado de un cliente (activo, inactivo, bloqueado) y gestiona las fechas LOPD.
 * @param {number} id - ID del cliente.
 * @param {EstadoCliente} nuevoEstado - Nuevo estado.
 * @param {Object} [opts]
 * @param {string} [opts.bloqueado_en] - Timestamp de bloqueo ISO.
 * @param {string} [opts.bloqueado_hasta] - Fecha fin de retención YYYY-MM-DD.
 */
export async function updateClienteEstado(
  id: number,
  nuevoEstado: EstadoCliente,
  {
    bloqueado_en = null,
    bloqueado_hasta = null,
  }: { bloqueado_en?: string | null; bloqueado_hasta?: string | null } = {},
) {
  const validEstados = ['activo', 'inactivo', 'bloqueado'];
  if (!validEstados.includes(nuevoEstado)) {
    throw new Error(`Estado inválido: ${nuevoEstado}. Debe ser uno de: ${validEstados.join(', ')}`);
  }

  const db = await getDb();
  if (nuevoEstado === 'bloqueado') {
    const bEn = bloqueado_en || new Date().toISOString();
    let bHasta = bloqueado_hasta;
    if (!bHasta) {
      const d = new Date(bEn);
      d.setFullYear(d.getFullYear() + 6);
      bHasta = d.toISOString().split('T')[0];
    }
    return await db.execute('UPDATE clientes SET estado = ?, bloqueado_en = ?, bloqueado_hasta = ? WHERE id = ?;', [
      nuevoEstado,
      bEn,
      bHasta,
      id,
    ]);
  } else {
    return await db.execute(
      'UPDATE clientes SET estado = ?, bloqueado_en = NULL, bloqueado_hasta = NULL WHERE id = ?;',
      [nuevoEstado, id],
    );
  }
}

// Una sola lectura de actividad para toda la cartera. Las fechas conservan los
// plazos de cortesía y los límites inclusivos de la revisión por ficha.
export async function syncClientesEstadoAutomatico() {
  const db = await getDb();
  try {
    const { mesesNuevo, diasVencimiento } = await getClientInactivityParams();
    const rows = await db.select(
      `
      WITH contratos AS (
        SELECT cliente_id, MAX(fecha_vencimiento) FILTER (WHERE julianday(fecha_vencimiento) IS NOT NULL) AS ultimo
        FROM renovaciones GROUP BY cliente_id
      ), historial AS (
        SELECT ${owner} AS titular,
               CASE WHEN ${owner} IS NULL THEN cliente_nombre END AS nombre_antiguo,
               MAX(fecha >= datetime('now', ?)) AS reciente,
               MAX(fecha) FILTER (WHERE estado = 'Aceptada') AS aceptada
        FROM comparativas GROUP BY titular, nombre_antiguo
      )
      SELECT c.id, c.creado_en, contratos.cliente_id AS tiene_contrato, contratos.ultimo,
             propio.reciente, antiguo.reciente AS reciente_anterior,
             propio.aceptada, antiguo.aceptada AS aceptada_anterior
      FROM clientes c
      LEFT JOIN contratos ON contratos.cliente_id = c.id
      LEFT JOIN historial propio ON propio.titular = c.id
      LEFT JOIN historial antiguo ON antiguo.nombre_antiguo = c.nombre_empresa
      WHERE ${active}`,
      ['-' + diasVencimiento + ' days'],
    );
    const now = Date.now();
    const age = (date: Row[string]) => Math.floor((now - Date.parse(String(date))) / 86_400_000);
    const inactiveIds = rows
      .filter(row => {
        if (row.tiene_contrato != null) {
          if (row.reciente || row.reciente_anterior) return false;
          return !(age(row.ultimo) <= diasVencimiento);
        }
        const acceptedDates = [row.aceptada, row.aceptada_anterior].filter(Boolean);
        if (acceptedDates.length) return acceptedDates.every(date => age(date) > 365 + diasVencimiento);
        return age(row.creado_en) > mesesNuevo * 30;
      })
      .map(r => r.id);

    if (!inactiveIds.length) return { transitionedCount: 0 };
    // Una sola escritura para toda la revisión, sin modificar fichas bloqueadas entretanto.
    const result = await db.execute(
      `UPDATE clientes SET estado = 'inactivo'
       WHERE id IN (SELECT value FROM json_each(?)) AND (estado = 'activo' OR estado IS NULL);`,
      [JSON.stringify(inactiveIds)],
    );
    return { transitionedCount: result.rowsAffected };
  } catch (err) {
    console.error('Error en syncClientesEstadoAutomatico:', err);
    return { transitionedCount: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function deleteCliente(id: number) {
  const db = await getDb();
  const [record] = await db.select('SELECT nombre_empresa FROM clientes WHERE id=?', [id]);
  if (!record) throw new Error('Cliente no encontrado.');
  const [recent] = await db.select(
    `SELECT COUNT(*) AS count FROM comparativas WHERE ${identifiedOrNamed}
  AND estado='Aceptada' AND fecha>=datetime('now','-6 years')`,
    [record.nombre_empresa, id],
  );
  if (Number(recent.count) > 0) throw new Error('OBLIGACION_LEGAL_RETENCION');
  await db.executeBatch([
    {
      query: `DELETE FROM comparativas AS comp WHERE (estado!='Aceptada' OR estado IS NULL)
    AND EXISTS(SELECT 1 FROM clientes c WHERE c.id=? AND ${belongs})`,
      params: [id],
    },
    { query: 'DELETE FROM clientes WHERE id=?', params: [id] },
  ]);
}

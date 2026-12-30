import { activeClient as active, ordinaryClient, requireClientChange } from './client_access.ts';
import { comparisonOwner } from './comparison_owner.ts';
import { hasSafeguard } from './comparison_retention.ts';
import { comparisonEpoch } from './comparison_dates.ts';
import { unknownComparisonStatus } from './comparison_states.ts';
import { getDb, invalidateClientReads } from './connection.ts';
import { APP_EVENTS, emitAppEvent } from '../events.ts';
import { inactivityUnchanged, readInactivitySettings } from './settings.ts';
import { contractPastMargin } from './contract_dates.ts';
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

// Calcular una vez los titulares confirmados. Un identificador dudoso no atribuye ventas a otra ficha.
const accepted = `(c.id IN (SELECT ${comparisonOwner} FROM comparativas WHERE estado='Aceptada' AND NOT ${hasSafeguard})) IS TRUE AS tiene_aceptada`;
const accessible = ordinaryClient('c');
const byTerm = `(c.nombre_empresa LIKE ? OR c.cif LIKE ? OR c.cups LIKE ? OR EXISTS (
 SELECT 1 FROM puntos_suministro p WHERE p.cliente_id=c.id AND p.cups LIKE ?))`;

export async function getClientes({ soloActivos = false } = {}): Promise<Cliente[]> {
  const db = await getDb();
  const rows = await db.select(
    `SELECT c.*, ${accepted} FROM clientes c WHERE ${soloActivos ? active : accessible} ORDER BY c.nombre_empresa,c.id`,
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
  const clauses: string[] = [accessible];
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

const summaryQuery = 'SELECT c.id,c.nombre_empresa,c.cif,c.cups,c.estado FROM clientes c';

export async function getClienteResumenPorId(id: number, { soloActivos = true } = {}): Promise<ClienteResumen | null> {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const db = await getDb();
  const [row] = await db.select(`${summaryQuery} WHERE c.id=? AND ${soloActivos ? active : accessible}`, [id]);
  return row ? summary(row) : null;
}

export async function getClientesForSelect(limit: number | 'all' = 100, soloActivos = true) {
  // El comparador filtra en español tras la consulta. LIMIT -1 conserva todas las coincidencias.
  return searchClientes('', limit === 'all' ? -1 : limit, soloActivos);
}

export async function searchClientes(term: string, limit = 50, soloActivos = true): Promise<ClienteResumen[]> {
  const db = await getDb();
  const search = term.trim();
  const params = search ? Array<string>(4).fill('%' + search + '%') : [];
  const rows = await db.select(
    `${summaryQuery}
 WHERE ${search ? byTerm : '1'} AND ${soloActivos ? active : accessible} ORDER BY nombre_empresa,id LIMIT ?`,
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
    const result = requireClientChange(
      await db.execute(
        `UPDATE clientes SET estado = ?, bloqueado_en = ?, bloqueado_hasta = ? WHERE id = ? AND ${ordinaryClient('clientes')}`,
        [nuevoEstado, bEn, bHasta, id],
      ),
    );
    invalidateClientReads();
    emitAppEvent(APP_EVENTS.CLIENT_BLOCKED);
    return result;
  } else {
    return requireClientChange(
      await db.execute(`UPDATE clientes SET estado = ? WHERE id = ? AND ${ordinaryClient('clientes')}`, [
        nuevoEstado,
        id,
      ]),
    );
  }
}

// Las fechas de alta y de comparativas son instantes UTC. La división entera
// conserva el último día completo de cada plazo. Los vencimientos son fechas locales.
const inactiveClients = `
  WITH contratos AS (
    SELECT r.cliente_id, MIN(${contractPastMargin}) AS todos_vencidos
    FROM renovaciones r GROUP BY r.cliente_id
  ), fechas AS MATERIALIZED (
    SELECT ${comparisonOwner} AS cliente_id, estado, CAST(${comparisonEpoch} AS INTEGER) AS instante
    FROM comparativas
  ), historial AS (
    SELECT cliente_id,
           MAX(comp.instante) AS ultima,
           MAX(comp.instante IS NULL OR ${unknownComparisonStatus}) AS historial_dudoso,
           MAX(comp.instante) FILTER (WHERE comp.estado = 'Aceptada') AS ultima_aceptada
    FROM fechas comp
    WHERE cliente_id IS NOT NULL
    GROUP BY cliente_id
  )
  SELECT c.id FROM clientes c
  LEFT JOIN contratos ON contratos.cliente_id = c.id
  LEFT JOIN historial h ON h.cliente_id = c.id
  WHERE ${active} AND c.id NOT IN (SELECT cliente_id FROM resguardos_comparativas) AND CASE
    WHEN h.historial_dudoso THEN 0
    WHEN contratos.cliente_id IS NOT NULL THEN
      contratos.todos_vencidos AND (h.ultima IS NULL OR h.ultima < unixepoch('now', ?))
    WHEN h.ultima_aceptada IS NOT NULL THEN (unixepoch('now') - h.ultima_aceptada) / 86400 > 365 + ?
    ELSE (unixepoch('now') - MAX(unixepoch(c.creado_en), COALESCE(h.ultima, 0))) / 86400 > ? * 30
  END`;

export async function syncClientesEstadoAutomatico() {
  const db = await getDb();
  try {
    const { raw, params } = await readInactivitySettings();
    if (!params) throw new Error('No se pudieron leer los plazos de inactividad.');
    const { mesesNuevo, diasVencimiento } = params;
    const margin = '-' + diasVencimiento + ' days';
    const values = [margin, margin, diasVencimiento, mesesNuevo];

    // Evitar persistir la base cifrada si no hay cambios. Al escribir, volver a
    // comprobar actividad, estado y plazos dentro de la misma sentencia.
    const [candidate] = await db.select(inactiveClients + ' LIMIT 1', values);
    if (!candidate) return { transitionedCount: 0 };
    const result = await db.execute(
      `UPDATE clientes SET estado = 'inactivo'
       WHERE id IN (${inactiveClients})
         AND ${inactivityUnchanged}`,
      [...values, raw],
    );
    return { transitionedCount: result.rowsAffected };
  } catch (err) {
    console.error('Error en syncClientesEstadoAutomatico:', err);
    return { transitionedCount: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

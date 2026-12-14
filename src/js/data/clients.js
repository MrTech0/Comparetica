import { getDb } from './connection.ts';
import { getClientInactivityParams } from './settings.js';
/** @import { Cliente, ClienteResumen, EstadoCliente, PaginaClientes } from '../domain/clients.ts' */

/**
 * Obtiene la lista completa de clientes.
 * @param {Object} [options]
 * @param {boolean} [options.soloActivos=false] Si es true, retorna solo clientes activos.
 * @returns {Promise<Cliente[]>} Lista de clientes.
 */
export async function getClientes(options = {}) {
  const db = await getDb();
  const { soloActivos = false } = options;
  const whereSql = soloActivos ? "WHERE (c.estado = 'activo' OR c.estado IS NULL)" : '';
  try {
    const clients = await db.select(`
      SELECT c.*,
             EXISTS (
               SELECT 1 FROM comparativas comp
               WHERE comp.cliente_nombre = c.nombre_empresa AND comp.estado = 'Aceptada'
             ) AS tiene_aceptada
      FROM clientes c
      ${whereSql}
      ORDER BY c.nombre_empresa ASC;
    `);
    return Array.isArray(clients) ? clients : [];
  } catch (err) {
    console.error('Error al obtener lista de clientes:', err);
    return [];
  }
}

/**
 * Obtiene una página de clientes ordenados alfabéticamente con recuento total de registros y soporte de filtro.
 * @param {number} page Número de página (1-based).
 * @param {number} pageSize Tamaño de página (por defecto 25).
 * @param {string} search Término opcional de búsqueda (nombre, CIF o CUPS).
 * @param {number|null} agentId Filtro por agente.
 * @param {EstadoCliente|null} statusFilter Filtro por estado o null para todos.
 * @returns {Promise<PaginaClientes>}
 */
export async function getClientesPaginated(page = 1, pageSize = 25, search = '', agentId = null, statusFilter = null) {
  const db = await getDb();
  const validPage = Math.max(1, parseInt(page, 10) || 1);
  const validPageSize = Math.max(1, parseInt(pageSize, 10) || 25);
  const offset = (validPage - 1) * validPageSize;
  const cleanSearch = (search || '').trim();

  try {
    let whereClauses = [];
    let params = [];

    if (cleanSearch.length > 0) {
      whereClauses.push(`(c.nombre_empresa LIKE ? OR c.cif LIKE ? OR c.cups LIKE ?)`);
      const pattern = `%${cleanSearch}%`;
      params.push(pattern, pattern, pattern);
    }

    if (agentId !== null && agentId !== '' && !isNaN(parseInt(agentId, 10))) {
      whereClauses.push(`c.agente_id = ?`);
      params.push(parseInt(agentId, 10));
    }

    if (statusFilter && ['activo', 'inactivo', 'bloqueado'].includes(statusFilter)) {
      if (statusFilter === 'activo') {
        whereClauses.push(`(c.estado = 'activo' OR c.estado IS NULL)`);
      } else {
        whereClauses.push(`c.estado = ?`);
        params.push(statusFilter);
      }
    }

    const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // 1. Obtener recuento total
    const countSql = `SELECT COUNT(*) AS total FROM clientes c ${whereClause};`;
    const countRes = await db.select(countSql, params);
    let totalCount = 0;
    if (Array.isArray(countRes) && countRes.length > 0) {
      totalCount = parseInt(countRes[0].total || countRes[0]['COUNT(*)'] || 0, 10) || 0;
    }

    const totalPages = Math.max(1, Math.ceil(totalCount / validPageSize));

    // 2. Obtener registros paginados incluyendo el nombre del agente comercial
    const selectSql = `
      SELECT c.*, a.nombre AS agente_nombre,
             EXISTS (
               SELECT 1 FROM comparativas comp
               WHERE comp.cliente_nombre = c.nombre_empresa AND comp.estado = 'Aceptada'
             ) AS tiene_aceptada
      FROM clientes c
      LEFT JOIN agentes a ON c.agente_id = a.id
      ${whereClause}
      ORDER BY c.nombre_empresa ASC
      LIMIT ? OFFSET ?;
    `;
    const queryParams = [...params, validPageSize, offset];
    const clients = await db.select(selectSql, queryParams);

    return {
      clients: Array.isArray(clients) ? clients : [],
      totalCount,
      page: validPage,
      pageSize: validPageSize,
      totalPages,
    };
  } catch (err) {
    console.error('Error al obtener clientes paginados:', err);
    return {
      clients: [],
      totalCount: 0,
      page: validPage,
      pageSize: validPageSize,
      totalPages: 1,
    };
  }
}

/**
 * Obtiene los primeros N clientes para selectores desplegables sin sobrecargar la memoria del DOM.
 * @param {number} limit Número máximo de clientes a recuperar.
 * @param {boolean} [soloActivos=true] Si es true, solo retorna clientes con estado 'activo'.
 * @returns {Promise<ClienteResumen[]>}
 */
export async function getClientesForSelect(limit = 100, soloActivos = true) {
  const db = await getDb();
  try {
    const whereSql = soloActivos ? "WHERE (estado = 'activo' OR estado IS NULL)" : '';
    const clients = await db.select(
      `
      SELECT id, nombre_empresa, cif, cups, estado
      FROM clientes
      ${whereSql}
      ORDER BY nombre_empresa ASC
      LIMIT ?;
    `,
      [limit],
    );
    return Array.isArray(clients) ? clients : [];
  } catch (err) {
    console.error('Error al obtener clientes para selector:', err);
    return [];
  }
}

/**
 * Busca clientes por nombre, CIF o CUPS con un límite estricto para evitar bloqueos del DOM.
 * @param {string} term Término de búsqueda.
 * @param {number} limit Límite máximo de resultados.
 * @param {boolean} [soloActivos=true] Si es true, solo retorna clientes con estado 'activo'.
 * @returns {Promise<ClienteResumen[]>}
 */
export async function searchClientes(term, limit = 50, soloActivos = true) {
  const db = await getDb();
  if (!term || term.trim().length === 0) {
    return await getClientesForSelect(limit, soloActivos);
  }
  try {
    const pattern = `%${term.trim()}%`;
    const statusClause = soloActivos ? "AND (estado = 'activo' OR estado IS NULL)" : '';
    const clients = await db.select(
      `
      SELECT id, nombre_empresa, cif, cups, estado
      FROM clientes
      WHERE (nombre_empresa LIKE ? OR cif LIKE ? OR cups LIKE ?)
      ${statusClause}
      ORDER BY nombre_empresa ASC
      LIMIT ?;
    `,
      [pattern, pattern, pattern, limit],
    );
    return Array.isArray(clients) ? clients : [];
  } catch (err) {
    console.error('Error al buscar clientes:', err);
    return [];
  }
}

/**
 * Actualiza el estado de un cliente (activo, inactivo, bloqueado) y gestiona las fechas LOPD.
 * @param {number} id - ID del cliente.
 * @param {EstadoCliente} nuevoEstado - Nuevo estado.
 * @param {Object} [opts]
 * @param {string} [opts.bloqueado_en] - Timestamp de bloqueo ISO.
 * @param {string} [opts.bloqueado_hasta] - Fecha fin de retención YYYY-MM-DD.
 */
export async function updateClienteEstado(id, nuevoEstado, { bloqueado_en = null, bloqueado_hasta = null } = {}) {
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

/**
 * Evalúa y sincroniza automáticamente clientes de estado 'activo' a 'inactivo'
 * según vencimiento de contratos y período de cortesía para nuevos clientes.
 * @returns {Promise<{transitionedCount: number}>}
 */
export async function syncClientesEstadoAutomatico() {
  const db = await getDb();
  try {
    const { mesesNuevo, diasVencimiento } = await getClientInactivityParams();

    const activeClients = await db.select(`
      SELECT c.id, c.nombre_empresa, c.creado_en, c.estado,
             EXISTS (
               SELECT 1 FROM comparativas comp
               WHERE comp.cliente_nombre = c.nombre_empresa AND comp.estado = 'Aceptada'
             ) AS tiene_aceptada
      FROM clientes c
      WHERE c.estado = 'activo' OR c.estado IS NULL;
    `);

    if (!Array.isArray(activeClients) || activeClients.length === 0) {
      return { transitionedCount: 0 };
    }

    const now = new Date();
    const inactiveIds = [];

    for (const client of activeClients) {
      // Blindaje legal: clientes bloqueados nunca se alteran
      if (client.estado === 'bloqueado') continue;

      const renewals = await db.select(
        'SELECT id, fecha_vencimiento, estado_renovacion FROM renovaciones WHERE cliente_id = ? ORDER BY fecha_vencimiento DESC;',
        [client.id],
      );

      let shouldBeInactive = false;

      if (Array.isArray(renewals) && renewals.length > 0) {
        // Al menos un contrato vigente o dentro del margen
        const hasAnyActiveContract = renewals.some(r => {
          if (!r.fecha_vencimiento) return false;
          const vtoDate = new Date(r.fecha_vencimiento);
          const diffDays = Math.floor((now - vtoDate) / (1000 * 60 * 60 * 24));
          return diffDays <= diasVencimiento;
        });

        if (!hasAnyActiveContract) {
          const recentComps = await db.select(
            `
            SELECT COUNT(*) as count FROM comparativas
            WHERE cliente_nombre = ? AND fecha >= datetime('now', ?);
          `,
            [client.nombre_empresa, `-${diasVencimiento} days`],
          );
          const recentCount = (recentComps && (recentComps[0]?.count || recentComps[0]?.['COUNT(*)'])) || 0;
          if (recentCount === 0) {
            shouldBeInactive = true;
          }
        }
      } else {
        // Sin renovaciones registradas
        if (client.tiene_aceptada) {
          const lastAccepted = await db.select(
            `
            SELECT MAX(fecha) as ultima_fecha FROM comparativas
            WHERE cliente_nombre = ? AND estado = 'Aceptada';
          `,
            [client.nombre_empresa],
          );
          const lastDateStr = lastAccepted && lastAccepted[0]?.ultima_fecha;
          if (lastDateStr) {
            const lastDate = new Date(lastDateStr);
            const maxDays = 365 + diasVencimiento;
            const diffDays = Math.floor((now - lastDate) / (1000 * 60 * 60 * 24));
            if (diffDays > maxDays) {
              shouldBeInactive = true;
            }
          }
        } else {
          // Cliente potencial sin contratos
          if (client.creado_en) {
            const created = new Date(client.creado_en);
            const diffDays = Math.floor((now - created) / (1000 * 60 * 60 * 24));
            const maxCourtesyDays = mesesNuevo * 30;
            if (diffDays > maxCourtesyDays) {
              shouldBeInactive = true;
            }
          }
        }
      }

      if (shouldBeInactive) inactiveIds.push(client.id);
    }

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
    return { transitionedCount: 0, error: err.message ?? String(err) };
  }
}

export async function deleteCliente(id) {
  const db = await getDb();
  // 1. Obtener el nombre del cliente
  const clientRows = await db.select('SELECT nombre_empresa FROM clientes WHERE id = $1;', [id]);
  if (clientRows.length === 0) {
    throw new Error('Cliente no encontrado.');
  }
  const nombre = clientRows[0].nombre_empresa;

  // 2. Comprobar si tiene comparativas aceptadas (menos de 6 años)
  const comps = await db.select(
    `
    SELECT COUNT(*) as count FROM comparativas
    WHERE cliente_nombre = $1 AND estado = 'Aceptada'
      AND fecha >= datetime('now', '-6 years');
  `,
    [nombre],
  );

  const count = comps.length > 0 ? comps[0].count || 0 : 0;
  if (count > 0) {
    throw new Error('OBLIGACION_LEGAL_RETENCION');
  }

  // Solo retirar el historial si el borrado de la ficha también se puede confirmar.
  await db.executeBatch([
    {
      query: "DELETE FROM comparativas WHERE cliente_nombre = ? AND (estado != 'Aceptada' OR estado IS NULL);",
      params: [nombre],
    },
    { query: 'DELETE FROM clientes WHERE id = ?;', params: [id] },
  ]);
}

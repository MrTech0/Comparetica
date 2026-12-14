import { getDb } from './connection.ts';
/**
 * Obtiene la lista completa de agentes con el recuento de clientes asociados.
 * @param {boolean} onlyActive Si es true, retorna sólo los agentes activos.
 * @returns {Promise<Array<Object>>} Lista de agentes.
 */
export async function getAgentes(onlyActive = false) {
  const db = await getDb();
  try {
    const where = onlyActive ? 'WHERE a.activo = 1' : '';
    const agents = await db.select(`
      SELECT a.*,
             (SELECT COUNT(*) FROM clientes c WHERE c.agente_id = a.id) AS num_clientes
      FROM agentes a
      ${where}
      ORDER BY a.nombre ASC;
    `);
    return Array.isArray(agents) ? agents : [];
  } catch (err) {
    console.error('Error al obtener lista de agentes:', err);
    return [];
  }
}

/**
 * Registra un nuevo agente/comercial.
 * @param {string} nombre Nombre y apellidos del agente.
 * @param {string|null} telefono Teléfono de contacto.
 * @param {string|null} email Email de contacto.
 */
export async function addAgente(nombre, telefono = null, email = null) {
  const db = await getDb();
  return await db.execute('INSERT INTO agentes (nombre, telefono, email, activo) VALUES ($1, $2, $3, 1);', [
    nombre,
    telefono,
    email,
  ]);
}

/**
 * Actualiza la información de un agente existente.
 */
export async function updateAgente(id, nombre, telefono = null, email = null) {
  const db = await getDb();
  return await db.execute('UPDATE agentes SET nombre = $1, telefono = $2, email = $3 WHERE id = $4;', [
    nombre,
    telefono,
    email,
    id,
  ]);
}

/**
 * Cambia el estado activo/inactivo de un agente.
 */
export async function toggleAgenteEstado(id, activo) {
  const db = await getDb();
  return await db.execute('UPDATE agentes SET activo = $1 WHERE id = $2;', [activo ? 1 : 0, id]);
}

/**
 * Reasigna en lote todos los clientes de un agente a otro agente de destino.
 */
export async function reassignAgenteClientes(oldAgentId, newAgentId) {
  const db = await getDb();
  if (oldAgentId === null || oldAgentId === undefined || oldAgentId === '') {
    return await db.execute('UPDATE clientes SET agente_id = $1 WHERE agente_id IS NULL;', [newAgentId]);
  }
  return await db.execute('UPDATE clientes SET agente_id = $1 WHERE agente_id = $2 OR agente_id IS NULL;', [
    newAgentId,
    oldAgentId,
  ]);
}

/**
 * Elimina un agente si no tiene clientes asignados.
 */
export async function deleteAgente(id) {
  const db = await getDb();
  const countRes = await db.select('SELECT COUNT(*) AS total FROM clientes WHERE agente_id = $1;', [id]);
  const total = countRes && countRes[0] ? countRes[0].total || countRes[0]['COUNT(*)'] || 0 : 0;
  if (total > 0) {
    throw new Error(`TIENE_CLIENTES_ASIGNADOS:${total}`);
  }
  return await db.execute('DELETE FROM agentes WHERE id = $1;', [id]);
}

/**
 * Comprueba el estado de configuración de agentes para la migración asistida del Agente Principal.
 */
export async function checkAgenteSetupStatus() {
  const db = await getDb();
  try {
    const agents = await db.select('SELECT id, nombre FROM agentes WHERE activo = 1 ORDER BY id ASC;');
    const countAgents = Array.isArray(agents) ? agents.length : 0;

    const unassignedRes = await db.select('SELECT COUNT(*) AS total FROM clientes WHERE agente_id IS NULL;');
    const unassignedCount =
      unassignedRes && unassignedRes[0] ? unassignedRes[0].total || unassignedRes[0]['COUNT(*)'] || 0 : 0;

    return {
      hasAgents: countAgents > 0,
      agents: Array.isArray(agents) ? agents : [],
      unassignedCount,
    };
  } catch (err) {
    console.error('Error al comprobar estado de agentes:', err);
    return { hasAgents: false, agents: [], unassignedCount: 0 };
  }
}

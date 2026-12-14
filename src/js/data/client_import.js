import { invoke } from '../ipc.ts';
import { getAgentes, addAgente } from './agents.js';
/** @import { ClienteImportRow } from '../tauri_commands.ts' */
/**
 * Columnas de la plantilla de importación, incluidos campos de agentes y renovaciones.
 */
export async function getClientesSchemaColumns() {
  const baseCols = [
    { name: 'nombre_empresa', type: 'TEXT', notnull: true, label: 'Nombre / Empresa *' },
    { name: 'cif', type: 'TEXT', notnull: true, label: 'CIF / DNI / NIF *' },
    { name: 'agente_nombre', type: 'TEXT', notnull: false, label: 'Agente / Comercial' },
    { name: 'representante', type: 'TEXT', notnull: false, label: 'Representante' },
    { name: 'cups', type: 'TEXT', notnull: false, label: 'CUPS' },
    { name: 'email', type: 'TEXT', notnull: false, label: 'Email de Contacto' },
    { name: 'fecha_firma', type: 'TEXT', notnull: false, label: 'Fecha Firma Contrato (Opcional - Renovación)' },
    {
      name: 'fecha_vencimiento',
      type: 'TEXT',
      notnull: false,
      label: 'Fecha Vencimiento Contrato (Opcional - Renovación)',
    },
  ];
  return baseCols;
}

/**
 * Importa o actualiza una lista de clientes en la base de datos.
 * @param {Array<ClienteImportRow & { agente_nombre?: string }>} rows Clientes y nombre opcional de agente.
 * @param {boolean} updateExisting Si es true, actualiza los campos si el CIF ya existe; si es false, los omite.
 */
export async function importClientesBatch(rows, updateExisting = false) {
  // Pre-procesar mapeo de agente_nombre a agente_id
  const agentsList = await getAgentes(false);
  const agentMap = new Map();
  agentsList.forEach(a => agentMap.set(a.nombre.toLowerCase().trim(), a.id));

  let defaultAgentId = agentsList.find(a => a.activo === 1)?.id || null;

  for (const row of rows) {
    if (row.agente_nombre && typeof row.agente_nombre === 'string' && row.agente_nombre.trim().length > 0) {
      const cleanAgentName = row.agente_nombre.trim();
      const key = cleanAgentName.toLowerCase();
      if (agentMap.has(key)) {
        row.agente_id = agentMap.get(key);
      } else {
        // Si falla el alta, interrumpir la importación antes de asignar otro comercial por defecto.
        const { lastInsertId } = await addAgente(cleanAgentName);
        if (!lastInsertId) throw new Error('No se pudo crear el agente de la importación.');
        agentMap.set(key, lastInsertId);
        row.agente_id = lastInsertId;
        if (!defaultAgentId) defaultAgentId = lastInsertId;
      }
    }

    if (!row.agente_id && defaultAgentId) {
      row.agente_id = defaultAgentId;
    }
  }

  const [added, updated, skipped] = await invoke('db_import_clientes_batch', { rows, updateExisting });
  return { added, updated, skipped, errors: [] };
}

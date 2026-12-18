import { getDb } from './connection.ts';
import { getCompanySnapshot, preserveComparisonCompanySnapshots } from './company.ts';
import {
  COMPARISON_STATUS_GRACE_MS,
  CONTRACT_STATUSES_LOCKING_COMPARISON,
  isComparisonStatus,
  isContractStatus,
} from '../comparison_status.ts';
/** @import { Comparativa, EstadoComparativa, EstadoContrato } from '../comparison_status.ts' */

/**
 * Registra una nueva comparación en el historial de clientes.
 * @param {string} clienteNombre - Nombre completo del cliente.
 * @param {string} clienteCups - Código CUPS de suministro (opcional).
 * @param {string} tipoEnergia - Suministro ('LUZ', 'GAS' o 'DUAL').
 * @param {Object} datosClienteJson - Objeto completo con los inputs introducidos.
 * @param {number|null} tarifaLuzPropuestaId - ID de la tarifa de luz recomendada.
 * @param {number} ahorroLuzAnual - Ahorro estimado anual en luz (€).
 * @param {number|null} tarifaGasPropuestaId - ID de la tarifa de gas recomendada.
 * @param {number} ahorroGasAnual - Ahorro estimado anual en gas (€).
 * @param {number} comisionTotal - Comisión total ganada por el consultor (€).
 * @returns {Promise<Object>} Resultado del registro de la comparativa.
 */
export async function addComparativa(
  clienteNombre,
  clienteCups,
  tipoEnergia,
  datosClienteJson,
  tarifaLuzPropuestaId,
  ahorroLuzAnual,
  tarifaGasPropuestaId,
  ahorroGasAnual,
  comisionTotal,
) {
  const db = await getDb();
  const savedData = {
    ...datosClienteJson,
    companySnapshot: datosClienteJson.companySnapshot || (await getCompanySnapshot()),
  };
  return await db.execute(
    `INSERT INTO comparativas (
      cliente_nombre, cliente_cups, tipo_energia, datos_cliente_json,
      tarifa_luz_propuesta_id, ahorro_luz_anual,
      tarifa_gas_propuesta_id, ahorro_gas_anual,
      comision_total
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);`,
    [
      clienteNombre,
      clienteCups,
      tipoEnergia,
      JSON.stringify(savedData),
      tarifaLuzPropuestaId,
      ahorroLuzAnual,
      tarifaGasPropuestaId,
      ahorroGasAnual,
      comisionTotal,
    ],
  );
}

/**
 * Obtiene el listado del historial de comparativas con nombres de comercializadoras y tarifas.
 * @returns {Promise<Comparativa[]>} Listado del historial ordenado por fecha descendente.
 */
export async function getComparativas() {
  const db = await getDb();
  await preserveComparisonCompanySnapshots();
  // Solo las comparativas sin identificador pueden recurrir al nombre, si es único.
  return await db.select(`
    SELECT c.*,
           tl.nombre as tarifa_luz_nombre, cl.nombre as comercializadora_luz_nombre,
           tg.nombre as tarifa_gas_nombre, cg.nombre as comercializadora_gas_nombre,
           cli.email as cliente_email
    FROM comparativas c
    LEFT JOIN tarifas_luz tl ON c.tarifa_luz_propuesta_id = tl.id
    LEFT JOIN comercializadoras cl ON tl.comercializadora_id = cl.id
    LEFT JOIN tarifas_gas tg ON c.tarifa_gas_propuesta_id = tg.id
    LEFT JOIN comercializadoras cg ON tg.comercializadora_id = cg.id
    LEFT JOIN (
      SELECT nombre_empresa, MIN(id) AS id FROM clientes GROUP BY nombre_empresa HAVING COUNT(*) = 1
    ) unico ON unico.nombre_empresa = c.cliente_nombre
    LEFT JOIN clientes cli ON cli.id = CASE
      WHEN NOT json_valid(c.datos_cliente_json) THEN NULL
      WHEN json_type(c.datos_cliente_json, '$.clientId') IS NULL THEN unico.id
      WHEN json_type(c.datos_cliente_json, '$.clientId') = 'integer' THEN json_extract(c.datos_cliente_json, '$.clientId')
    END
    ORDER BY c.fecha DESC, c.id DESC;
  `);
}

/**
 * Elimina un registro del historial de comparativas por su ID.
 * @param {number} id - ID del registro del historial.
 * @returns {Promise<Object>} Resultado de la eliminación.
 */
export async function deleteComparativa(id) {
  const db = await getDb();
  const result = await db.execute(
    "DELETE FROM comparativas WHERE id = $1 AND COALESCE(estado, 'Pendiente de aceptación') <> 'Aceptada';",
    [id],
  );
  if (result.rowsAffected === 0) throw new Error('COMPARISON_DELETE_LOCKED');
  return result;
}

/**
 * Actualiza el estado de aceptación de una comparativa.
 * @param {number} id - ID de la comparativa.
 * @param {EstadoComparativa} nuevoEstado
 * @returns {Promise<Object>} Resultado de la actualización.
 */
export async function updateComparativaEstado(id, nuevoEstado) {
  if (!isComparisonStatus(nuevoEstado)) throw new Error('INVALID_COMPARISON_STATUS');
  const db = await getDb();
  const now = Date.now();
  const cambiadoEn = nuevoEstado === 'Pendiente de aceptación' ? null : new Date(now).toISOString();
  // Validar también al guardar: una opción abierta o una vista antigua no puede saltarse el bloqueo.
  const result = await db.execute(
    `UPDATE comparativas SET estado = $1, estado_cambiado_en = $2
     WHERE id = $3
       AND (COALESCE(estado, 'Pendiente de aceptación') NOT IN ('Aceptada', 'Rechazada')
         OR julianday(estado_cambiado_en) > julianday($4))
       AND COALESCE(estado_contrato, 'Pendiente') NOT IN ($5, $6, $7);`,
    [
      nuevoEstado,
      cambiadoEn,
      id,
      new Date(now - COMPARISON_STATUS_GRACE_MS).toISOString(),
      ...CONTRACT_STATUSES_LOCKING_COMPARISON,
    ],
  );
  if (result.rowsAffected === 0) throw new Error('COMPARISON_STATUS_LOCKED');
  return result;
}

/**
 * Actualiza el estado de tramitación del contrato de una comparativa y el motivo de rechazo por scoring si aplica.
 * @param {number} id - ID de la comparativa.
 * @param {EstadoContrato} estadoContrato
 * @param {string} [motivoRechazoScoring=''] - Motivo opcional del rechazo por scoring.
 * @returns {Promise<Object>} Resultado de la actualización.
 */
export async function updateComparativaContrato(id, estadoContrato, motivoRechazoScoring = '') {
  if (!isContractStatus(estadoContrato)) throw new Error('INVALID_CONTRACT_STATUS');
  const db = await getDb();
  // Una fila del historial puede haber cambiado mientras el selector o el diálogo estaban abiertos.
  const result = await db.execute(
    `UPDATE comparativas SET estado_contrato = $1, motivo_rechazo_scoring = $2
     WHERE id = $3 AND estado = 'Aceptada' AND COALESCE(estado_contrato, 'Pendiente') <> 'Firmado y Activado';`,
    [estadoContrato, motivoRechazoScoring || '', id],
  );
  if (result.rowsAffected === 0) throw new Error('CONTRACT_STATUS_LOCKED');
  return result;
}

/**
 * Al cancelar la renovación recién abierta, solo se puede deshacer una firma sin cobro.
 * @param {number} id
 */
export async function cancelarFirmaPorRenovacion(id) {
  const db = await getDb();
  const result = await db.execute(
    `UPDATE comparativas SET estado_contrato = 'En trámite', motivo_rechazo_scoring = ''
     WHERE id = $1 AND estado = 'Aceptada' AND estado_contrato = 'Firmado y Activado'
       AND COALESCE(estado_cobro, 'Pendiente') = 'Pendiente';`,
    [id],
  );
  if (result.rowsAffected === 0) throw new Error('CONTRACT_STATUS_LOCKED');
  return result;
}

/**
 * Registra un cobro definitivo de una comparativa pendiente de cobro.
 * @param {number} id - ID de la comparativa.
 * @param {'Cobrado'} estadoCobro
 * @param {string|null} fechaCobro - Fecha de cobro (YYYY-MM-DD o ISO string).
 * @returns {Promise<Object>} Resultado de la actualización.
 */
export async function updateComparativaCobro(id, estadoCobro, fechaCobro = null) {
  const db = await getDb();
  const result = await db.execute(
    `UPDATE comparativas SET estado_cobro = $1, fecha_cobro = $2
     WHERE id = $3 AND estado = 'Aceptada' AND estado_contrato = 'Firmado y Activado'
       AND $1 = 'Cobrado' AND COALESCE(estado_cobro, 'Pendiente') = 'Pendiente';`,
    [estadoCobro, fechaCobro, id],
  );
  if (result.rowsAffected === 0) throw new Error('COMMISSION_COLLECTION_LOCKED');
  return result;
}

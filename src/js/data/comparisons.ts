import { hasSafeguard, proposalEpoch, retentionReview } from './comparison_retention.ts';
import { ordinaryClient, ordinaryComparison } from './client_access.ts';
import { pendingProposal } from './comparison_states.ts';
import { tryReadComparison, type SavedComparison } from '../domain/comparisons.ts';
import { comparisonOwner } from './comparison_owner.ts';
import { CompanySettingsError } from '../domain/company.ts';
import { getDb } from './connection.ts';
import { getCompanySnapshot, preserveComparisonCompanySnapshots } from './company.ts';
import {
  COMPARISON_STATUS_GRACE_MS,
  CONTRACT_STATUSES_LOCKING_COMPARISON,
  type Comparativa,
  type EstadoComparativa,
  type EstadoContrato,
  isComparisonStatus,
  isContractStatus,
  readComparisonStatus,
} from '../comparison_status.ts';

/**
 * Registra una nueva comparación en el historial de clientes.
 */
export async function addComparativa(
  clienteNombre: string,
  clienteCups: string | null,
  tipoEnergia: NonNullable<Comparativa['tipo_energia']>,
  datosClienteJson: SavedComparison,
  tarifaLuzPropuestaId: number | null,
  ahorroLuzAnual: number,
  tarifaGasPropuestaId: number | null,
  ahorroGasAnual: number,
  comisionTotal: number,
) {
  const { clientId } = datosClienteJson;
  if (clientId === undefined || !Number.isSafeInteger(clientId) || clientId <= 0) {
    throw new Error('Selecciona una ficha de cliente válida.');
  }
  const db = await getDb();
  const savedData = {
    ...datosClienteJson,
    companySnapshot: datosClienteJson.companySnapshot || (await getCompanySnapshot()),
  };
  const result = await db.execute(
    `INSERT INTO comparativas (
      cliente_nombre, cliente_cups, tipo_energia, datos_cliente_json,
      tarifa_luz_propuesta_id, ahorro_luz_anual,
      tarifa_gas_propuesta_id, ahorro_gas_anual,
      comision_total
    ) SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9 FROM clientes WHERE id = $10 AND ${ordinaryClient('clientes')};`,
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
      clientId,
    ],
  );
  if (!result.rowsAffected) throw new Error('La ficha del cliente ya no existe.');
  return result;
}

/**
 * Obtiene el listado del historial de comparativas con nombres de comercializadoras y tarifas.
 */
export async function getComparativas(): Promise<Comparativa[]> {
  const db = await getDb();
  try {
    await preserveComparisonCompanySnapshots();
  } catch (error) {
    // Solo la lectura puede aplazar la copia hasta que se recupere la consultora.
    // Los cambios de identidad y logotipo siguen exigiendo conservar el historial.
    if (!(error instanceof CompanySettingsError)) throw error;
  }
  const rows = await db.select(`
    SELECT c.*,
           tl.nombre as tarifa_luz_nombre, cl.nombre as comercializadora_luz_nombre,
           tg.nombre as tarifa_gas_nombre, cg.nombre as comercializadora_gas_nombre,
           cli.email as cliente_email, c.revisar AS revisar_conservacion
    FROM (SELECT *, (${retentionReview}) AS revisar FROM comparativas WHERE NOT ${hasSafeguard}) c
    LEFT JOIN tarifas_luz tl ON c.tarifa_luz_propuesta_id = tl.id
    LEFT JOIN comercializadoras cl ON tl.comercializadora_id = cl.id
    LEFT JOIN tarifas_gas tg ON c.tarifa_gas_propuesta_id = tg.id
    LEFT JOIN comercializadoras cg ON tg.comercializadora_id = cg.id
    JOIN clientes cli ON cli.id = ${comparisonOwner} AND ${ordinaryClient('cli')}
    ORDER BY c.fecha DESC, c.id DESC;
  `);
  type Value = (typeof rows)[number][string];
  const text = (value: Value) => (value == null ? null : String(value));
  const number = (value: Value) => (value == null ? null : Number(value));
  return rows.map(row => {
    const { estado, estado_contrato, estado_cobro } = row;
    // En bases anteriores hay tipos como «Luz». Una fila incompleta no debe ocultar las demás.
    const energy = text(row.tipo_energia)?.trim().toUpperCase();
    const tipo_energia = energy === 'LUZ' || energy === 'GAS' || energy === 'DUAL' ? energy : null;
    return {
      id: Number(row.id),
      cliente_nombre: String(row.cliente_nombre ?? ''),
      tipo_energia,
      datos_cliente_json: String(row.datos_cliente_json ?? '{}'),
      estado: readComparisonStatus(estado),
      revisar_conservacion: row.revisar_conservacion === 1,
      estado_contrato: isContractStatus(estado_contrato) ? estado_contrato : 'Pendiente',
      estado_cobro: estado_cobro === 'Cobrado' ? 'Cobrado' : 'Pendiente',
      cliente_cups: text(row.cliente_cups),
      fecha: text(row.fecha),
      estado_cambiado_en: text(row.estado_cambiado_en),
      motivo_rechazo_scoring: text(row.motivo_rechazo_scoring),
      fecha_cobro: text(row.fecha_cobro),
      tarifa_luz_nombre: text(row.tarifa_luz_nombre),
      comercializadora_luz_nombre: text(row.comercializadora_luz_nombre),
      tarifa_gas_nombre: text(row.tarifa_gas_nombre),
      comercializadora_gas_nombre: text(row.comercializadora_gas_nombre),
      cliente_email: text(row.cliente_email),
      comercializadora_luz_propuesta_id: number(row.comercializadora_luz_propuesta_id),
      tarifa_luz_propuesta_id: number(row.tarifa_luz_propuesta_id),
      ahorro_luz_anual: number(row.ahorro_luz_anual),
      comercializadora_gas_propuesta_id: number(row.comercializadora_gas_propuesta_id),
      tarifa_gas_propuesta_id: number(row.tarifa_gas_propuesta_id),
      ahorro_gas_anual: number(row.ahorro_gas_anual),
      comision_total: number(row.comision_total),
    };
  });
}

export async function hasUnverifiedComparisons() {
  const db = await getDb();
  const [row] = await db.select(`SELECT 1 FROM comparativas WHERE ${hasSafeguard} OR NOT EXISTS (
    SELECT 1 FROM clientes WHERE clientes.id=${comparisonOwner}
  ) LIMIT 1`);
  return Boolean(row);
}

export async function requireComparisonAccess(record: Comparativa) {
  const clientId = tryReadComparison(record.datos_cliente_json)?.clientId;
  const denied = 'La comparativa ya no está disponible. Actualiza el historial.';
  if (!clientId) throw new Error(denied);
  const db = await getDb();
  const [row] = await db.select(
    `SELECT 1 FROM comparativas WHERE id=? AND ${comparisonOwner}=? AND ${ordinaryComparison}`,
    [record.id, clientId],
  );
  if (!row) throw new Error(denied);
  return { comparisonId: record.id, clientId };
}

// La tabla puede quedar abierta mientras se modifica el correo o se prepara el PDF.
export async function getComparisonRecipient(record: Comparativa): Promise<string | null> {
  const clientId = tryReadComparison(record.datos_cliente_json)?.clientId;
  if (clientId === undefined) return null;
  const db = await getDb();
  const [row] = await db.select(
    `SELECT cli.email FROM comparativas
     JOIN clientes cli ON cli.id = ${comparisonOwner}
     WHERE comparativas.id = ? AND cli.id = ? AND ${ordinaryClient('cli')} AND NOT ${hasSafeguard}`,
    [record.id, clientId],
  );
  return typeof row?.email === 'string' ? row.email.trim() || null : null;
}

/**
 * Elimina un registro del historial de comparativas por su ID.
 */
export async function deleteComparativa(id: number, confirmed?: Comparativa) {
  const owner = confirmed && tryReadComparison(confirmed.datos_cliente_json)?.clientId;
  if (confirmed && (confirmed.id !== id || !owner)) throw new Error('COMPARISON_DELETE_LOCKED');
  const db = await getDb();
  // La confirmación de una fila antigua no autoriza a eliminar su sustituta.
  const match = confirmed
    ? `${comparisonOwner} = ? AND COALESCE(estado,'Pendiente de aceptación') = ?
      AND fecha IS ? AND estado_cambiado_en IS ?`
    : pendingProposal;
  const result = await db.execute(
    `DELETE FROM comparativas WHERE id = ? AND ${match}
       AND ${proposalEpoch} <= unixepoch('now','subsec') AND ${ordinaryComparison};`,
    confirmed ? [id, owner ?? null, confirmed.estado, confirmed.fecha, confirmed.estado_cambiado_en] : [id],
  );
  if (result.rowsAffected === 0) throw new Error('COMPARISON_DELETE_LOCKED');
  return result;
}

/**
 * Actualiza el estado de aceptación de una comparativa.
 */
export async function updateComparativaEstado(id: number, nuevoEstado: EstadoComparativa) {
  if (!isComparisonStatus(nuevoEstado)) throw new Error('INVALID_COMPARISON_STATUS');
  const db = await getDb();
  const now = Date.now();
  const cambiadoEn = nuevoEstado === 'Pendiente de aceptación' ? null : new Date(now).toISOString();
  // Validar también al guardar: una opción abierta o una vista antigua no puede saltarse el bloqueo.
  const result = await db.execute(
    `UPDATE comparativas SET estado = $1, estado_cambiado_en = $2
     WHERE id = $3 AND ${ordinaryComparison}
       AND (${pendingProposal}
         OR (estado IN ('Aceptada', 'Rechazada') AND julianday(estado_cambiado_en) > julianday($4)))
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
 */
export async function updateComparativaContrato(id: number, estadoContrato: EstadoContrato, motivoRechazoScoring = '') {
  if (!isContractStatus(estadoContrato)) throw new Error('INVALID_CONTRACT_STATUS');
  const db = await getDb();
  // Una fila del historial puede haber cambiado mientras el selector o el diálogo estaban abiertos.
  const result = await db.execute(
    `UPDATE comparativas SET estado_contrato = $1, motivo_rechazo_scoring = $2
     WHERE id = $3 AND ${ordinaryComparison} AND estado = 'Aceptada' AND COALESCE(estado_contrato, 'Pendiente') <> 'Firmado y Activado';`,
    [estadoContrato, motivoRechazoScoring || '', id],
  );
  if (result.rowsAffected === 0) throw new Error('CONTRACT_STATUS_LOCKED');
  return result;
}

/**
 * Al cancelar la renovación recién abierta, solo se puede deshacer una firma sin cobro.
 */
export async function cancelarFirmaPorRenovacion(id: number) {
  const db = await getDb();
  const result = await db.execute(
    `UPDATE comparativas SET estado_contrato = 'En trámite', motivo_rechazo_scoring = ''
     WHERE id = $1 AND ${ordinaryComparison} AND estado = 'Aceptada' AND estado_contrato = 'Firmado y Activado'
       AND COALESCE(estado_cobro, 'Pendiente') = 'Pendiente';`,
    [id],
  );
  if (result.rowsAffected === 0) throw new Error('CONTRACT_STATUS_LOCKED');
  return result;
}

/**
 * Registra un cobro definitivo de una comparativa pendiente de cobro.
 */
export async function updateComparativaCobro(id: number, estadoCobro: 'Cobrado', fechaCobro: string | null = null) {
  const db = await getDb();
  const result = await db.execute(
    `UPDATE comparativas SET estado_cobro = $1, fecha_cobro = $2
     WHERE id = $3 AND ${ordinaryComparison} AND estado = 'Aceptada' AND estado_contrato = 'Firmado y Activado'
       AND $1 = 'Cobrado' AND COALESCE(estado_cobro, 'Pendiente') = 'Pendiente';`,
    [estadoCobro, fechaCobro, id],
  );
  if (result.rowsAffected === 0) throw new Error('COMMISSION_COLLECTION_LOCKED');
  return result;
}

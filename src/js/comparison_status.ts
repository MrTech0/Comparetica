export const COMPARISON_STATUS_GRACE_MS = 5000;

const COMPARISON_STATUSES = ['Pendiente de aceptación', 'Aceptada', 'Rechazada'] as const;
export const CONTRACT_STATUSES_LOCKING_COMPARISON = Object.freeze([
  'En trámite',
  'Firmado y Activado',
  'Rechazado por Scoring',
] as const);

export type EstadoComparativa = (typeof COMPARISON_STATUSES)[number];
export type EstadoContrato = 'Pendiente' | (typeof CONTRACT_STATUSES_LOCKING_COMPARISON)[number];
export type EstadoCobro = 'Pendiente' | 'Cobrado';

// Columnas de comparativas y campos opcionales de las uniones del historial.
export interface Comparativa {
  id: number;
  cliente_nombre: string;
  cliente_cups: string | null;
  tipo_energia: 'LUZ' | 'GAS' | 'DUAL' | null;
  fecha: string | null;
  datos_cliente_json: string;
  comercializadora_luz_propuesta_id: number | null;
  tarifa_luz_propuesta_id: number | null;
  ahorro_luz_anual: number | null;
  comercializadora_gas_propuesta_id: number | null;
  tarifa_gas_propuesta_id: number | null;
  ahorro_gas_anual: number | null;
  comision_total: number | null;
  estado: EstadoComparativa;
  estado_cambiado_en: string | null;
  estado_contrato: EstadoContrato;
  motivo_rechazo_scoring: string | null;
  estado_cobro: EstadoCobro;
  fecha_cobro: string | null;
  tarifa_luz_nombre: string | null;
  comercializadora_luz_nombre: string | null;
  tarifa_gas_nombre: string | null;
  comercializadora_gas_nombre: string | null;
  cliente_email: string | null;
}

export type BloqueoComparativa =
  | { locked: true; reason: 'contract' | 'elapsed'; remainingMs: 0 }
  | { locked: false; reason: null; remainingMs: number | null };

export function isComparisonStatus(value: unknown): value is EstadoComparativa {
  return COMPARISON_STATUSES.some(status => status === value);
}

function locksComparison(value: unknown): boolean {
  return CONTRACT_STATUSES_LOCKING_COMPARISON.some(status => status === value);
}

export function isContractStatus(value: unknown): value is EstadoContrato {
  return value === 'Pendiente' || locksComparison(value);
}

export function canManageCommissionCollection(
  comparison: Pick<Comparativa, 'estado' | 'estado_contrato' | 'estado_cobro'>,
): boolean {
  return (
    comparison.estado === 'Aceptada' &&
    comparison.estado_contrato === 'Firmado y Activado' &&
    (comparison.estado_cobro ?? 'Pendiente') === 'Pendiente'
  );
}

export function getComparisonStatusLock(
  comparison: Pick<Comparativa, 'estado' | 'estado_contrato' | 'estado_cambiado_en'>,
  now = Date.now(),
): BloqueoComparativa {
  if (locksComparison(comparison.estado_contrato)) {
    return { locked: true, reason: 'contract', remainingMs: 0 };
  }
  if (comparison.estado !== 'Aceptada' && comparison.estado !== 'Rechazada') {
    return { locked: false, reason: null, remainingMs: null };
  }
  // Una fecha ausente o inválida en una fila antigua no abre un plazo nuevo.
  const changedAt = Date.parse(comparison.estado_cambiado_en ?? '');
  const remainingMs = changedAt + COMPARISON_STATUS_GRACE_MS - now;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return { locked: true, reason: 'elapsed', remainingMs: 0 };
  }
  return { locked: false, reason: null, remainingMs };
}

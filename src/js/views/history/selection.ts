import type { Comparativa } from '../../comparison_status.ts';

export interface HistoryFilters {
  client: string;
  cups: string;
  type: 'ALL' | NonNullable<Comparativa['tipo_energia']>;
  estado: 'ALL' | Comparativa['estado'];
  contract: 'ALL' | Comparativa['estado_contrato'];
  cobro: 'ALL' | 'COBRADO' | 'PENDIENTE';
}

export type HistorySort = { column: 'date' | 'savings' | 'commission'; direction: 'asc' | 'desc' };

export function annualSavings(record: Comparativa) {
  return (record.ahorro_luz_anual ?? 0) + (record.ahorro_gas_anual ?? 0);
}

function normalize(value: string | null) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function selectHistory(rows: readonly Comparativa[], filters: HistoryFilters, sort: HistorySort) {
  const client = normalize(filters.client);
  const cups = normalize(filters.cups);
  const filtered = rows.filter(c => {
    if (client && !normalize(c.cliente_nombre).includes(client)) return false;
    if (cups && !normalize(c.cliente_cups).includes(cups)) return false;
    if (filters.type !== 'ALL' && c.tipo_energia?.toUpperCase() !== filters.type) return false;
    if (filters.estado !== 'ALL' && (c.estado || 'Pendiente de aceptación') !== filters.estado) return false;
    if (filters.contract !== 'ALL' && (c.estado_contrato || 'Pendiente') !== filters.contract) return false;
    return filters.cobro === 'ALL' || (filters.cobro === 'COBRADO') === (c.estado_cobro === 'Cobrado');
  });
  const direction = sort.direction === 'desc' ? -1 : 1;
  return filtered.sort((a, b) => {
    if (sort.column === 'commission') return direction * ((a.comision_total ?? 0) - (b.comision_total ?? 0));
    if (sort.column === 'savings') return direction * (annualSavings(a) - annualSavings(b));
    const first = Date.parse(a.fecha ?? '');
    const second = Date.parse(b.fecha ?? '');
    // Las fechas desconocidas se quedan al final en ambas direcciones.
    if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
    if (!Number.isFinite(second)) return -1;
    return direction * (first - second);
  });
}

export function summarizeHistory(rows: readonly Comparativa[]) {
  let accepted = 0;
  let collected = 0;
  let pending = 0;
  for (const c of rows) {
    const amount = c.comision_total ?? 0;
    if (c.estado === 'Aceptada') accepted++;
    if (c.estado_cobro === 'Cobrado') collected += amount;
    else if (c.estado === 'Aceptada' && c.estado_contrato !== 'Rechazado por Scoring') pending += amount;
  }
  return { total: rows.length, accepted, pending, collected };
}

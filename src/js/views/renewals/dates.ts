type Thresholds = { critical: number; warning: number; radar: number };
type Renewal = { fecha_vencimiento: string; estado_renovacion: string | null };
type Status = 'CRITICAL' | 'WARNING' | 'RADAR' | 'PENDING' | 'DONE' | 'CANCELLED' | 'INVALID';

const dayMs = 86_400_000;

export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

// Una fecha de contrato es un día de calendario. Usar UTC solo para las operaciones
// entre fechas evita que el horario de verano cambie los días restantes.
export function calendarDay(value: unknown) {
  if (typeof value !== 'string') return null;
  const day = value.trim().split(/[T ]/, 1)[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

export function contractEnd(start: string, months: number) {
  const day = calendarDay(start);
  if (!day || !Number.isInteger(months) || months < 1 || months > 99) return '';
  const date = new Date(day);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0));
  last.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function noticeDay(end: string, days: number) {
  const day = calendarDay(end);
  if (!day || !Number.isInteger(days)) return null;
  return new Date(Date.parse(day) - days * dayMs).toISOString().slice(0, 10);
}

function classify(state: Renewal['estado_renovacion'], days: number | null, limits: Thresholds): Status {
  if (state === 'Renovado') return 'DONE';
  if (state === 'Cancelado') return 'CANCELLED';
  if (days === null) return 'INVALID';
  if (days <= limits.critical) return 'CRITICAL';
  if (days <= limits.warning) return 'WARNING';
  if (days <= limits.radar) return 'RADAR';
  return 'PENDING';
}

export function classifyRenewals<T extends Renewal>(records: readonly T[], limits: Thresholds, today = localDay()) {
  const start = Date.parse(today);
  const counts: Record<Status, number> = {
    CRITICAL: 0,
    WARNING: 0,
    RADAR: 0,
    PENDING: 0,
    DONE: 0,
    CANCELLED: 0,
    INVALID: 0,
  };
  const rows = records.map(record => {
    const date = calendarDay(record.fecha_vencimiento);
    const days = date ? (Date.parse(date) - start) / dayMs : null;
    const status = classify(record.estado_renovacion, days, limits);
    counts[status]++;
    return { record, date, days, status };
  });
  return { rows, counts };
}

const priority: Status[] = ['CRITICAL', 'WARNING', 'RADAR', 'PENDING', 'CANCELLED', 'DONE'];
export function calendarStatus(rows: readonly { status: Status }[]) {
  return priority.find(status => rows.some(row => row.status === status))?.toLowerCase() ?? 'pending';
}

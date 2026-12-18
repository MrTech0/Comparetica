import { getDb } from './connection.ts';

export async function getAjuste(clave: string, defaultValue: unknown = null): Promise<unknown> {
  const db = await getDb();
  const [row] = await db.select('SELECT valor FROM ajustes WHERE clave = $1 LIMIT 1;', [clave]);
  if (!row) return defaultValue;
  if (typeof row.valor !== 'string') return row.valor;
  try {
    return JSON.parse(row.valor);
  } catch {
    return row.valor;
  }
}

export async function setAjuste(clave: string, valor: unknown) {
  const db = await getDb();
  const serialized = typeof valor === 'string' ? valor : JSON.stringify(valor);
  await db.execute(
    `
    INSERT INTO ajustes (clave, valor, actualizado_en)
    VALUES ($1, $2, CURRENT_TIMESTAMP)
    ON CONFLICT(clave) DO UPDATE SET
      valor = excluded.valor,
      actualizado_en = CURRENT_TIMESTAMP;
  `,
    [clave, serialized],
  );
}

export interface Thresholds {
  critical: number;
  warning: number;
  radar: number;
}
export const defaultThresholds: Thresholds = { critical: 30, warning: 60, radar: 90 };
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

export async function getRenewalThresholds(): Promise<Thresholds> {
  const saved = await getAjuste('renewal_thresholds');
  if (record(saved) && positive(saved.critical) && positive(saved.warning) && positive(saved.radar)) {
    return { critical: saved.critical, warning: saved.warning, radar: saved.radar };
  }
  const previous = (key: keyof Thresholds) => {
    const n = Number(globalThis.localStorage?.getItem('renewal_' + key + '_days'));
    return positive(n) ? n : defaultThresholds[key];
  };
  const thresholds = { critical: previous('critical'), warning: previous('warning'), radar: previous('radar') };
  if (saved == null) await setAjuste('renewal_thresholds', thresholds);
  return thresholds;
}

export async function saveRenewalThresholds(thresholds: Thresholds) {
  await setAjuste('renewal_thresholds', thresholds);
}

function inactivity(mesesNuevo: number, diasVencimiento: number) {
  return {
    mesesNuevo,
    diasVencimiento,
    cliente_inactivo_meses_nuevo: mesesNuevo,
    cliente_inactivo_dias_vencimiento: diasVencimiento,
  };
}
type Inactivity = ReturnType<typeof inactivity>;

export async function getClientInactivityParams() {
  const data = await getAjuste('client_inactivity_params');
  if (record(data)) {
    const months = positive(data.mesesNuevo) ? data.mesesNuevo : data.cliente_inactivo_meses_nuevo;
    const days = positive(data.diasVencimiento) ? data.diasVencimiento : data.cliente_inactivo_dias_vencimiento;
    if (positive(months) && positive(days)) return inactivity(months, days);
  }
  if (data == null) await setAjuste('client_inactivity_params', { mesesNuevo: 3, diasVencimiento: 30 });
  return inactivity(3, 30);
}

export async function saveClientInactivityParams(params: Partial<Inactivity> = {}) {
  const mesesNuevo = Math.max(1, Math.trunc(params.mesesNuevo ?? params.cliente_inactivo_meses_nuevo ?? 3) || 3);
  const diasVencimiento = Math.max(
    1,
    Math.trunc(params.diasVencimiento ?? params.cliente_inactivo_dias_vencimiento ?? 30) || 30,
  );
  await setAjuste('client_inactivity_params', { mesesNuevo, diasVencimiento });
  return inactivity(mesesNuevo, diasVencimiento);
}

import { getDb } from './connection.ts';

async function readSetting(clave: string) {
  const db = await getDb();
  const [row] = await db.select('SELECT valor FROM ajustes WHERE clave = $1 LIMIT 1;', [clave]);
  return row;
}

function decode(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function getAjuste(clave: string, defaultValue: unknown = null): Promise<unknown> {
  const row = await readSetting(clave);
  return row ? decode(row.valor) : defaultValue;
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

// Una lectura tardía puede haber visto la clave ausente antes de que el usuario guardase.
async function initializeSetting(key: string, value: unknown) {
  const db = await getDb();
  const result = await db.execute(
    'INSERT INTO ajustes (clave, valor, actualizado_en) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(clave) DO NOTHING',
    [key, JSON.stringify(value)],
  );
  return result.rowsAffected === 0 ? getAjuste(key) : value;
}

function initialThresholds() {
  const previous = (key: keyof Thresholds) => {
    const n = Number(globalThis.localStorage?.getItem('renewal_' + key + '_days'));
    return positive(n) ? n : defaultThresholds[key];
  };
  return { critical: previous('critical'), warning: previous('warning'), radar: previous('radar') };
}

export async function readRenewalSettings(): Promise<Thresholds | null> {
  const row = await readSetting('renewal_thresholds');
  const saved = row ? decode(row.valor) : await initializeSetting('renewal_thresholds', initialThresholds());
  if (record(saved) && positive(saved.critical) && positive(saved.warning) && positive(saved.radar)) {
    return { critical: saved.critical, warning: saved.warning, radar: saved.radar };
  }
  return null;
}

export async function getRenewalThresholds(): Promise<Thresholds> {
  return (await readRenewalSettings()) ?? defaultThresholds;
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

const defaultInactivity = { mesesNuevo: 3, diasVencimiento: 30 };

function parseInactivity(data: unknown) {
  if (record(data)) {
    const months = positive(data.mesesNuevo) ? data.mesesNuevo : data.cliente_inactivo_meses_nuevo;
    const days = positive(data.diasVencimiento) ? data.diasVencimiento : data.cliente_inactivo_dias_vencimiento;
    if (positive(months) && positive(days)) return inactivity(months, days);
  }
  return null;
}

// La purga necesita distinguir un ajuste ausente de un valor ilegible y
// comprobar dentro de la transacción que el plazo leído no ha cambiado.
export async function readInactivitySettings() {
  const row = await readSetting('client_inactivity_params');
  return {
    raw: row?.valor ?? null,
    params: parseInactivity(row ? decode(row.valor) : defaultInactivity),
  };
}

export async function getClientInactivityParams() {
  const { raw, params } = await readInactivitySettings();
  const saved =
    raw === null ? parseInactivity(await initializeSetting('client_inactivity_params', defaultInactivity)) : params;
  return saved ?? inactivity(defaultInactivity.mesesNuevo, defaultInactivity.diasVencimiento);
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

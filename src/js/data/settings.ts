import {
  defaultInactivity,
  defaultThresholds,
  parseInactivity,
  renewalThresholds,
  type InactivityInput,
  type Thresholds,
} from '../domain/settings.ts';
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

// Mantener las claves desconocidas al editar un grupo de parámetros.
async function previousFields(key: string) {
  const value = await getAjuste(key);
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

// Una lectura tardía puede haber visto la clave ausente antes de que el usuario guardase.
export async function initializeSetting(key: string, value: unknown) {
  const db = await getDb();
  const result = await db.execute(
    'INSERT INTO ajustes (clave, valor, actualizado_en) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(clave) DO NOTHING',
    [key, JSON.stringify(value)],
  );
  return result.rowsAffected === 0 ? getAjuste(key) : value;
}

function initialThresholds() {
  const previous = (key: keyof Thresholds) => {
    const raw = globalThis.localStorage?.getItem('renewal_' + key + '_days');
    if (raw == null) return defaultThresholds[key];
    // Solo el almacenamiento anterior representaba los días como texto decimal.
    return /^\d+$/.test(raw) ? Number(raw) : null;
  };
  return { critical: previous('critical'), warning: previous('warning'), radar: previous('radar') };
}

export async function readRenewalSettings(): Promise<Thresholds | null> {
  const row = await readSetting('renewal_thresholds');
  let saved: unknown;
  if (row) saved = decode(row.valor);
  else {
    const initial = initialThresholds();
    if (!renewalThresholds.validate(initial)) return null;
    saved = await initializeSetting('renewal_thresholds', initial);
  }
  return renewalThresholds.safeParse(saved).data ?? null;
}

export async function getRenewalThresholds(): Promise<Thresholds> {
  // El radar puede mostrarse con los valores iniciales sin sobrescribir los guardados.
  return (await readRenewalSettings()) ?? defaultThresholds;
}

export async function saveRenewalThresholds(thresholds: Thresholds) {
  const result = renewalThresholds.safeParse(thresholds);
  if (!result.success) throw new Error('Los umbrales de renovación no son válidos.');
  const previous = await previousFields('renewal_thresholds');
  await setAjuste('renewal_thresholds', { ...previous, ...result.data });
}

export const inactivityUnchanged = "(SELECT valor FROM ajustes WHERE clave = 'client_inactivity_params') IS ?";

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
    raw === null && params
      ? parseInactivity(await initializeSetting('client_inactivity_params', defaultInactivity))
      : params;
  if (!saved) throw new Error('No se pudieron leer los plazos de inactividad.');
  return saved;
}

export async function saveClientInactivityParams(params: InactivityInput) {
  const parsed = parseInactivity(params);
  if (!parsed) throw new Error('Los plazos de inactividad no son válidos.');
  const { mesesNuevo, diasVencimiento } = parsed;
  const previous = await previousFields('client_inactivity_params');
  await setAjuste('client_inactivity_params', {
    ...previous,
    mesesNuevo,
    diasVencimiento,
    ...(Object.hasOwn(previous, 'cliente_inactivo_meses_nuevo') && { cliente_inactivo_meses_nuevo: mesesNuevo }),
    ...(Object.hasOwn(previous, 'cliente_inactivo_dias_vencimiento') && {
      cliente_inactivo_dias_vencimiento: diasVencimiento,
    }),
  });
  return parsed;
}

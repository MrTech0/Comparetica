import {
  defaultInactivity,
  defaultThresholds,
  parseInactivity,
  parseThresholds,
  decimalDays,
  ParameterError,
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

function serializeSetting(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export async function setAjuste(clave: string, valor: unknown) {
  const db = await getDb();
  await db.execute(
    `
    INSERT INTO ajustes (clave, valor, actualizado_en)
    VALUES ($1, $2, CURRENT_TIMESTAMP)
    ON CONFLICT(clave) DO UPDATE SET
      valor = excluded.valor,
      actualizado_en = CURRENT_TIMESTAMP;
  `,
    [clave, serializeSetting(valor)],
  );
}

// Mantener las claves desconocidas al editar un grupo de parámetros.
async function previousFields(key: string) {
  const value = await getAjuste(key);
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

// Una lectura tardía puede haber visto la clave ausente antes de que el usuario guardase.
export async function insertSettingIfMissing(key: string, value: unknown) {
  const db = await getDb();
  const result = await db.execute(
    'INSERT INTO ajustes (clave, valor, actualizado_en) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(clave) DO NOTHING',
    [key, serializeSetting(value)],
  );
  return result.rowsAffected === 1;
}

function initialThresholds() {
  const previous = (key: keyof Thresholds) => {
    const raw = globalThis.localStorage?.getItem('renewal_' + key + '_days');
    if (raw == null) return defaultThresholds[key];
    return decimalDays(raw);
  };
  return { critical: previous('critical'), warning: previous('warning'), radar: previous('radar') };
}

export async function readRenewalSettings(): Promise<Thresholds | null> {
  const row = await readSetting('renewal_thresholds');
  if (row) return parseThresholds(decode(row.valor));
  const initial = parseThresholds(initialThresholds());
  if (!initial) return null;
  if (await insertSettingIfMissing('renewal_thresholds', initial)) return initial;
  return parseThresholds(await getAjuste('renewal_thresholds'));
}

export async function getRenewalThresholds(): Promise<Thresholds> {
  // El radar puede mostrarse con los valores iniciales sin sobrescribir los guardados.
  return (await readRenewalSettings()) ?? defaultThresholds;
}

export async function saveRenewalThresholds(thresholds: Thresholds) {
  const parsed = parseThresholds(thresholds);
  if (!parsed)
    throw new ParameterError('Revisa los plazos de renovación. Deben ser días enteros válidos de menor a mayor.');
  const previous = await previousFields('renewal_thresholds');
  await setAjuste('renewal_thresholds', { ...previous, ...parsed });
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
  const settings = await readInactivitySettings();
  let { params } = settings;
  if (
    settings.raw === null &&
    params &&
    !(await insertSettingIfMissing('client_inactivity_params', defaultInactivity))
  ) {
    params = parseInactivity(await getAjuste('client_inactivity_params'));
  }
  if (!params) throw new Error('No se pudieron leer los plazos de inactividad.');
  return params;
}

export async function saveClientInactivityParams(params: InactivityInput) {
  const parsed = parseInactivity(params);
  if (!parsed) throw new ParameterError('Revisa los plazos de inactividad. Usa de 1 a 24 meses y de 1 a 180 días.');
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

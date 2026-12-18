import { getDb } from './connection.ts';
import { invoke } from '../ipc.ts';
import { getAjuste, setAjuste } from './settings.ts';
import type { Company } from '../domain/company.ts';

function company(value: unknown): Company | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields: Record<string, string> = {};
  for (const [key, field] of Object.entries(value)) {
    if (typeof field === 'string' || typeof field === 'number') fields[key] = String(field);
  }
  return fields;
}

// Compatibilidad con instalaciones anteriores a la tabla de ajustes cifrada.
export async function getCompanyConfig(): Promise<Company> {
  const saved = company(await getAjuste('company_config'));
  if (saved) return saved;
  let config: Company | null = null;
  try {
    const previous = globalThis.localStorage?.getItem('company_config');
    if (previous) config = company(JSON.parse(previous));
  } catch (error) {
    console.warn('Configuración local no válida.', error);
  }
  if (!config) {
    try {
      config = company(await invoke('get_company_config'));
    } catch (error) {
      console.warn('Error al obtener la configuración de la consultora.', error);
    }
  }
  if (config && Object.keys(config).length) await setAjuste('company_config', config);
  return config ?? {};
}

export async function saveCompanyConfig(configData: Company) {
  await preserveComparisonCompanySnapshots();
  await setAjuste('company_config', configData);
}

export async function getCompanyLogo(): Promise<string | null> {
  const saved = await getAjuste('company_logo');
  if (typeof saved === 'string' && saved) return saved;
  let logo = globalThis.localStorage?.getItem('company_logo') ?? null;
  if (!logo) {
    try {
      logo = await invoke('get_company_logo');
    } catch (error) {
      console.warn('Error al obtener el logotipo.', error);
    }
  }
  if (logo) await setAjuste('company_logo', logo);
  return logo || null;
}

/**
 * Guarda el logotipo de empresa en SQLite cifrada.
 */
export async function saveCompanyLogo(logoDataUri: string) {
  await preserveComparisonCompanySnapshots();
  await setAjuste('company_logo', logoDataUri);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('company_logo', logoDataUri);
  }
}

/**
 * Elimina el logotipo de empresa.
 */
export async function deleteCompanyLogo() {
  const db = await getDb();
  await preserveComparisonCompanySnapshots();
  // Si el archivo anterior está bloqueado, conservar la copia cifrada y permitir reintentar.
  await invoke('delete_company_logo');
  await db.execute("DELETE FROM ajustes WHERE clave = 'company_logo';");
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('company_logo');
  }
}

/** Conserva la identidad de la consultora, incluido el uso del logo por defecto. */
export async function getCompanySnapshot() {
  const config = await getCompanyConfig();
  const logo = await getCompanyLogo();
  return { config, logo };
}

/**
 * Las comparativas antiguas no guardaban la identidad de la consultora.
 * Fija la disponible una sola vez antes de leer el historial o cambiarla.
 */
export async function preserveComparisonCompanySnapshots() {
  const db = await getDb();
  const missingSnapshot = `CASE WHEN json_valid(datos_cliente_json)
    THEN json_type(datos_cliente_json) = 'object'
      AND json_type(datos_cliente_json, '$.companySnapshot') IS NULL
    ELSE 0 END`;
  const pending = await db.select(`SELECT id FROM comparativas WHERE ${missingSnapshot} LIMIT 1;`);
  if (!pending.length) return;
  const snapshot = await getCompanySnapshot();
  // Una única escritura conserva los cálculos y nunca reemplaza una identidad ya fijada.
  await db.execute(
    `UPDATE comparativas
    SET datos_cliente_json = json_set(datos_cliente_json, '$.companySnapshot', json($1))
    WHERE ${missingSnapshot};`,
    [JSON.stringify(snapshot)],
  );
}

import { getDb } from './connection.ts';
import { invoke } from '../ipc.ts';
import { getAjuste, setAjuste } from './settings.js';
/**
 * Obtiene la configuración de empresa (con migración transparente desde localStorage o Rust si aún no está en SQLite).
 */
export async function getCompanyConfig() {
  let config = await getAjuste('company_config', null);
  if (!config) {
    // Intentar migrar desde localStorage si existe
    const localStr = localStorage.getItem('company_config');
    if (localStr) {
      try {
        config = JSON.parse(localStr);
        await setAjuste('company_config', config);
      } catch (e) {
        console.error('Error al migrar company_config desde localStorage:', e);
      }
    } else {
      try {
        const rustConfig = await invoke('get_company_config');
        if (rustConfig && Object.keys(rustConfig).length > 0) {
          config = rustConfig;
          await setAjuste('company_config', config);
        }
      } catch (err) {
        console.warn('Error al obtener company_config desde backend:', err);
      }
    }
  }
  return config || {};
}

/**
 * Guarda los datos de la consultora únicamente en SQLite cifrada.
 */
export async function saveCompanyConfig(configData) {
  await preserveComparisonCompanySnapshots();
  await setAjuste('company_config', configData);
}

/**
 * Obtiene el logotipo de empresa (Data URI).
 */
export async function getCompanyLogo() {
  let logo = await getAjuste('company_logo', null);
  if (!logo) {
    const localLogo = typeof localStorage !== 'undefined' ? localStorage.getItem('company_logo') : null;
    if (localLogo) {
      logo = localLogo;
      await setAjuste('company_logo', logo);
    } else {
      try {
        logo = await invoke('get_company_logo');
        if (logo) await setAjuste('company_logo', logo);
      } catch (err) {
        console.warn('Error al obtener logo desde backend:', err);
      }
    }
  }
  return logo || null;
}

/**
 * Guarda el logotipo de empresa en SQLite cifrada.
 */
export async function saveCompanyLogo(logoDataUri) {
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
  await db.execute("DELETE FROM ajustes WHERE clave = 'company_logo';");
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('company_logo');
  }
  try {
    await invoke('delete_company_logo');
  } catch (err) {
    console.warn('Error al borrar logo en backend:', err);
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

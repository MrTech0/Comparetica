import { getDb } from './connection.ts';
/**
 * Obtiene un valor de la tabla ajustes en SQLite cifrada.
 * @param {string} clave
 * @param {any} defaultValue
 * @returns {Promise<any>}
 */
export async function getAjuste(clave, defaultValue = null) {
  const db = await getDb();
  const rows = await db.select('SELECT valor FROM ajustes WHERE clave = $1 LIMIT 1;', [clave]);
  if (rows && rows.length > 0) {
    try {
      return JSON.parse(rows[0].valor);
    } catch {
      return rows[0].valor;
    }
  }
  return defaultValue;
}

/**
 * Guarda o actualiza un valor en la tabla ajustes en SQLite cifrada.
 * @param {string} clave
 * @param {any} valor
 * @returns {Promise<void>}
 */
export async function setAjuste(clave, valor) {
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

/**
 * Obtiene los umbrales de alerta de renovaciones.
 */
export async function getRenewalThresholds() {
  let thresholds = await getAjuste('renewal_thresholds', null);
  if (!thresholds) {
    const crit = parseInt(localStorage.getItem('renewal_critical_days') || '30', 10);
    const warn = parseInt(localStorage.getItem('renewal_warning_days') || '60', 10);
    const rad = parseInt(localStorage.getItem('renewal_radar_days') || '90', 10);
    thresholds = { critical: crit, warning: warn, radar: rad };
    await setAjuste('renewal_thresholds', thresholds);
  }
  return thresholds;
}

/**
 * Guarda los umbrales de alerta de renovaciones en SQLite.
 */
export async function saveRenewalThresholds(thresholds = {}) {
  await setAjuste('renewal_thresholds', thresholds);
}

/**
 * Obtiene los parámetros de inactividad de clientes (meses de cortesía y margen de vencimiento).
 * @returns {Promise<{mesesNuevo: number, diasVencimiento: number, cliente_inactivo_meses_nuevo: number, cliente_inactivo_dias_vencimiento: number}>}
 */
export async function getClientInactivityParams() {
  const params = await getAjuste('client_inactivity_params', null);
  if (params) {
    const meses =
      typeof params.mesesNuevo === 'number'
        ? params.mesesNuevo
        : typeof params.cliente_inactivo_meses_nuevo === 'number'
          ? params.cliente_inactivo_meses_nuevo
          : null;
    const dias =
      typeof params.diasVencimiento === 'number'
        ? params.diasVencimiento
        : typeof params.cliente_inactivo_dias_vencimiento === 'number'
          ? params.cliente_inactivo_dias_vencimiento
          : null;
    if (meses !== null && dias !== null) {
      return {
        mesesNuevo: meses,
        diasVencimiento: dias,
        cliente_inactivo_meses_nuevo: meses,
        cliente_inactivo_dias_vencimiento: dias,
      };
    }
  }
  const defaultParams = {
    mesesNuevo: 3,
    diasVencimiento: 30,
    cliente_inactivo_meses_nuevo: 3,
    cliente_inactivo_dias_vencimiento: 30,
  };
  await setAjuste('client_inactivity_params', { mesesNuevo: 3, diasVencimiento: 30 });
  return defaultParams;
}

/**
 * Guarda los parámetros de inactividad de clientes en SQLite.
 * @param {Object} params
 * @param {number} [params.mesesNuevo]
 * @param {number} [params.diasVencimiento]
 * @param {number} [params.cliente_inactivo_meses_nuevo]
 * @param {number} [params.cliente_inactivo_dias_vencimiento]
 * @returns {Promise<{mesesNuevo: number, diasVencimiento: number, cliente_inactivo_meses_nuevo: number, cliente_inactivo_dias_vencimiento: number}>}
 */
export async function saveClientInactivityParams(params = {}) {
  const rawMeses = params.mesesNuevo ?? params.cliente_inactivo_meses_nuevo;
  const rawDias = params.diasVencimiento ?? params.cliente_inactivo_dias_vencimiento;
  const mesesNuevo = Math.max(1, parseInt(rawMeses, 10) || 3);
  const diasVencimiento = Math.max(1, parseInt(rawDias, 10) || 30);
  const cleanParams = {
    mesesNuevo,
    diasVencimiento,
    cliente_inactivo_meses_nuevo: mesesNuevo,
    cliente_inactivo_dias_vencimiento: diasVencimiento,
  };
  await setAjuste('client_inactivity_params', { mesesNuevo, diasVencimiento });
  return cleanParams;
}

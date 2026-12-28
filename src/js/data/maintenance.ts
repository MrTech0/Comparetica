import { comparisonOwner } from './comparison_owner.ts';
import { acceptedCutoff, comparisonEpoch } from './comparison_dates.ts';
import { removableProposal } from './comparison_states.ts';
import { blockAbsentOrExpired, contractsExpired } from './client_deletion.ts';
import { getDb } from './connection.ts';
import { inactivityUnchanged, readInactivitySettings } from './settings.ts';

// El esquema nativo crea las tablas con AUTOINCREMENT, incluida sqlite_sequence.
export async function clearAllTables() {
  const db = await getDb();
  await db.executeBatch([
    { query: 'DELETE FROM comparativas;', params: [] },
    { query: 'DELETE FROM clientes;', params: [] },
    { query: 'DELETE FROM tarifas_luz;', params: [] },
    { query: 'DELETE FROM tarifas_gas;', params: [] },
    { query: 'DELETE FROM comercializadoras;', params: [] },
    { query: 'DELETE FROM sqlite_sequence;', params: [] },
  ]);
}

// Conservar los plazos del historial y evaluar los clientes huérfanos dentro de la misma transacción.
export async function purgeOldData() {
  const db = await getDb();
  const { raw, params } = await readInactivitySettings();
  if (!params) return;
  const margin = '-' + params.diasVencimiento + ' days';
  await db.executeBatch([
    {
      query: `DELETE FROM comparativas
      WHERE ${removableProposal}
        AND ${comparisonEpoch} < unixepoch('now', '-365 days')
        AND ${inactivityUnchanged};`,
      params: [raw],
    },
    {
      query: `DELETE FROM comparativas
      WHERE estado = 'Aceptada'
        AND ${comparisonEpoch} < ${acceptedCutoff}
        AND ${inactivityUnchanged};`,
      params: [raw],
    },
    {
      // El borrado en cascada solo es seguro si todos los contratos han superado el margen.
      query: `DELETE FROM clientes
      WHERE datetime(creado_en) < datetime('now', '-365 days')
        AND date(creado_en, '+0 days') = substr(creado_en, 1, 10)
        AND ${inactivityUnchanged}
        AND ${blockAbsentOrExpired}
        AND ${contractsExpired}
        AND id NOT IN (SELECT cliente_id FROM resguardos_comparativas)
        AND id NOT IN (
          SELECT titular FROM (SELECT ${comparisonOwner} AS titular FROM comparativas) WHERE titular IS NOT NULL
        );`,
      params: [raw, margin],
    },
  ]);
}

export async function getSqliteVersion() {
  const db = await getDb();
  try {
    const rows = await db.select('SELECT sqlite_version() as version;');
    return String(rows[0].version);
  } catch (err) {
    console.error(err);
    return 'Desconocida';
  }
}

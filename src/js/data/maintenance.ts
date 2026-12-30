import { comparisonOwner } from './comparison_owner.ts';
import { blockAbsentOrExpired, proposalEpoch, verifiedOwner } from './comparison_retention.ts';
import { contractsExpired } from './client_deletion.ts';
import { getDb } from './connection.ts';
import { inactivityUnchanged, readInactivitySettings } from './settings.ts';

// Solo se purgan propuestas verificadas. Evaluar las fichas sin historial en la misma transacción.
export async function purgeOldData() {
  const db = await getDb();
  const { raw, params } = await readInactivitySettings();
  if (!params) return;
  const margin = '-' + params.diasVencimiento + ' days';
  await db.executeBatch([
    {
      query: `DELETE FROM comparativas
      WHERE ${proposalEpoch} < unixepoch('now', '-365 days')
        AND ${verifiedOwner}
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

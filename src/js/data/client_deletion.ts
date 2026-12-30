import { comparisonOwner } from './comparison_owner.ts';
import { comparisonEpoch } from './comparison_dates.ts';
import { blockAbsentOrExpired, hasSafeguard, proposalEpoch } from './comparison_retention.ts';
import { removableProposal, unknownComparisonStatus } from './comparison_states.ts';
import { getDb } from './connection.ts';
import { contractPastMargin } from './contract_dates.ts';
import { inactivityUnchanged, readInactivitySettings } from './settings.ts';

export const contractsExpired = `NOT EXISTS (
  SELECT 1 FROM renovaciones r
  WHERE r.cliente_id = clientes.id AND NOT (${contractPastMargin})
)`;

// Incluir estado y fechas para detectar también cambios sin sustitución de la fila.
const proposalSnapshot = 'json_array(rowid,estado,fecha,estado_cambiado_en)';

// Comparar las listas ordenadas de nuevo en el DELETE tras cerrar el diálogo.
const review = `WITH historial AS MATERIALIZED (
  SELECT rowid AS clave, estado, ${proposalSnapshot} AS propuesta, ${comparisonEpoch} AS instante,
    ${proposalEpoch} AS inicio, ${hasSafeguard} AS resguardo
  FROM comparativas WHERE ${comparisonOwner} = ?
)
SELECT id, nombre_empresa, cif,
  (SELECT json_group_array(rowid ORDER BY rowid) FROM puntos_suministro WHERE cliente_id=clientes.id) AS puntos,
  (SELECT json_group_array(rowid ORDER BY rowid) FROM renovaciones WHERE cliente_id=clientes.id) AS contratos,
  (SELECT json_group_array(json(propuesta) ORDER BY clave)
    FROM historial WHERE ${removableProposal}) AS propuestas,
  EXISTS (SELECT 1 FROM historial WHERE estado='Rechazada') AS requiere_confirmacion,
  CASE
    WHEN EXISTS (SELECT 1 FROM resguardos_comparativas WHERE cliente_id=clientes.id)
      OR EXISTS (SELECT 1 FROM historial WHERE resguardo) THEN 'titular'
    WHEN EXISTS (SELECT 1 FROM historial WHERE instante IS NULL) THEN 'fecha'
    WHEN EXISTS (SELECT 1 FROM historial WHERE estado='Aceptada') THEN 'aceptada'
    WHEN EXISTS (SELECT 1 FROM historial WHERE ${unknownComparisonStatus}) THEN 'estado'
    WHEN EXISTS (SELECT 1 FROM historial WHERE inicio IS NULL OR inicio > unixepoch('now','subsec')) THEN 'fecha'
    WHEN NOT (${blockAbsentOrExpired}) THEN 'bloqueo'
    WHEN NOT (${contractsExpired}) THEN 'contrato'
    WHEN NOT (${inactivityUnchanged}) THEN 'plazos'
  END AS motivo
FROM clientes WHERE id = ?`;

const changed = 'Los datos han cambiado. Revisa la ficha antes de volver a intentarlo.';
const reasons = new Map([
  ['titular', 'No se puede confirmar la titularidad de una comparativa anterior.'],
  ['fecha', 'Revisa la fecha, el estado del contrato y el cobro de las comparativas vinculadas.'],
  ['aceptada', 'OBLIGACION_LEGAL_RETENCION'],
  ['estado', 'Hay una comparativa con estado desconocido.'],
  ['bloqueo', 'Hay un bloqueo activo o no se puede comprobar el estado de la ficha.'],
  ['contrato', 'Hay contratos vigentes, con fechas dudosas o dentro del margen de inactividad.'],
  ['plazos', changed],
]);

interface DeletionSummary {
  nombre_empresa: string;
  cif: string;
  puntos: number;
  contratos: number;
  propuestas: number;
}

export async function deleteCliente(id: number, confirmDeletion?: (summary: DeletionSummary) => Promise<boolean>) {
  const db = await getDb();
  const { raw, params } = await readInactivitySettings();
  // Con un ajuste ilegible, el margen nulo impide acreditar el vencimiento de cualquier contrato.
  const margin = params ? '-' + params.diasVencimiento + ' days' : null;
  const values = [id, margin, raw, id];
  const [row] = await db.select(
    `SELECT *, json_array_length(puntos) AS n_puntos,
    json_array_length(contratos) AS n_contratos, json_array_length(propuestas) AS n_propuestas
    FROM (${review})`,
    values,
  );
  if (!row) throw new Error('Cliente no encontrado.');
  if (row.motivo === 'contrato' && !params)
    throw new Error('Revisa los plazos de inactividad antes de eliminar contratos.');
  if (row.motivo !== null) throw new Error(reasons.get(String(row.motivo)) ?? changed);
  if (row.requiere_confirmacion && !confirmDeletion)
    throw new Error('Confirma que no hay obligaciones de conservación ni bloqueo pendientes.');
  const count = Number(row.n_propuestas);
  if (
    confirmDeletion &&
    !(await confirmDeletion({
      nombre_empresa: String(row.nombre_empresa),
      cif: String(row.cif),
      puntos: Number(row.n_puntos),
      contratos: Number(row.n_contratos),
      propuestas: count,
    }))
  )
    return false;

  try {
    await db.executeBatch([
      {
        query: `DELETE FROM clientes WHERE id IN (
          SELECT id FROM (${review}) WHERE motivo IS NULL AND nombre_empresa IS ? AND cif IS ?
            AND puntos=? AND contratos=? AND propuestas=?
        )`,
        params: [...values, row.nombre_empresa, row.cif, row.puntos, row.contratos, row.propuestas],
        expected_rows: 1,
      },
      {
        query: `WITH revisadas AS MATERIALIZED (SELECT value FROM json_each(?))
          DELETE FROM comparativas
          WHERE rowid IN (SELECT json_extract(value,'$[0]') FROM revisadas)
          AND ${proposalSnapshot} IN (SELECT value FROM revisadas)
          AND ${comparisonOwner}=? AND NOT ${hasSafeguard} AND ${proposalEpoch} <= unixepoch('now','subsec')`,
        params: [row.propuestas, id],
        expected_rows: count,
      },
    ]);
    return true;
  } catch (error) {
    if ((error instanceof Error ? error.message : error) === 'DB_UNEXPECTED_ROWS') throw new Error(changed);
    throw error;
  }
}

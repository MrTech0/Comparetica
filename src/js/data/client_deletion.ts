import { comparisonOwner } from './comparison_owner.ts';
import { acceptedCutoff, comparisonEpoch } from './comparison_dates.ts';
import { getDb } from './connection.ts';
import { contractPastMargin } from './contract_dates.ts';
import { inactivityUnchanged, readInactivitySettings } from './settings.ts';

// La purga y el borrado manual comparten los límites. Una fecha ilegible no acredita el fin del bloqueo.
export const blockAbsentOrExpired = `(
  (estado IS NULL OR estado IN ('activo','inactivo','bloqueado')) AND (
    (estado IS NOT 'bloqueado' AND bloqueado_en IS NULL AND bloqueado_hasta IS NULL)
    OR (
      bloqueado_hasta >= '0001-01-01' AND bloqueado_hasta = date(bloqueado_hasta, '+0 days')
      AND bloqueado_hasta < date('now', 'localtime')
      AND (bloqueado_en IS NULL OR (
        bloqueado_en >= '0001-01-01' AND date(bloqueado_en, '+0 days') = substr(bloqueado_en, 1, 10)
        AND date(bloqueado_en) <= bloqueado_hasta
      ))
    )
  )
) IS TRUE`;

export const contractsExpired = `NOT EXISTS (
  SELECT 1 FROM renovaciones r
  WHERE r.cliente_id = clientes.id AND NOT (${contractPastMargin})
)`;

export const removableProposal = "(estado IN ('Pendiente de aceptación','Rechazada') OR estado IS NULL)";

// rowid es el id entero de cada tabla. Comparar las listas ordenadas detecta sustituciones
// aunque no cambie el total. La consulta se repite en el DELETE tras cerrar el diálogo.
const review = `WITH historial AS MATERIALIZED (
  SELECT rowid AS clave, estado, ${comparisonEpoch} AS instante
  FROM comparativas WHERE ${comparisonOwner} = ?
)
SELECT id, nombre_empresa, cif,
  (SELECT json_group_array(rowid ORDER BY rowid) FROM puntos_suministro WHERE cliente_id=clientes.id) AS puntos,
  (SELECT json_group_array(rowid ORDER BY rowid) FROM renovaciones WHERE cliente_id=clientes.id) AS contratos,
  (SELECT json_group_array(clave ORDER BY clave) FROM historial WHERE ${removableProposal}) AS propuestas,
  CASE
    WHEN EXISTS (SELECT 1 FROM resguardos_comparativas WHERE cliente_id=clientes.id) THEN 'titular'
    WHEN EXISTS (SELECT 1 FROM historial WHERE instante IS NULL) THEN 'fecha'
    WHEN EXISTS (SELECT 1 FROM historial WHERE estado='Aceptada' AND instante >= ${acceptedCutoff}) THEN 'aceptada'
    WHEN EXISTS (SELECT 1 FROM historial WHERE estado <> 'Aceptada' AND NOT ${removableProposal}) THEN 'estado'
    WHEN NOT (${blockAbsentOrExpired}) THEN 'bloqueo'
    WHEN NOT (${contractsExpired}) THEN 'contrato'
    WHEN NOT (${inactivityUnchanged}) THEN 'plazos'
  END AS motivo
FROM clientes WHERE id = ?`;

const changed = 'Los datos han cambiado. Revisa la ficha antes de volver a intentarlo.';
const reasons = new Map([
  ['titular', 'No se puede confirmar la titularidad de una comparativa anterior.'],
  ['fecha', 'No se puede verificar la fecha de una comparativa vinculada.'],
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
        query: `DELETE FROM comparativas WHERE rowid IN (SELECT value FROM json_each(?))
          AND ${removableProposal} AND ${comparisonOwner}=? AND ${comparisonEpoch} IS NOT NULL`,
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

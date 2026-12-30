import { comparisonEpoch, decisionEpoch } from './comparison_dates.ts';
import { comparisonOwner } from './comparison_owner.ts';
import { pendingProposal } from './comparison_states.ts';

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

// Una fecha de rechazo ausente, imposible o anterior a la emisión no se sustituye por la de emisión.
// NULL también protege las aceptadas, los estados desconocidos y los indicios de contrato o cobro.
export const proposalEpoch = `CASE
  WHEN COALESCE(estado_contrato,'Pendiente') <> 'Pendiente'
    OR COALESCE(estado_cobro,'Pendiente') <> 'Pendiente' OR fecha_cobro IS NOT NULL THEN NULL
  WHEN ${pendingProposal} AND estado_cambiado_en IS NULL THEN ${comparisonEpoch}
  WHEN estado='Rechazada' AND ${decisionEpoch} >= ${comparisonEpoch} THEN ${decisionEpoch}
END`;

// Un resguardo puede proteger varias fichas. El DELETE de la comparativa lo eliminaría en cascada.
export const hasSafeguard = `EXISTS (
  SELECT 1 FROM resguardos_comparativas WHERE comparativa_id=comparativas.rowid
)`;

export const verifiedOwner = `NOT ${hasSafeguard} AND EXISTS (
  SELECT 1 FROM clientes WHERE clientes.id=${comparisonOwner} AND ${blockAbsentOrExpired}
)`;

// Seis años desde la emisión solo activa el aviso de revisión. No demuestra el fin de una obligación.
export const retentionReview = `CASE
  WHEN estado='Aceptada' THEN COALESCE(${comparisonEpoch} <= unixepoch('now','-6 years'), 1)
  ELSE COALESCE(${proposalEpoch} > unixepoch('now','subsec'), 1)
END OR ${hasSafeguard}`;

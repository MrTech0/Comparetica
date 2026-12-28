// Condiciones sobre la fila de comparativas. Solo el NULL antiguo equivale a pendiente.
// No normalizar texto desconocido ni deducir que una propuesta es eliminable por no estar aceptada.
export const pendingProposal = "(estado IS NULL OR estado = 'Pendiente de aceptación')";
export const removableProposal = `(${pendingProposal} OR estado = 'Rechazada')`;
export const unknownComparisonStatus = `(estado <> 'Aceptada' AND NOT ${removableProposal})`;

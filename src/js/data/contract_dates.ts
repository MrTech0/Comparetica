// Predicado compartido de revisión, purga y borrado manual. El parámetro es el margen negativo
// en días. El CSV admite la firma vacía. Una fecha dudosa nunca acredita el vencimiento.
export const contractPastMargin = `(
  r.fecha_vencimiento >= '0001-01-01' AND r.fecha_vencimiento = date(r.fecha_vencimiento, '+0 days')
  AND r.fecha_vencimiento < date('now', 'localtime', ?)
  AND (r.fecha_firma = '' OR (
    r.fecha_firma >= '0001-01-01' AND r.fecha_firma = date(r.fecha_firma, '+0 days') AND r.fecha_firma <= r.fecha_vencimiento
  ))
) IS TRUE`;

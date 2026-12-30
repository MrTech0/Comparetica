// Instante UTC en segundos o NULL si no se puede acreditar la antigüedad.
// Comparar con el valor normalizado evita que SQLite convierta el 31 de febrero en marzo.
// Sin hora, tomar el último segundo del día para no adelantar ningún vencimiento.
function epoch(field: 'fecha' | 'estado_cambiado_en') {
  return `CASE
    WHEN typeof(${field}) <> 'text' OR ${field} < '0001-01-01' THEN NULL
    WHEN ${field} = datetime(${field}, '+0 seconds') THEN unixepoch(${field})
    WHEN ${field} = date(${field}, '+0 days') THEN unixepoch(${field}, '+86399 seconds')
    WHEN ${field} = strftime('%Y-%m-%dT%H:%M:%SZ', ${field}, '+0 seconds')
      OR ${field} = strftime('%Y-%m-%dT%H:%M:%fZ', ${field}, '+0 seconds') THEN unixepoch(${field}, 'subsec')
  END`;
}

export const comparisonEpoch = epoch('fecha');
export const decisionEpoch = epoch('estado_cambiado_en');

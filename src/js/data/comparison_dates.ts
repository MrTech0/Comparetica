// Instante UTC en segundos o NULL si no se puede acreditar la antigüedad.
// Comparar con el valor normalizado evita que SQLite convierta el 31 de febrero en marzo.
// Sin hora, tomar el último segundo del día para no adelantar ningún vencimiento.
export const comparisonEpoch = `CASE
  WHEN typeof(fecha) <> 'text' OR fecha < '0001-01-01' THEN NULL
  WHEN fecha = datetime(fecha, '+0 seconds') THEN unixepoch(fecha)
  WHEN fecha = date(fecha, '+0 days') THEN unixepoch(fecha, '+86399 seconds')
  WHEN fecha = strftime('%Y-%m-%dT%H:%M:%SZ', fecha, '+0 seconds')
    OR fecha = strftime('%Y-%m-%dT%H:%M:%fZ', fecha, '+0 seconds') THEN unixepoch(fecha)
END`;

export const acceptedCutoff = "unixepoch('now', '-6 years')";

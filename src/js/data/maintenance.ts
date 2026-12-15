import { getDb } from './connection.ts';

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
  await db.executeBatch([
    {
      query: `DELETE FROM comparativas
      WHERE (estado = 'Pendiente de aceptación' OR estado = 'Rechazada' OR estado IS NULL)
        AND fecha < datetime('now', '-365 days');`,
      params: [],
    },
    {
      query: `DELETE FROM comparativas
      WHERE estado = 'Aceptada'
        AND fecha < datetime('now', '-6 years');`,
      params: [],
    },
    {
      query: `DELETE FROM clientes
      WHERE creado_en < datetime('now', '-365 days')
        AND nombre_empresa NOT IN (SELECT DISTINCT cliente_nombre FROM comparativas)
        AND id NOT IN (
          SELECT DISTINCT json_extract(datos_cliente_json, '$.clientId') FROM comparativas
          WHERE CASE WHEN json_valid(datos_cliente_json)
            THEN json_type(datos_cliente_json, '$.clientId') = 'integer' ELSE 0 END
        );`,
      params: [],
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

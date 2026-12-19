import { getDb } from './connection.ts';
import { readInactivitySettings } from './settings.ts';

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
  const margin = params ? '-' + params.diasVencimiento + ' days' : null;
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
      // El borrado en cascada solo es seguro si todos los contratos han superado el margen.
      // '+0 days' normaliza fechas imposibles. IS NOT TRUE protege también los valores NULL.
      query: `DELETE FROM clientes
      WHERE datetime(creado_en) < datetime('now', '-365 days')
        AND date(creado_en, '+0 days') = substr(creado_en, 1, 10)
        AND (SELECT valor FROM ajustes WHERE clave = 'client_inactivity_params') IS ?
        AND (
          (estado IS NOT 'bloqueado' AND bloqueado_en IS NULL AND bloqueado_hasta IS NULL)
          OR (
            bloqueado_hasta = date(bloqueado_hasta, '+0 days')
            AND bloqueado_hasta < date('now', 'localtime')
            AND (bloqueado_en IS NULL OR (
              date(bloqueado_en, '+0 days') = substr(bloqueado_en, 1, 10)
              AND date(bloqueado_en) <= bloqueado_hasta
            ))
          )
        )
        AND NOT EXISTS (
          SELECT 1 FROM renovaciones r
          WHERE r.cliente_id = clientes.id AND (
            r.fecha_vencimiento = date(r.fecha_vencimiento, '+0 days')
            AND r.fecha_vencimiento < date('now', 'localtime', ?)
            AND (r.fecha_firma = '' OR (
              r.fecha_firma = date(r.fecha_firma, '+0 days') AND r.fecha_firma <= r.fecha_vencimiento
            ))
          ) IS NOT TRUE
        )
        AND nombre_empresa NOT IN (SELECT DISTINCT cliente_nombre FROM comparativas)
        AND id NOT IN (
          SELECT DISTINCT json_extract(datos_cliente_json, '$.clientId') FROM comparativas
          WHERE CASE WHEN json_valid(datos_cliente_json)
            THEN json_type(datos_cliente_json, '$.clientId') = 'integer' ELSE 0 END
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

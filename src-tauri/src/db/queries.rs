use super::{
    client_import, storage::deserialize_into_conn, ClienteImportRow, DbState, RenovacionImportRow,
    SqlStatement,
};
use base64::{engine::general_purpose, Engine as _};
use rusqlite::Connection;
use serde_json::{Map, Value};

// El mismo criterio que client_access.ts. Una fecha vencida no reactiva una ficha.
pub(super) const ORDINARY_CLIENT: &str = "COALESCE(estado,'activo') IN ('activo','inactivo')
    AND bloqueado_en IS NULL AND bloqueado_hasta IS NULL";

impl DbState {
    pub(crate) fn check_report_access(
        &self,
        comparison_id: i64,
        client_id: i64,
        recipient: Option<&str>,
    ) -> Result<(), String> {
        let denied = "La comparativa ya no está disponible para esta operación.";
        let conn = self.conn.as_ref().ok_or(denied)?;
        let sql = format!("SELECT EXISTS (
            SELECT 1 FROM comparativas h JOIN (SELECT id,email FROM clientes WHERE {ORDINARY_CLIENT}) c
            ON c.id=?2 AND c.id BETWEEN 1 AND 9007199254740991
            WHERE h.id=?1 AND CASE WHEN json_valid(h.datos_cliente_json) THEN
                json_type(h.datos_cliente_json,'$.clientId')='integer'
                AND json_extract(h.datos_cliente_json,'$.clientId')=c.id END
            AND NOT EXISTS (SELECT 1 FROM resguardos_comparativas WHERE comparativa_id=h.id)
            AND (?3 IS NULL OR (trim(c.email)=?3 AND ?3<>'')))");
        let allowed: bool = conn
            .query_row(
                &sql,
                rusqlite::params![comparison_id, client_id, recipient],
                |row| row.get(0),
            )
            .map_err(|_| denied)?;
        if !allowed {
            return Err(denied.into());
        }
        Ok(())
    }

    pub fn select(&self, query: &str, params: Vec<Value>) -> Result<Vec<Value>, String> {
        let conn = self.conn.as_ref().ok_or_else(|| {
            "La base de datos está bloqueada. Por favor, introduce tu contraseña.".to_string()
        })?;

        let mut stmt = conn.prepare(query).map_err(|e| e.to_string())?;
        if !stmt.readonly() {
            return Err("La consulta debe ser de solo lectura.".into());
        }
        let col_names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();

        let rusqlite_params = params_to_rusqlite(&params);
        let param_refs: Vec<&dyn rusqlite::ToSql> =
            rusqlite_params.iter().map(|p| p.as_ref()).collect();

        let mut rows = stmt
            .query(param_refs.as_slice())
            .map_err(|e| e.to_string())?;
        let mut results = Vec::new();

        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let mut map = Map::new();
            for (idx, name) in col_names.iter().enumerate() {
                let val: Value = match row.get_ref(idx).map_err(|e| e.to_string())? {
                    rusqlite::types::ValueRef::Null => Value::Null,
                    rusqlite::types::ValueRef::Integer(i) => {
                        Value::Number(serde_json::Number::from(i))
                    }
                    rusqlite::types::ValueRef::Real(f) => serde_json::Number::from_f64(f)
                        .map(Value::Number)
                        .unwrap_or(Value::Null),
                    rusqlite::types::ValueRef::Text(t) => {
                        Value::String(String::from_utf8_lossy(t).to_string())
                    }
                    rusqlite::types::ValueRef::Blob(b) => {
                        Value::String(general_purpose::STANDARD.encode(b))
                    }
                };
                map.insert(name.clone(), val);
            }
            results.push(Value::Object(map));
        }

        Ok(results)
    }

    // SQLite trabaja en memoria. Un COMMIT no garantiza que el archivo cifrado se haya
    // sustituido. Mantener la conexión anterior hasta que ambas operaciones terminen
    // permite reintentar incluso cuando el disco ya no está disponible.
    fn write<T>(
        &mut self,
        operation: impl FnOnce(&rusqlite::Transaction<'_>) -> Result<T, String>,
    ) -> Result<T, String> {
        let (Some(active), Some(key)) = (&mut self.conn, self.mdk) else {
            return Err(
                "La base de datos está bloqueada. Por favor, introduce tu contraseña.".to_string(),
            );
        };
        let mut connection = Connection::open_in_memory().map_err(|e| e.to_string())?;
        {
            let bytes = active.serialize("main").map_err(|e| e.to_string())?;
            deserialize_into_conn(&mut connection, &bytes)?;
        }
        connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(|e| e.to_string())?;
        let tx = connection.transaction().map_err(|e| e.to_string())?;
        let result = operation(&tx)?;
        tx.commit()
            .map_err(|e| format!("Error al confirmar transacción SQLite: {e}"))?;
        let mut candidate = Self {
            conn: Some(connection),
            mdk: Some(key),
            app_data_dir: self.app_data_dir.clone(),
        };
        candidate.persist_db()?;
        *self = candidate;
        Ok(result)
    }

    pub fn execute(&mut self, query: &str, params: Vec<Value>) -> Result<Value, String> {
        self.write(|tx| {
            let rows = execute_statement(tx, query, &params)?;
            Ok(serde_json::json!({"rowsAffected": rows, "lastInsertId": tx.last_insert_rowid()}))
        })
    }

    pub fn execute_batch(&mut self, statements: Vec<SqlStatement>) -> Result<(), String> {
        self.write(|tx| {
            for statement in statements {
                let rows = execute_statement(tx, &statement.query, &statement.params)?;
                // SQLite cuenta filas directas, sin incluir las eliminadas en cascada.
                if statement
                    .expected_rows
                    .is_some_and(|expected| rows != expected)
                {
                    return Err("DB_UNEXPECTED_ROWS".into());
                }
            }
            Ok(())
        })
    }

    pub fn import_clientes_batch(
        &mut self,
        rows: Vec<ClienteImportRow>,
        update_existing: bool,
    ) -> Result<(usize, usize, usize), String> {
        self.write(|tx| client_import::import(tx, rows, update_existing))
    }

    pub fn import_renovaciones_batch(
        &mut self,
        rows: Vec<RenovacionImportRow>,
    ) -> Result<usize, String> {
        self.write(|tx| {
            let mut count = 0;
            let mut insert_stmt = tx
                .prepare(
                    &format!("INSERT INTO renovaciones (
                    cliente_id, tipo_energia, cups, comercializadora_actual, tarifa_actual,
                    fecha_firma, duracion_meses, fecha_vencimiento, notas
                 ) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9 FROM clientes WHERE id=?1 AND {ORDINARY_CLIENT}"),
                )
                .map_err(|e| e.to_string())?;

            for row in rows {
                let tipo = row.tipo_energia.as_deref().unwrap_or("Luz");
                let comercializadora = row
                    .comercializadora_actual
                    .as_deref()
                    .unwrap_or("Importado CSV");
                let tarifa = row.tarifa_actual.as_deref().unwrap_or("Tarifa CSV");
                let duracion = row.duracion_meses.unwrap_or(12);
                let notas = row
                    .notas
                    .as_deref()
                    .unwrap_or("Importado automáticamente desde CSV");

                let inserted=insert_stmt
                    .execute(rusqlite::params![
                        row.cliente_id,
                        tipo,
                        row.cups.as_deref().map(str::trim),
                        comercializadora,
                        tarifa,
                        row.fecha_firma.trim(),
                        duracion,
                        row.fecha_vencimiento.trim(),
                        notas
                    ])
                    .map_err(|e| e.to_string())?;

                if inserted!=1 {return Err("No se pudo verificar una de las fichas. Se ha cancelado la importación.".into())}
                count += 1;
            }
            Ok(count)
        })
    }
}

fn execute_statement(conn: &Connection, query: &str, params: &[Value]) -> Result<usize, String> {
    let rusqlite_params = params_to_rusqlite(params);
    let param_refs: Vec<&dyn rusqlite::ToSql> =
        rusqlite_params.iter().map(|p| p.as_ref()).collect();

    conn.execute(query, param_refs.as_slice())
        .map_err(|e| e.to_string())
}

fn params_to_rusqlite(params: &[Value]) -> Vec<Box<dyn rusqlite::ToSql>> {
    params
        .iter()
        .map(|v| -> Box<dyn rusqlite::ToSql> {
            match v {
                Value::Null => Box::new(rusqlite::types::Null),
                Value::Bool(b) => Box::new(*b),
                Value::Number(n) => {
                    if let Some(i) = n.as_i64() {
                        Box::new(i)
                    } else if let Some(f) = n.as_f64() {
                        Box::new(f)
                    } else {
                        Box::new(n.to_string())
                    }
                }
                Value::String(s) => Box::new(s.clone()),
                _ => Box::new(v.to_string()),
            }
        })
        .collect()
}

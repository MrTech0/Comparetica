//! Las filas aceptadas de un archivo comparten la transacción y la persistencia cifrada.
use super::ClienteImportRow;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;

fn clean(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|s| !s.is_empty())
}

fn document(value: &str) -> String {
    value
        .chars()
        .filter(|ch| *ch != '-' && !ch.is_whitespace())
        .collect::<String>()
        .to_uppercase()
}

struct Client {
    id: i64,
    blocked: bool,
    cups: Option<String>,
}

// None indica que dos fichas antiguas comparten la misma clave normalizada.
fn index<T>(
    db: &Connection,
    sql: &str,
    read: impl Fn(&rusqlite::Row<'_>) -> rusqlite::Result<(String, T)>,
) -> rusqlite::Result<HashMap<String, Option<T>>> {
    let mut result = HashMap::new();
    for row in db.prepare(sql)?.query_map([], read)? {
        let (key, value) = row?;
        result
            .entry(key)
            .and_modify(|entry| *entry = None)
            .or_insert(Some(value));
    }
    Ok(result)
}

struct Agents {
    names: HashMap<String, Option<i64>>,
    default: Option<i64>,
}

impl Agents {
    fn load(db: &Connection) -> rusqlite::Result<Self> {
        let names = index(db, "SELECT nombre,id FROM agentes", |r| {
            Ok((r.get::<_, String>(0)?.trim().to_lowercase(), r.get(1)?))
        })?;
        let default = db
            .query_row(
                "SELECT id FROM agentes WHERE activo = 1 ORDER BY nombre,id LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(Self { names, default })
    }

    fn resolve(
        &mut self,
        db: &Connection,
        row: &ClienteImportRow,
        new: bool,
    ) -> Result<Option<i64>, String> {
        let Some(name) = clean(row.agente_nombre.as_deref()) else {
            return Ok(row.agente_id.or(if new { self.default } else { None }));
        };
        let key = name.to_lowercase();
        match self.names.get(&key) {
            Some(Some(id)) => Ok(Some(*id)),
            Some(None) => {
                Err("Hay varios agentes con el mismo nombre. Revisa la columna de agente.".into())
            }
            None => {
                db.execute("INSERT INTO agentes (nombre,activo) VALUES (?,1)", [name])
                    .map_err(|e| e.to_string())?;
                let id = db.last_insert_rowid();
                self.names.insert(key, Some(id));
                self.default.get_or_insert(id);
                Ok(Some(id))
            }
        }
    }
}

fn save_supply(
    db: &Connection,
    id: i64,
    cups: &str,
    energy: Option<&str>,
) -> Result<String, String> {
    if !cups.is_empty() {
        let saved: Option<String> = db
            .prepare_cached(
                "SELECT COALESCE(tipo_energia,'LUZ') FROM puntos_suministro
                WHERE cliente_id=? AND upper(trim(cups))=? LIMIT 1",
            )
            .and_then(|mut s| s.query_row(params![id, cups], |r| r.get(0)).optional())
            .map_err(|e| e.to_string())?;
        if let Some(value) = saved {
            if energy.is_some_and(|kind| !value.eq_ignore_ascii_case(kind)) {
                return Err("El tipo de suministro no coincide con el CUPS registrado.".into());
            }
            return Ok(value);
        }
        db.prepare_cached(
            "INSERT INTO puntos_suministro(cliente_id,cups,direccion_alias,tipo_energia)
            VALUES (?,?,'Principal',?)",
        )
        .and_then(|mut s| s.execute(params![id, cups, energy.unwrap_or("LUZ")]))
        .map_err(|e| e.to_string())?;
    }
    Ok(energy.unwrap_or("LUZ").to_string())
}

fn save_renewal(
    db: &Connection,
    row: &ClienteImportRow,
    id: i64,
    cups: &str,
    energy: &str,
) -> Result<(), String> {
    let (start, end) = match (row.fecha_firma.as_deref(), row.fecha_vencimiento.as_deref()) {
        (None, None) => return Ok(()),
        (Some(start), Some(end)) => (start, end),
        _ => return Err("Faltan fechas del contrato.".into()),
    };
    let kind = if energy.eq_ignore_ascii_case("gas") {
        "Gas"
    } else {
        "Luz"
    };
    db.prepare_cached(
       "INSERT INTO renovaciones (cliente_id,tipo_energia,cups,comercializadora_actual,
         tarifa_actual,fecha_firma,duracion_meses,fecha_vencimiento,notas)
        SELECT ?1,?2,?3,'Importado CSV','Tarifa CSV',?4,12,?5,'Importado automáticamente desde CSV'
        WHERE NOT EXISTS (SELECT 1 FROM renovaciones WHERE cliente_id=?1 AND upper(tipo_energia)=upper(?2)
        AND upper(trim(COALESCE(cups,'')))=?3 AND fecha_firma=?4 AND fecha_vencimiento=?5)",
      )
        .and_then(|mut s|s.execute(params![id,kind,cups,start,end])).map_err(|e|e.to_string())?;
    Ok(())
}

pub(super) fn import(
    db: &Connection,
    rows: Vec<ClienteImportRow>,
    update_existing: bool,
) -> Result<(usize, usize, usize), String> {
    let query = format!(
        "SELECT cif,id,NOT ({}) AS restricted,cups FROM clientes",
        super::queries::ORDINARY_CLIENT
    );
    let mut clients = index(db, &query, |r| {
        Ok((
            document(&r.get::<_, String>(0)?),
            Client {
                id: r.get(1)?,
                blocked: r.get(2)?,
                cups: r.get(3)?,
            },
        ))
    })
    .map_err(|e| e.to_string())?;
    let mut agents = Agents::load(db).map_err(|e| e.to_string())?;
    let mut insert = db
        .prepare(
            "INSERT INTO clientes (nombre_empresa,cif,representante,cups,email,agente_id)
       VALUES (?,?,?,?,?,?)",
        )
        .map_err(|e| e.to_string())?;
    let mut update = db
        .prepare(
            "UPDATE clientes SET nombre_empresa=?, representante=COALESCE(?,representante),
          cups=COALESCE(?,cups), email=COALESCE(?,email), agente_id=COALESCE(?,agente_id)
        WHERE id=?",
        )
        .map_err(|e| e.to_string())?;
    let (mut added, mut updated, mut skipped) = (0, 0, 0);
    for (i, row) in rows.into_iter().enumerate() {
        let cif = document(&row.cif);
        let name = row.nombre_empresa.trim();
        let existing = clients.get(&cif);
        if cif.is_empty()
            || name.is_empty()
            || (existing.is_some() && !update_existing)
            || matches!(existing, Some(Some(c)) if c.blocked)
        {
            skipped += 1;
            continue;
        }
        if matches!(existing, Some(None)) {
            return Err(format!(
                "Registro {}. Hay varias fichas para el mismo CIF/DNI.",
                i + 1
            ));
        }
        let agent = agents
            .resolve(db, &row, existing.is_none())
            .map_err(|e| format!("Registro {}. {e}", i + 1))?;
        let cups = clean(row.cups.as_deref()).map(|s| s.to_uppercase());
        let rep = clean(row.representante.as_deref());
        let email = clean(row.email.as_deref());
        let id = if let Some(Some(client)) = existing {
            update
                .execute(params![name, rep, cups, email, agent, client.id])
                .map_err(|e| e.to_string())?;
            updated += 1;
            client.id
        } else {
            insert
                .execute(params![name, cif, rep, cups, email, agent])
                .map_err(|e| e.to_string())?;
            added += 1;
            db.last_insert_rowid()
        };
        let cups = cups.or_else(|| existing.and_then(|c| c.as_ref()?.cups.clone()));
        let code = cups.as_deref().unwrap_or("").trim().to_uppercase();
        let energy = save_supply(db, id, &code, row.tipo_energia.as_deref())
            .map_err(|e| format!("Registro {}. {e}", i + 1))?;
        save_renewal(db, &row, id, &code, &energy)
            .map_err(|e| format!("Registro {}. {e}", i + 1))?;
        clients.insert(
            cif,
            Some(Client {
                id,
                blocked: false,
                cups,
            }),
        );
    }
    Ok((added, updated, skipped))
}

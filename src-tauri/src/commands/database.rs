use crate::db;

#[tauri::command]
pub(crate) fn db_import_clientes_batch(
    state: tauri::State<'_, db::SharedDbState>,
    rows: Vec<db::ClienteImportRow>,
    update_existing: bool,
) -> Result<(usize, usize, usize), String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.import_clientes_batch(rows, update_existing)
}

#[tauri::command]
pub(crate) fn db_import_renovaciones_batch(
    state: tauri::State<'_, db::SharedDbState>,
    rows: Vec<db::RenovacionImportRow>,
) -> Result<usize, String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.import_renovaciones_batch(rows)
}

#[tauri::command]
pub(crate) fn db_select(
    state: tauri::State<'_, db::SharedDbState>,
    query: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<Vec<serde_json::Value>, String> {
    let db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.select(&query, params.unwrap_or_default())
}

#[tauri::command]
pub(crate) fn db_execute(
    state: tauri::State<'_, db::SharedDbState>,
    query: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<serde_json::Value, String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.execute(&query, params.unwrap_or_default())
}

#[tauri::command]
pub(crate) fn db_execute_batch(
    state: tauri::State<'_, db::SharedDbState>,
    statements: Vec<db::SqlStatement>,
) -> Result<(), String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.execute_batch(statements)
}

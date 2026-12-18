use crate::db;

#[tauri::command]
pub(crate) fn db_check_status(
    state: tauri::State<'_, db::SharedDbState>,
) -> Result<db::DbStatus, String> {
    let db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.get_status()
}

#[tauri::command]
pub(crate) fn db_setup_master_password(
    state: tauri::State<'_, db::SharedDbState>,
    password: String,
) -> Result<String, String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.setup_master_password(&password)
}

#[tauri::command]
pub(crate) async fn db_login(
    state: tauri::State<'_, db::SharedDbState>,
    password: String,
) -> Result<(), String> {
    let state = state.inner().clone();
    // Argon2 y la apertura de la base no deben bloquear los eventos de la ventana.
    tauri::async_runtime::spawn_blocking(move || {
        let mut db_state = state.lock().map_err(|e| e.to_string())?;
        db_state.login(&password)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn db_logout(state: tauri::State<'_, db::SharedDbState>) -> Result<(), String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.logout()
}

#[tauri::command]
pub(crate) fn db_recover_access(
    state: tauri::State<'_, db::SharedDbState>,
    recovery_key: String,
    new_password: String,
) -> Result<String, String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.recover_access(&recovery_key, &new_password)
}

#[tauri::command]
pub(crate) async fn db_change_password(
    state: tauri::State<'_, db::SharedDbState>,
    current_password: String,
    new_password: String,
) -> Result<String, String> {
    let state = state.inner().clone();
    // La derivación de las nuevas claves no debe bloquear los eventos de la ventana.
    tauri::async_runtime::spawn_blocking(move || {
        let mut db_state = state.lock().map_err(|e| e.to_string())?;
        db_state.change_password(&current_password, &new_password)
    })
    .await
    .map_err(|e| e.to_string())?
}

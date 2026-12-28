use crate::db;

// La espera por la base y el trabajo de Argon2 deben quedar fuera del hilo de la ventana.
async fn run_credential_operation<T: Send + 'static>(
    state: tauri::State<'_, db::SharedDbState>,
    operation: impl FnOnce(&mut db::DbState) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut db_state = state.lock().map_err(|e| e.to_string())?;
        operation(&mut db_state)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn db_check_status(
    state: tauri::State<'_, db::SharedDbState>,
) -> Result<db::DbStatus, String> {
    let db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.get_status()
}

#[tauri::command]
pub(crate) async fn db_setup_master_password(
    state: tauri::State<'_, db::SharedDbState>,
    password: String,
) -> Result<String, String> {
    run_credential_operation(state, move |db| db.setup_master_password(&password)).await
}

#[tauri::command]
pub(crate) async fn db_login(
    state: tauri::State<'_, db::SharedDbState>,
    password: String,
) -> Result<(), String> {
    run_credential_operation(state, move |db| db.login(&password)).await
}

#[tauri::command]
pub(crate) fn db_logout(state: tauri::State<'_, db::SharedDbState>) -> Result<(), String> {
    let mut db_state = state.lock().map_err(|e| e.to_string())?;
    db_state.logout()
}

#[tauri::command]
pub(crate) async fn db_recover_access(
    state: tauri::State<'_, db::SharedDbState>,
    recovery_key: String,
    new_password: String,
) -> Result<String, String> {
    run_credential_operation(state, move |db| {
        db.recover_access(&recovery_key, &new_password)
    })
    .await
}

#[tauri::command]
pub(crate) async fn db_change_password(
    state: tauri::State<'_, db::SharedDbState>,
    current_password: String,
    new_password: String,
) -> Result<String, String> {
    run_credential_operation(state, move |db| {
        db.change_password(&current_password, &new_password)
    })
    .await
}

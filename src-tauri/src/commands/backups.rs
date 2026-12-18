use crate::db;

#[tauri::command]
pub(crate) fn export_backup(state: tauri::State<'_, db::SharedDbState>) -> Result<String, String> {
    let now = jiff::ZonedDateTime::now();
    let timestamp = now.strftime("%d_%m_%H_%M_%S").to_string();
    let default_filename = format!("comparetica_backup_{}.bak", timestamp);

    let save_path = rfd::FileDialog::new()
        .set_file_name(&default_filename)
        .add_filter("Copia de seguridad cifrada (*.bak)", &["bak"])
        .save_file();

    if let Some(save_path) = save_path {
        let bundle = state.lock().map_err(|e| e.to_string())?.backup_bundle()?;
        std::fs::write(&save_path, bundle).map_err(|e| e.to_string())?;

        Ok(save_path.to_string_lossy().to_string())
    } else {
        Err("Cancelado por el usuario".to_string())
    }
}

#[tauri::command]
pub(crate) fn import_backup(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, db::SharedDbState>,
    password: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    let open_path = rfd::FileDialog::new()
        .add_filter(
            "Copia de seguridad (*.bak, *.db, *.zip)",
            &["bak", "db", "zip"],
        )
        .pick_file();

    if let Some(open_path) = open_path {
        if !app_data_dir.exists() {
            std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
        }

        let bytes = std::fs::read(&open_path)
            .map_err(|e| format!("No se pudo leer el archivo de copia de seguridad: {}", e))?;

        // 1. Intentar interpretar como paquete JSON cifrado (.bak)
        if let Ok(content_str) = std::str::from_utf8(&bytes) {
            if let Ok(bundle) = serde_json::from_str::<serde_json::Value>(content_str) {
                if let (Some(db_b64), Some(vault_val)) = (
                    bundle.get("db_enc").and_then(|v| v.as_str()),
                    bundle.get("vault"),
                ) {
                    let db_bytes =
                        base64::Engine::decode(&base64::engine::general_purpose::STANDARD, db_b64)
                            .map_err(|e| e.to_string())?;
                    let vault_bytes = serde_json::to_vec(vault_val).map_err(|e| e.to_string())?;
                    let backup_password = password
                        .as_deref()
                        .filter(|value| !value.is_empty())
                        .ok_or_else(|| {
                            "La copia cifrada requiere su contraseña maestra".to_string()
                        })?;
                    let mut db_state = state.lock().map_err(|e| e.to_string())?;
                    db_state.restore_encrypted_backup(&db_bytes, &vault_bytes, backup_password)?;
                    drop(db_state);

                    return Ok(super::application::schedule_restart(app_handle,"Copia de seguridad cifrada restaurada con éxito. Reiniciando la aplicación..."));
                }
            }
        }

        // 2. Intentar interpretar como base de datos SQLite legacy sin cifrar (cabecera "SQLite format 3\0")
        if bytes.len() >= 16 && &bytes[0..16] == b"SQLite format 3\0" {
            let mut db_state = state.lock().map_err(|e| e.to_string())?;
            return db_state.import_legacy_sqlite(&bytes);
        }

        Err("Formato de copia de seguridad no válido o no reconocido.".to_string())
    } else {
        Err("Cancelado por el usuario".to_string())
    }
}

pub(crate) fn perform_auto_backup(app_handle: &tauri::AppHandle) {
    use tauri::Manager;
    let app_data_dir = match app_handle.path().app_data_dir() {
        Ok(dir) => dir,
        Err(_) => return,
    };
    let enc_db_path = app_data_dir.join("comparetica.db.enc");
    let vault_path = app_data_dir.join("vault.json");

    if !enc_db_path.exists() || !vault_path.exists() {
        return; // No hay base de datos cifrada aún para guardar
    }

    let mut backup_dir = match app_handle.path().home_dir() {
        Ok(dir) => dir.join("Comparetica_backups"),
        Err(_) => return,
    };

    let mut retention_days = 7;

    // Intentar leer la ruta personalizada y la retención de config.json
    let config_path = app_data_dir.join("config.json");
    if config_path.exists() {
        if let Ok(config_str) = std::fs::read_to_string(&config_path) {
            if let Ok(config) = serde_json::from_str::<serde_json::Value>(&config_str) {
                if let Some(custom_path) = config.get("backup_dir").and_then(|v| v.as_str()) {
                    let custom_dir = std::path::PathBuf::from(custom_path);
                    backup_dir = custom_dir;
                }
                if let Some(days) = config.get("retention_days").and_then(|v| v.as_u64()) {
                    retention_days = days as u32;
                }
            }
        }
    }

    if !backup_dir.exists() {
        let _ = std::fs::create_dir_all(&backup_dir);
    }

    let now = jiff::ZonedDateTime::now();
    let timestamp = now.strftime("%d_%m_%H_%M_%S").to_string();
    let backup_path = backup_dir.join(format!("comparetica_auto_backup_{}.bak", timestamp));

    // No ejecutar la retención si no se ha podido crear una copia completa.
    let state = app_handle.state::<db::SharedDbState>();
    let result = state
        .lock()
        .map_err(|e| e.to_string())
        .and_then(|db| db.backup_bundle())
        .and_then(|bundle| std::fs::write(&backup_path, bundle).map_err(|e| e.to_string()));
    if let Err(error) = result {
        eprintln!("No se ha podido crear la copia automática: {error}");
        return;
    }

    // Limpieza de copias automáticas antiguas
    if let Ok(entries) = std::fs::read_dir(&backup_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(filename) = path.file_name().and_then(|f| f.to_str()) {
                    if (filename.starts_with("comparetica_auto_backup_"))
                        && (filename.ends_with(".bak") || filename.ends_with(".db"))
                    {
                        if let Ok(metadata) = std::fs::metadata(&path) {
                            if let Ok(modified) = metadata.modified() {
                                if let Ok(elapsed) = modified.elapsed() {
                                    let elapsed_secs = elapsed.as_secs();
                                    let max_age_secs = (retention_days as u64) * 24 * 3600;
                                    if elapsed_secs > max_age_secs {
                                        let _ = std::fs::remove_file(path);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

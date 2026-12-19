use super::backup_config;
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
    let backup_dir = match app_handle.path().home_dir() {
        Ok(dir) => dir.join("Comparetica_backups"),
        Err(_) => return,
    };
    let state = app_handle.state::<db::SharedDbState>();
    save_auto_backup(&app_data_dir, backup_dir, &state);
}

fn save_auto_backup(
    app_data_dir: &std::path::Path,
    mut backup_dir: std::path::PathBuf,
    state: &db::SharedDbState,
) {
    let enc_db_path = app_data_dir.join("comparetica.db.enc");
    let vault_path = app_data_dir.join("vault.json");

    if !enc_db_path.exists() || !vault_path.exists() {
        return; // No hay base de datos cifrada aún para guardar
    }

    let config = backup_config::read(app_data_dir);
    if let Ok(settings) = &config {
        if let Some(path) = settings.get("backup_dir").and_then(|v| v.as_str()) {
            backup_dir = std::path::PathBuf::from(path);
        }
    }

    if !backup_dir.exists() {
        let _ = std::fs::create_dir_all(&backup_dir);
    }

    let now = jiff::ZonedDateTime::now();
    let timestamp = now.strftime("%d_%m_%H_%M_%S").to_string();
    let backup_path = backup_dir.join(format!("comparetica_auto_backup_{}.bak", timestamp));

    // No ejecutar la retención si no se ha podido crear una copia completa.
    let result = state
        .lock()
        .map_err(|e| e.to_string())
        .and_then(|db| db.backup_bundle())
        .and_then(|bundle| std::fs::write(&backup_path, bundle).map_err(|e| e.to_string()));
    if let Err(error) = result {
        eprintln!("No se ha podido crear la copia automática: {error}");
        return;
    }

    // Una configuración ilegible no autoriza a eliminar copias con el plazo inicial.
    let retention_days = match config.and_then(|settings| backup_config::retention(&settings)) {
        Ok(days) => days,
        Err(error) => {
            eprintln!("Se omite la limpieza de copias. {error}");
            return;
        }
    };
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

#[cfg(test)]
mod tests {
    use super::{db, save_auto_backup};
    use std::{
        fs,
        path::PathBuf,
        sync::{Arc, Mutex},
        time::{Duration, SystemTime},
    };

    struct Profile(PathBuf);
    impl Drop for Profile {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn auto_backup_keeps_old_files_until_retention_is_readable() {
        let path = std::env::temp_dir().join(format!("cmp-auto-backup-{}", rand::random::<u64>()));
        fs::create_dir(&path).unwrap();
        let dir = Profile(path);
        let state = db::DbState::new(dir.0.clone());
        fs::write(
            state.vault_path(),
            include_bytes!("../../tests/fixtures/rusqlite-0.32.1/vault.json"),
        )
        .unwrap();
        fs::write(
            state.enc_db_path(),
            include_bytes!("../../tests/fixtures/rusqlite-0.32.1/database.enc"),
        )
        .unwrap();
        let state = Arc::new(Mutex::new(state));
        let folder = dir.0.join("copies");
        fs::create_dir(&folder).unwrap();
        let config = dir.0.join("config.json");
        let old = folder.join("comparetica_auto_backup_old.bak");
        let recent = folder.join("comparetica_auto_backup_recent.bak");
        let manual = folder.join("comparetica_backup_manual.bak");
        for (file, days) in [(&old, 30), (&recent, 10), (&manual, 30)] {
            let sample = fs::File::create_new(file).unwrap();
            sample
                .set_modified(SystemTime::now() - Duration::from_secs(days * 86_400))
                .unwrap();
        }
        for raw in ["{", r#"{"retention_days":0}"#] {
            fs::write(&config, raw).unwrap();
            save_auto_backup(&dir.0, folder.clone(), &state);
            assert!(old.exists() && recent.exists() && manual.exists());
            assert_eq!(fs::read_to_string(&config).unwrap(), raw);
            assert!(fs::read_dir(&folder).unwrap().flatten().any(|entry| entry
                .metadata()
                .unwrap()
                .len()
                > 0));
        }

        fs::write(&config, r#"{"retention_days":19}"#).unwrap();
        save_auto_backup(&dir.0, folder, &state);
        assert!(!old.exists());
        assert!(recent.exists() && manual.exists());
    }
}

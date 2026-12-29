use super::{backup_config, backup_directory::BackupPaths};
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
pub(crate) async fn import_backup(
    app_handle: tauri::AppHandle,
    window: tauri::Window,
    state: tauri::State<'_, db::SharedDbState>,
    password: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let file = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .add_filter(
            "Copia de seguridad (*.bak, *.db, *.zip)",
            &["bak", "db", "zip"],
        )
        .pick_file()
        .await
        .ok_or_else(|| "Cancelado por el usuario".to_string())?;

    // El selector no retiene la base. El trabajo de disco y Argon2 se hace fuera de la ventana.
    let state = state.inner().clone();
    let restored = tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
        restore_selected_backup(&state, file.path(), password.as_deref())
    })
    .await
    .map_err(|e| e.to_string())??;

    Ok(match restored {
        RestoredBackup::Encrypted => super::application::schedule_restart(
            app_handle,
            "Copia de seguridad cifrada restaurada con éxito. Reiniciando la aplicación...",
        ),
        RestoredBackup::Plaintext(message) => message,
    })
}

enum RestoredBackup {
    Encrypted,
    Plaintext(String),
}

#[derive(serde::Deserialize)]
struct EncryptedBundle {
    db_enc: String,
    vault: serde_json::Value,
}

fn restore_selected_backup(
    state: &db::SharedDbState,
    path: &std::path::Path,
    password: Option<&str>,
) -> Result<RestoredBackup, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};

    let bytes = std::fs::read(path)
        .map_err(|e| format!("No se pudo leer el archivo de copia de seguridad: {e}"))?;
    if bytes.starts_with(b"SQLite format 3\0") {
        return state
            .lock()
            .map_err(|e| e.to_string())?
            .import_legacy_sqlite(&bytes)
            .map(RestoredBackup::Plaintext);
    }

    let bundle: EncryptedBundle = serde_json::from_slice(&bytes)
        .map_err(|_| "Formato de copia de seguridad no válido o no reconocido.".to_string())?;
    let db_bytes = STANDARD.decode(bundle.db_enc).map_err(|e| e.to_string())?;
    let vault_bytes = serde_json::to_vec(&bundle.vault).map_err(|e| e.to_string())?;
    let password = password
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "La copia cifrada requiere su contraseña maestra".to_string())?;
    state
        .lock()
        .map_err(|e| e.to_string())?
        .restore_encrypted_backup(&db_bytes, &vault_bytes, password)?;
    Ok(RestoredBackup::Encrypted)
}

pub(crate) fn perform_auto_backup(app_handle: &tauri::AppHandle) {
    use tauri::Manager;
    let paths = app_handle.state::<BackupPaths>();
    let state = app_handle.state::<db::SharedDbState>();
    save_auto_backup(&paths, &state);
}

fn save_auto_backup(paths: &BackupPaths, state: &db::SharedDbState) {
    let app_data_dir = paths.data();
    let enc_db_path = app_data_dir.join("comparetica.db.enc");
    let vault_path = app_data_dir.join("vault.json");

    if !enc_db_path.exists() || !vault_path.exists() {
        return; // No hay base de datos cifrada aún para guardar
    }

    let config = backup_config::read(app_data_dir);
    let backup_dir = match paths.active(config.as_ref().ok()) {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("No se ha podido determinar la carpeta de copias. {error}");
            return;
        }
    };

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
    use super::{db, restore_selected_backup, save_auto_backup, BackupPaths, RestoredBackup};
    use crate::test_support::{test_password, SQLITE_032, SQLITE_032_DATABASE, SQLITE_032_VAULT};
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

    fn temporary_profile() -> Profile {
        let path = std::env::temp_dir().join(format!("cmp-backup-{}", rand::random::<u64>()));
        fs::create_dir(&path).unwrap();
        Profile(path)
    }

    #[test]
    fn encrypted_file_requires_its_password_before_restoring_and_reopening() {
        let dir = temporary_profile();
        let db = db::DbState::new(dir.0.clone());
        fs::write(db.vault_path(), SQLITE_032_VAULT).unwrap();
        fs::write(db.enc_db_path(), SQLITE_032_DATABASE).unwrap();
        let path = dir.0.join("copy.bak");
        fs::write(&path, db.backup_bundle().unwrap()).unwrap();

        let target = temporary_profile();
        let state = Arc::new(Mutex::new(db::DbState::new(target.0.clone())));
        assert!(restore_selected_backup(&state, &path, None).is_err());
        assert!(restore_selected_backup(&state, &path, Some(&test_password())).is_err());
        assert!(fs::read_dir(&target.0).unwrap().next().is_none());

        assert!(matches!(
            restore_selected_backup(&state, &path, Some(SQLITE_032.password)),
            Ok(RestoredBackup::Encrypted)
        ));
        let mut reopened = db::DbState::new(target.0.clone());
        reopened.login(SQLITE_032.password).unwrap();
        assert_eq!(
            reopened
                .select("SELECT nombre_empresa FROM clientes", vec![])
                .unwrap(),
            vec![serde_json::json!({ "nombre_empresa": "Cliente Compatibilidad SL" })]
        );
    }

    #[test]
    fn plaintext_file_still_imports_without_credentials_after_invalid_selection() {
        let dir = temporary_profile();
        let state = Arc::new(Mutex::new(db::DbState::new(dir.0.clone())));
        let path = dir.0.join("copy.db");
        fs::write(&path, b"incomplete").unwrap();
        assert!(restore_selected_backup(&state, &path, None).is_err());
        let installed = state.lock().unwrap().legacy_db_path();
        assert!(!installed.exists());

        let bytes = include_bytes!("../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite");
        fs::write(&path, bytes).unwrap();
        assert!(matches!(
            restore_selected_backup(&state, &path, None),
            Ok(RestoredBackup::Plaintext(_))
        ));
        assert_eq!(fs::read(installed).unwrap(), bytes);
    }

    #[test]
    fn development_ignores_external_destinations_for_backup_and_retention() {
        let dir = temporary_profile();
        let home = temporary_profile();
        let old = home.0.join("comparetica_auto_backup_anterior.bak");
        let sample = fs::File::create_new(&old).unwrap();
        sample
            .set_modified(SystemTime::now() - Duration::from_secs(30 * 86_400))
            .unwrap();
        drop(sample);
        let db = db::DbState::new(dir.0.clone());
        fs::write(db.vault_path(), SQLITE_032_VAULT).unwrap();
        fs::write(db.enc_db_path(), SQLITE_032_DATABASE).unwrap();
        fs::write(
            dir.0.join("config.json"),
            serde_json::json!({"backup_dir": home.0, "retention_days": 1}).to_string(),
        )
        .unwrap();
        let paths = BackupPaths::Development {
            data: dir.0.clone(),
        };
        save_auto_backup(&paths, &Arc::new(Mutex::new(db)));
        assert!(old.is_file());
        assert_eq!(fs::read_dir(&home.0).unwrap().count(), 1);
        assert_eq!(
            fs::read_dir(dir.0.join("Comparetica_backups"))
                .unwrap()
                .count(),
            1
        );
    }

    #[test]
    fn auto_backup_keeps_old_files_until_retention_is_readable() {
        let dir = temporary_profile();
        let state = db::DbState::new(dir.0.clone());
        fs::write(state.vault_path(), SQLITE_032_VAULT).unwrap();
        fs::write(state.enc_db_path(), SQLITE_032_DATABASE).unwrap();
        let state = Arc::new(Mutex::new(state));
        let paths = BackupPaths::Installed {
            data: dir.0.clone(),
            home: dir.0.clone(),
        };
        let folder = dir.0.join("Comparetica_backups");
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
            save_auto_backup(&paths, &state);
            assert!(old.exists() && recent.exists() && manual.exists());
            assert_eq!(fs::read_to_string(&config).unwrap(), raw);
            assert!(fs::read_dir(&folder).unwrap().flatten().any(|entry| entry
                .metadata()
                .unwrap()
                .len()
                > 0));
        }

        fs::write(&config, r#"{"retention_days":19}"#).unwrap();
        save_auto_backup(&paths, &state);
        assert!(!old.exists());
        assert!(recent.exists() && manual.exists());
    }
}

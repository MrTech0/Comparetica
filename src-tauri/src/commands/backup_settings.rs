fn ensure_backup_folder_setup(parent_dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let target_dir = parent_dir.join("Comparetica_backups");
    if target_dir.exists() {
        let now = jiff::ZonedDateTime::now();
        let timestamp = now.strftime("%Y_%m_%d_%H_%M_%S").to_string();
        let old_folder_name = format!("old_{}_Comparetica_backups", timestamp);
        let old_path = parent_dir.join(&old_folder_name);
        if let Err(e) = std::fs::rename(&target_dir, &old_path) {
            eprintln!(
                "Advertencia al renombrar carpeta previa de copias de seguridad: {}",
                e
            );
        }
    }
    std::fs::create_dir_all(&target_dir)
        .map_err(|e| format!("No se pudo crear la carpeta de copias de seguridad: {}", e))?;
    Ok(target_dir)
}

pub(crate) fn migrate_existing_backups_if_needed(app_handle: &tauri::AppHandle) {
    use tauri::Manager;
    let app_data_dir = match app_handle.path().app_data_dir() {
        Ok(dir) => dir,
        Err(_) => return,
    };
    let home_dir = match app_handle.path().home_dir() {
        Ok(dir) => dir,
        Err(_) => return,
    };

    let config_path = app_data_dir.join("config.json");
    let mut config = if config_path.exists() {
        if let Ok(config_str) = std::fs::read_to_string(&config_path) {
            serde_json::from_str::<serde_json::Value>(&config_str)
                .unwrap_or_else(|_| serde_json::Value::Object(serde_json::Map::new()))
        } else {
            serde_json::Value::Object(serde_json::Map::new())
        }
    } else {
        serde_json::Value::Object(serde_json::Map::new())
    };

    let already_migrated = config
        .get("backups_migrated_v2")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if already_migrated {
        return;
    }

    let existing_custom_path = config
        .get("backup_dir")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let target_dir = match existing_custom_path {
        Some(ref p) => {
            let pbuf = std::path::PathBuf::from(p);
            if pbuf.file_name().and_then(|f| f.to_str()) == Some("Comparetica_backups") {
                if !pbuf.exists() {
                    let _ = std::fs::create_dir_all(&pbuf);
                }
                pbuf
            } else {
                match ensure_backup_folder_setup(&pbuf) {
                    Ok(dir) => dir,
                    Err(_) => home_dir.join("Comparetica_backups"),
                }
            }
        }
        None => match ensure_backup_folder_setup(&home_dir) {
            Ok(dir) => dir,
            Err(_) => home_dir.join("Comparetica_backups"),
        },
    };

    // Mover copias de seguridad existentes en la raíz del usuario a la carpeta Comparetica_backups
    if let Ok(entries) = std::fs::read_dir(&home_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(filename) = path.file_name().and_then(|f| f.to_str()) {
                    if (filename.starts_with("comparetica_auto_backup_")
                        || filename.starts_with("comparetica_backup_"))
                        && (filename.ends_with(".bak") || filename.ends_with(".db"))
                    {
                        let new_location = target_dir.join(filename);
                        if !new_location.exists() {
                            let _ = std::fs::rename(&path, &new_location);
                        }
                    }
                }
            }
        }
    }

    if let Some(obj) = config.as_object_mut() {
        obj.insert(
            "backup_dir".to_string(),
            serde_json::Value::String(target_dir.to_string_lossy().to_string()),
        );
        obj.insert(
            "backups_migrated_v2".to_string(),
            serde_json::Value::Bool(true),
        );
    }

    if let Ok(config_str) = serde_json::to_string_pretty(&config) {
        let _ = std::fs::create_dir_all(&app_data_dir);
        let _ = std::fs::write(&config_path, config_str);
    }
}

#[tauri::command]
pub(crate) fn setup_backup_directory(
    app_handle: tauri::AppHandle,
    parent_path: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;

    let parent_dir = match parent_path {
        Some(ref p) if !p.trim().is_empty() => std::path::PathBuf::from(p),
        _ => home_dir.clone(),
    };

    if !parent_dir.exists() || !parent_dir.is_dir() {
        return Err("La carpeta seleccionada no existe o no es un directorio válido.".to_string());
    }

    let target_backup_dir = ensure_backup_folder_setup(&parent_dir)?;
    let path_str = target_backup_dir.to_string_lossy().to_string();

    let config_path = app_data_dir.join("config.json");
    let mut config = if config_path.exists() {
        let config_str = std::fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&config_str)
            .unwrap_or_else(|_| serde_json::Value::Object(serde_json::Map::new()))
    } else {
        serde_json::Value::Object(serde_json::Map::new())
    };

    if let Some(obj) = config.as_object_mut() {
        obj.insert(
            "backup_dir".to_string(),
            serde_json::Value::String(path_str.clone()),
        );
        obj.insert(
            "backups_migrated_v2".to_string(),
            serde_json::Value::Bool(true),
        );
    }

    let config_str = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    let _ = std::fs::create_dir_all(&app_data_dir);
    std::fs::write(&config_path, config_str).map_err(|e| e.to_string())?;

    Ok(path_str)
}

#[tauri::command]
pub(crate) fn get_default_backup_path(app_handle: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;
    Ok(home_dir
        .join("Comparetica_backups")
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
pub(crate) fn get_backup_directory(app_handle: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let config_path = app_data_dir.join("config.json");

    if config_path.exists() {
        let config_str = std::fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        if let Ok(config) = serde_json::from_str::<serde_json::Value>(&config_str) {
            if let Some(custom_path) = config.get("backup_dir").and_then(|v| v.as_str()) {
                let pbuf = std::path::PathBuf::from(custom_path);
                if pbuf.exists() {
                    return Ok(custom_path.to_string());
                }
            }
        }
    }

    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;
    let default_dir = home_dir.join("Comparetica_backups");
    if !default_dir.exists() {
        let _ = std::fs::create_dir_all(&default_dir);
    }
    Ok(default_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub(crate) fn select_backup_directory() -> Result<String, String> {
    let folder_path = rfd::FileDialog::new().pick_folder();

    if let Some(folder_path) = folder_path {
        Ok(folder_path.to_string_lossy().to_string())
    } else {
        Err("Cancelado por el usuario".to_string())
    }
}

#[tauri::command]
pub(crate) fn get_backup_retention(app_handle: tauri::AppHandle) -> Result<u32, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let config_path = app_data_dir.join("config.json");

    if config_path.exists() {
        let config_str = std::fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        if let Ok(config) = serde_json::from_str::<serde_json::Value>(&config_str) {
            if let Some(days) = config.get("retention_days").and_then(|v| v.as_u64()) {
                return Ok(days as u32);
            }
        }
    }

    Ok(7) // Por defecto 7 días
}

#[tauri::command]
pub(crate) fn set_backup_retention(app_handle: tauri::AppHandle, days: u32) -> Result<u32, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    if !app_data_dir.exists() {
        std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
    }

    let config_path = app_data_dir.join("config.json");

    let mut config = if config_path.exists() {
        let config_str = std::fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&config_str)
            .unwrap_or_else(|_| serde_json::Value::Object(serde_json::Map::new()))
    } else {
        serde_json::Value::Object(serde_json::Map::new())
    };

    if let Some(obj) = config.as_object_mut() {
        obj.insert(
            "retention_days".to_string(),
            serde_json::Value::Number(serde_json::Number::from(days)),
        );
    }

    let config_str = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(&config_path, config_str).map_err(|e| e.to_string())?;

    Ok(days)
}

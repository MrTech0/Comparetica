use super::{
    backup_config,
    backup_directory::{configure_directory, preview_directory, CANCELLED, FOLDER},
};

// Solo para la migración inicial de perfiles anteriores. La selección manual requiere confirmación.
fn prepare_first_migration(parent_dir: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let target_dir = parent_dir.join(FOLDER);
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

    let mut config = match backup_config::read(&app_data_dir) {
        Ok(config) => config,
        Err(error) => {
            eprintln!("No se ha podido leer la configuración de copias. {error}");
            return;
        }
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
            if pbuf.file_name().and_then(|f| f.to_str()) == Some(FOLDER) {
                if !pbuf.exists() {
                    let _ = std::fs::create_dir_all(&pbuf);
                }
                pbuf
            } else {
                match prepare_first_migration(&pbuf) {
                    Ok(dir) => dir,
                    Err(_) => home_dir.join(FOLDER),
                }
            }
        }
        None => match prepare_first_migration(&home_dir) {
            Ok(dir) => dir,
            Err(_) => home_dir.join(FOLDER),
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

    config.insert(
        "backup_dir".into(),
        target_dir.to_string_lossy().as_ref().into(),
    );
    config.insert("backups_migrated_v2".into(), true.into());
    if let Err(error) = backup_config::write(&app_data_dir, &config) {
        eprintln!("No se ha podido guardar la configuración de copias. {error}");
    }
}

#[tauri::command]
pub(crate) fn setup_backup_directory(
    app_handle: tauri::AppHandle,
    window: tauri::Window,
    parent_path: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;

    let selected = parent_path
        .as_deref()
        .filter(|p| !p.trim().is_empty())
        .map(std::path::Path::new);
    configure_directory(&app_data_dir, &home_dir, selected, |target, archive| {
        rfd::MessageDialog::new()
            .set_parent(&window)
            .set_level(rfd::MessageLevel::Warning)
            .set_title("La carpeta de destino ya contiene archivos")
            .set_description(format!(
                "Se cambiará el nombre de «{}» a «{}» para conservar todos sus archivos por separado. \
                 Las nuevas copias se guardarán en una carpeta vacía en la ubicación elegida.\n\n¿Quieres continuar?",
                target.display(), archive.display()
            ))
            .set_buttons(rfd::MessageButtons::YesNo)
            .show() == rfd::MessageDialogResult::Yes
    })
}

#[tauri::command]
pub(crate) fn preview_backup_directory(
    app_handle: tauri::AppHandle,
    parent_path: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;
    preview_directory(
        &app_data_dir,
        &home_dir,
        parent_path.as_deref().map(std::path::Path::new),
    )
}

#[tauri::command]
pub(crate) fn get_backup_directory(app_handle: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let config = backup_config::read(&app_data_dir)?;
    if let Some(path) = config.get("backup_dir").and_then(|v| v.as_str()) {
        if std::path::Path::new(path).exists() {
            return Ok(path.to_string());
        }
    }

    let home_dir = app_handle.path().home_dir().map_err(|e| e.to_string())?;
    let default_dir = home_dir.join(FOLDER);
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
        Err(CANCELLED.to_string())
    }
}

#[tauri::command]
pub(crate) fn get_backup_retention(app_handle: tauri::AppHandle) -> Result<u32, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    backup_config::get_retention(&app_data_dir)
}

#[tauri::command]
pub(crate) fn set_backup_retention(app_handle: tauri::AppHandle, days: u32) -> Result<u32, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    backup_config::set_retention(&app_data_dir, days)
}

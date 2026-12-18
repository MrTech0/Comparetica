use crate::logos;

#[tauri::command]
pub(crate) fn save_company_logo(
    app_handle: tauri::AppHandle,
    base64_data: String,
    extension: String,
) -> Result<String, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    logos::save_company_logo_file(&app_data_dir, &base64_data, &extension)
}

#[tauri::command]
pub(crate) fn get_company_logo(app_handle: tauri::AppHandle) -> Result<Option<String>, String> {
    use base64::{engine::general_purpose, Engine as _};
    use std::fs;
    use tauri::Manager;

    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    for &(name, mime) in logos::LOGO_FORMATS {
        let path = app_data_dir.join(name);
        if path.exists() {
            let content = fs::read(&path).map_err(|e| e.to_string())?;
            let base64_str = general_purpose::STANDARD.encode(&content);
            return Ok(Some(format!("data:{};base64,{}", mime, base64_str)));
        }
    }

    Ok(None)
}

#[tauri::command]
pub(crate) fn get_company_config(
    app_handle: tauri::AppHandle,
) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let config_path = app_data_dir.join("config.json");

    if config_path.exists() {
        let config_str = std::fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
        let mut config: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(&config_str).map_err(|e| e.to_string())?;
        // Migración de instalaciones anteriores. La ruta de copias es local al equipo.
        config.retain(|key, _| key.starts_with("consultora_"));
        Ok(serde_json::Value::Object(config))
    } else {
        Ok(serde_json::Value::Object(serde_json::Map::new()))
    }
}

#[tauri::command]
pub(crate) fn delete_company_logo(app_handle: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    logos::remove_logos(&app_data_dir, None)
}

use crate::db;

#[tauri::command]
pub(crate) fn factory_reset(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, db::SharedDbState>,
) -> Result<String, String> {
    {
        let mut db_state = state.lock().map_err(|e| e.to_string())?;
        crate::reset::factory_reset(&mut db_state)?;
    }
    Ok(schedule_restart(
        app_handle,
        "Aplicación restablecida con éxito. Reiniciando la aplicación...",
    ))
}

pub(super) fn schedule_restart(app_handle: tauri::AppHandle, message: &str) -> String {
    if cfg!(dev) {
        return "DEV_MODE".to_owned();
    }
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(1500));
        if let Err(error) = relaunch_application(&app_handle) {
            eprintln!("No se pudo reiniciar la aplicación: {error}");
        }
    });
    message.to_owned()
}

#[cfg(not(dev))]
static RELAUNCHING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn relaunch_application(app_handle: &tauri::AppHandle) -> Result<(), String> {
    #[cfg(dev)]
    {
        let _ = app_handle;
        Ok(())
    }
    #[cfg(not(dev))]
    {
        use std::sync::atomic::Ordering;
        if RELAUNCHING
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Ok(());
        }

        let current_exe = std::env::current_exe()
            .map_err(|e| format!("No se pudo obtener el ejecutable actual: {}", e))?;
        let args: Vec<std::ffi::OsString> = std::env::args_os().skip(1).collect();

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const DETACHED_PROCESS: u32 = 0x00000008;
            const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;

            std::process::Command::new(&current_exe)
                .args(&args)
                .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
                .spawn()
                .map_err(|e| format!("Error al iniciar nueva instancia: {}", e))?;
        }

        #[cfg(not(windows))]
        {
            std::process::Command::new(&current_exe)
                .args(&args)
                .spawn()
                .map_err(|e| format!("Error al iniciar nueva instancia: {}", e))?;
        }

        app_handle.cleanup_before_exit();
        std::process::exit(0);
    }
}

#[tauri::command]
pub(crate) fn restart_app(app_handle: tauri::AppHandle) -> Result<(), String> {
    relaunch_application(&app_handle)
}

#[tauri::command]
pub(crate) fn log_frontend_error(error: String) {
    println!("FRONTEND ERROR: {}", error);
}

#[tauri::command]
pub(crate) fn get_about_info(app_handle: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let app_version = app_handle.package_info().version.to_string();

    let node_version = option_env!("BUILD_NODE");
    let rust_version = option_env!("BUILD_RUSTC");
    let tauri_version = tauri::VERSION.to_string();

    Ok(serde_json::json!({
        "app_version": app_version,
        "node_version": node_version,
        "rust_version": rust_version,
        "tauri_version": tauri_version
    }))
}

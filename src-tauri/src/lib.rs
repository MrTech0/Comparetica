#![allow(linker_messages)]

mod commands;
mod db;
mod dropped_files;
mod logos;
mod reset;

#[cfg(test)]
#[path = "../tests/unit/auth_commands.rs"]
mod auth_command_tests;

#[cfg(test)]
#[path = "../tests/unit/support.rs"]
mod test_support;

fn application_context() -> tauri::Context<tauri::Wry> {
    let mut context = tauri::generate_context!();
    // Tauri resuelve tanto AppData como el perfil de WebView2 a partir de este
    // identificador. Debe estar decidido antes de construir la aplicación.
    if tauri::is_dev() {
        let config = context.config_mut();
        config.identifier.push_str(".dev");
        for window in &mut config.app.windows {
            window.title.push_str(" · Desarrollo");
        }
    }
    context
}

fn open_profile(paths: &commands::backup_directory::BackupPaths) -> std::io::Result<db::DbState> {
    let db_state = db::DbState::new(paths.data().to_owned());
    reset::prepare_startup(&db_state).map_err(std::io::Error::other)?;
    commands::backup_settings::migrate_existing_backups_if_needed(paths);
    Ok(db_state)
}

#[cfg(test)]
#[path = "../tests/unit/profiles.rs"]
mod profile_tests;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    if !tauri::is_dev() {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    builder
        .manage(dropped_files::SharedDroppedFileState::default())
        .setup(|app| {
            use tauri::Manager;
            let data = app.path().app_data_dir()?;
            let paths = commands::backup_directory::BackupPaths::for_profile(data, || {
                app.path().home_dir()
            })?;
            let db_state = open_profile(&paths)?;
            app.manage(paths);
            app.manage(std::sync::Arc::new(std::sync::Mutex::new(db_state)));
            Ok(())
        })
        .on_window_event(|window, event| {
            use tauri::Manager;
            match event {
                tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
                    let state = window.state::<dropped_files::SharedDroppedFileState>();
                    if let Ok(mut files) = state.lock() {
                        files.register_drop(window.label(), paths);
                    };
                }
                tauri::WindowEvent::Destroyed => {
                    let state = window.state::<dropped_files::SharedDroppedFileState>();
                    if let Ok(mut files) = state.lock() {
                        files.clear_window(window.label());
                    };
                }
                tauri::WindowEvent::CloseRequested { .. } => {
                    commands::backups::perform_auto_backup(window.app_handle())
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::files::read_text_file,
            commands::files::read_dropped_logo_file,
            commands::pdf::encrypt_pdf,
            commands::files::save_pdf,
            commands::files::save_comparison_pdf,
            commands::backups::export_backup,
            commands::backups::import_backup,
            commands::database::db_import_clientes_batch,
            commands::database::db_import_renovaciones_batch,
            commands::backup_settings::get_backup_directory,
            commands::backup_settings::select_backup_directory,
            commands::backup_settings::setup_backup_directory,
            commands::backup_settings::preview_backup_directory,
            commands::backup_settings::get_backup_retention,
            commands::backup_settings::set_backup_retention,
            commands::company::save_company_logo,
            commands::company::get_company_logo,
            commands::company::get_company_config,
            commands::company::delete_company_logo,
            commands::application::factory_reset,
            commands::application::restart_app,
            commands::application::log_frontend_error,
            commands::files::open_email_with_attachment,
            commands::application::get_about_info,
            commands::session::db_check_status,
            commands::session::db_setup_master_password,
            commands::session::db_login,
            commands::session::db_logout,
            commands::session::db_recover_access,
            commands::session::db_change_password,
            commands::database::db_select,
            commands::database::db_execute,
            commands::database::db_execute_batch,
        ])
        .run(application_context())
        .expect("error while running tauri application");
}

use crate::commands::backup_directory::BackupPaths;
use std::{fs, path::PathBuf};
use tauri::Manager;

struct TestRoot(PathBuf);

impl TestRoot {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("cmp-profile-{}", rand::random::<u64>()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}

impl Drop for TestRoot {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

#[test]
fn desktop_profile_separates_the_database_and_webview_from_the_installer() {
    let context = crate::application_context();
    let mut mock = tauri::test::mock_context(tauri::test::noop_assets());
    *mock.config_mut() = context.config().clone();
    let app = tauri::test::mock_builder().build(mock).unwrap();
    let expected = if tauri::is_dev() {
        "com.mrtech0.comparetica.dev"
    } else {
        "com.mrtech0.comparetica"
    };
    assert_eq!(
        app.path().app_data_dir().unwrap(),
        app.path().data_dir().unwrap().join(expected)
    );
    assert_eq!(
        app.path().app_local_data_dir().unwrap(),
        app.path().local_data_dir().unwrap().join(expected)
    );
    assert_eq!(
        app.config().app.windows[0].title.contains("Desarrollo"),
        tauri::is_dev()
    );
}

#[cfg(dev)]
#[test]
fn development_starts_empty_persists_and_resets_without_touching_installed_data() {
    use crate::test_support::{test_password, SQLITE_032_DATABASE, SQLITE_032_VAULT};
    let temp = TestRoot::new();
    let installed = temp.0.join("com.mrtech0.comparetica");
    fs::create_dir(&installed).unwrap();
    let originals: [(&str, &[u8]); 5] = [
        ("comparetica.db.enc", SQLITE_032_DATABASE),
        ("vault.json", SQLITE_032_VAULT),
        ("config.json", br#"{"retention_days":19}"#),
        ("logo.png", b"logo"),
        ("reset_db.flag", b"pendiente"),
    ];
    for (name, bytes) in originals {
        fs::write(installed.join(name), bytes).unwrap();
    }

    let context = crate::application_context();
    let identifier = &context.config().identifier;
    let paths = BackupPaths::for_profile(temp.0.join(identifier), || {
        panic!("acceso al directorio personal")
    })
    .unwrap();
    let mut dev = crate::open_profile(&paths).unwrap();
    let status = dev.get_status().unwrap();
    assert!(!status.is_initialized && !status.needs_migration);
    let password = test_password();
    dev.setup_master_password(&password).unwrap();
    dev.execute(
        "INSERT INTO agentes (nombre, activo) VALUES ('Prueba', 1)",
        vec![],
    )
    .unwrap();
    dev.logout().unwrap();
    let mut reopened = crate::open_profile(&paths).unwrap();
    reopened.login(&password).unwrap();
    assert_eq!(
        reopened
            .select("SELECT nombre FROM agentes", vec![])
            .unwrap(),
        vec![serde_json::json!({"nombre": "Prueba"})]
    );
    crate::reset::factory_reset(&mut reopened).unwrap();
    assert!(
        !crate::open_profile(&paths)
            .unwrap()
            .get_status()
            .unwrap()
            .is_initialized
    );
    for (name, bytes) in originals {
        assert_eq!(fs::read(installed.join(name)).unwrap(), bytes, "{name}");
    }
}

#[test]
fn installed_profile_keeps_the_existing_migration_in_the_users_home() {
    let temp = TestRoot::new();
    let home = temp.0.join("personal");
    fs::create_dir(&home).unwrap();
    let backup = "comparetica_backup_anterior.bak";
    fs::write(home.join(backup), b"anterior").unwrap();
    let paths = BackupPaths::Installed {
        data: temp.0.join("instalada"),
        home: home.clone(),
    };
    crate::open_profile(&paths).unwrap();
    crate::open_profile(&paths).unwrap();
    assert_eq!(
        fs::read(home.join("Comparetica_backups").join(backup)).unwrap(),
        b"anterior"
    );
    assert_eq!(fs::read_dir(home).unwrap().count(), 1);
}

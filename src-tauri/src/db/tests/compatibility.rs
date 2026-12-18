use super::*;

#[test]
fn test_pre_upgrade_vault_password_change_preserves_existing_data() {
    let dir = setup_test_dir("pre_upgrade_password_change");
    fs::write(dir.join("comparetica.db.enc"), SQLITE_032_DATABASE).unwrap();
    fs::write(dir.join("vault.json"), SQLITE_032_VAULT).unwrap();
    let metadata: Value = serde_json::from_str(include_str!(
        "../../../tests/fixtures/rusqlite-0.32.1/metadata.json"
    ))
    .unwrap();
    let old_recovery = metadata["recovery_key"].as_str().unwrap();
    let mut state = DbState::new(dir.clone());
    state.login(SQLITE_032_PASSWORD).unwrap();
    assert!(state
        .change_password("WrongCurrentPassword!", "MigratedPassword2026!")
        .is_err());
    assert_eq!(fs::read(state.vault_path()).unwrap(), SQLITE_032_VAULT);
    let new_recovery = state
        .change_password(SQLITE_032_PASSWORD, "MigratedPassword2026!")
        .unwrap();
    assert_ne!(new_recovery, old_recovery);
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    assert!(reopened.login(SQLITE_032_PASSWORD).is_err());
    assert!(reopened
        .recover_access(old_recovery, "IncorrectRotation2026!")
        .is_err());
    reopened.login("MigratedPassword2026!").unwrap();
    assert_eq!(
        reopened
            .select("SELECT nombre_empresa FROM clientes;", vec![])
            .unwrap(),
        vec![serde_json::json!({"nombre_empresa": "Cliente Compatibilidad SL"})]
    );
    drop(reopened);
    let _ = fs::remove_dir_all(dir);
}

#[test]
fn test_pre_upgrade_backup_recovery_preserves_data_in_new_backups() {
    let dir = setup_test_dir("pre_upgrade_backup_recovery");
    let metadata: Value = serde_json::from_str(include_str!(
        "../../../tests/fixtures/rusqlite-0.32.1/metadata.json"
    ))
    .unwrap();
    let old_recovery = metadata["recovery_key"].as_str().unwrap();
    let mut state = DbState::new(dir.clone());
    state
        .restore_encrypted_backup(SQLITE_032_DATABASE, SQLITE_032_VAULT, SQLITE_032_PASSWORD)
        .unwrap();
    assert!(state
        .recover_access("RC-AAAA-AAAA-AAAA-AAAA", "RecoveredPassword2026!")
        .is_err());
    assert_eq!(fs::read(state.vault_path()).unwrap(), SQLITE_032_VAULT);
    assert_eq!(fs::read(state.enc_db_path()).unwrap(), SQLITE_032_DATABASE);
    let new_recovery = state
        .recover_access(old_recovery, "RecoveredPassword2026!")
        .unwrap();
    assert_ne!(new_recovery, old_recovery);
    assert_eq!(
        state
            .select("SELECT nombre_empresa FROM clientes;", vec![])
            .unwrap(),
        vec![serde_json::json!({"nombre_empresa": "Cliente Compatibilidad SL"})]
    );
    state
        .execute(
            "UPDATE clientes SET email = ?;",
            vec![serde_json::json!("recovered@example.invalid")],
        )
        .unwrap();
    let new_database = fs::read(state.enc_db_path()).unwrap();
    let new_vault = fs::read(state.vault_path()).unwrap();
    drop(state);

    let target = setup_test_dir("post_upgrade_backup_restore");
    let mut restored = DbState::new(target.clone());
    restored
        .restore_encrypted_backup(&new_database, &new_vault, "RecoveredPassword2026!")
        .unwrap();
    restored.login("RecoveredPassword2026!").unwrap();
    assert_eq!(
        restored
            .select("SELECT nombre_empresa, email FROM clientes;", vec![])
            .unwrap(),
        vec![
            serde_json::json!({"nombre_empresa": "Cliente Compatibilidad SL", "email": "recovered@example.invalid"})
        ]
    );
    drop(restored);
    let _ = fs::remove_dir_all(dir);
    let _ = fs::remove_dir_all(target);
}

#[test]
fn test_rusqlite_032_database_can_be_opened_updated_and_reopened() {
    let dir = setup_test_dir("rusqlite_032_open_update");
    fs::write(dir.join("comparetica.db.enc"), SQLITE_032_DATABASE).unwrap();
    fs::write(dir.join("vault.json"), SQLITE_032_VAULT).unwrap();

    let mut state = DbState::new(dir.clone());
    state.login(SQLITE_032_PASSWORD).unwrap();
    let clients = state
        .select(
            "SELECT nombre_empresa, cif, email, agente_id, estado FROM clientes;",
            vec![],
        )
        .unwrap();
    assert_eq!(
        clients,
        vec![serde_json::json!({
            "nombre_empresa": "Cliente Compatibilidad SL", "cif": "B12345674",
            "email": "fixture@example.invalid", "agente_id": null, "estado": "activo"
        })]
    );
    let tariffs = state
        .select(
            "SELECT nombre, termino_fijo, termino_variable, notas FROM tarifas_gas;",
            vec![],
        )
        .unwrap();
    assert_eq!(
        tariffs,
        vec![serde_json::json!({
            "nombre": "Gas Compatibilidad", "termino_fijo": 12.5,
            "termino_variable": 0.065125, "notas": "Acentos: energía; prueba"
        })]
    );

    let updated = state
        .execute(
            "UPDATE clientes SET email = ? WHERE cif = ?;",
            vec![
                serde_json::json!("updated@example.invalid"),
                serde_json::json!("B12345674"),
            ],
        )
        .unwrap();
    assert_eq!(updated["rowsAffected"], 1);
    state
        .execute(
            "UPDATE tarifas_gas SET termino_variable = ? WHERE id = ?;",
            vec![serde_json::json!(0.075), serde_json::json!(1)],
        )
        .unwrap();
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    reopened.login(SQLITE_032_PASSWORD).unwrap();
    assert_eq!(
        reopened
            .select("SELECT email FROM clientes;", vec![])
            .unwrap(),
        vec![serde_json::json!({"email": "updated@example.invalid"})]
    );
    assert_eq!(
        reopened
            .select("SELECT termino_variable FROM tarifas_gas;", vec![])
            .unwrap(),
        vec![serde_json::json!({"termino_variable": 0.075})]
    );
    drop(reopened);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_rusqlite_032_backup_can_replace_existing_data_and_be_reopened() {
    let dir = setup_test_dir("rusqlite_032_restore");
    let mut state = DbState::new(dir.clone());
    state.setup_master_password("TargetPassword032!").unwrap();
    state
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Datos a reemplazar');",
            vec![],
        )
        .unwrap();

    state
        .restore_encrypted_backup(SQLITE_032_DATABASE, SQLITE_032_VAULT, SQLITE_032_PASSWORD)
        .unwrap();
    assert!(!state.get_status().unwrap().is_unlocked);
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    reopened.login(SQLITE_032_PASSWORD).unwrap();
    assert_eq!(
        reopened
            .select("SELECT nombre FROM comercializadoras;", vec![])
            .unwrap(),
        vec![serde_json::json!({"nombre": "Energía Compatibilidad"})]
    );
    assert_eq!(
        reopened
            .select("SELECT nombre_empresa FROM clientes;", vec![])
            .unwrap(),
        vec![serde_json::json!({"nombre_empresa": "Cliente Compatibilidad SL"})]
    );
    drop(reopened);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_rusqlite_032_plaintext_backup_is_migrated_and_persisted_encrypted() {
    let dir = setup_test_dir("rusqlite_032_legacy_import");
    let mut state = DbState::new(dir.clone());
    state.setup_master_password(SQLITE_032_PASSWORD).unwrap();
    state
        .import_legacy_sqlite(include_bytes!(
            "../../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite"
        ))
        .unwrap();
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    reopened.login(SQLITE_032_PASSWORD).unwrap();
    let clients = reopened
        .select(
            "SELECT id, nombre_empresa, email, agente_id, estado, bloqueado_en FROM clientes;",
            vec![],
        )
        .unwrap();
    assert_eq!(
        clients,
        vec![serde_json::json!({
            "id": 73, "nombre_empresa": "Cliente Legacy SL", "email": "legacy@example.invalid",
            "agente_id": null, "estado": "activo", "bloqueado_en": null
        })]
    );
    assert!(dir.join("comparetica.db.enc").exists());
    assert!(!dir.join("comparetica.db").exists());
    drop(reopened);
    let _ = fs::remove_dir_all(&dir);
}

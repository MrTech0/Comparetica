use super::*;

#[test]
fn test_pre_upgrade_vault_password_change_preserves_existing_data() {
    let dir = setup_test_dir("pre_upgrade_password_change");
    fs::write(dir.join("comparetica.db.enc"), SQLITE_032_DATABASE).unwrap();
    fs::write(dir.join("vault.json"), SQLITE_032_VAULT).unwrap();
    let old_recovery = SQLITE_032.recovery_key;
    let new_password = test_password();
    let mut state = DbState::new(dir.clone());
    state.login(SQLITE_032.password).unwrap();
    assert!(state
        .change_password(&test_password(), &new_password)
        .is_err());
    assert_eq!(fs::read(state.vault_path()).unwrap(), SQLITE_032_VAULT);
    let new_recovery = state
        .change_password(SQLITE_032.password, &new_password)
        .unwrap();
    assert_ne!(new_recovery, old_recovery);
    assert_fresh_salts(
        &serde_json::from_slice(SQLITE_032_VAULT).unwrap(),
        &state.load_vault().unwrap().unwrap(),
    );
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    assert!(reopened.login(SQLITE_032.password).is_err());
    assert!(reopened
        .recover_access(old_recovery, &test_password())
        .is_err());
    reopened.login(&new_password).unwrap();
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
    let old_recovery = SQLITE_032.recovery_key;
    let new_password = test_password();
    let mut state = DbState::new(dir.clone());
    state
        .restore_encrypted_backup(SQLITE_032_DATABASE, SQLITE_032_VAULT, SQLITE_032.password)
        .unwrap();
    assert!(state
        .recover_access(&generate_unambiguous_recovery_key(), &new_password)
        .is_err());
    assert_eq!(fs::read(state.vault_path()).unwrap(), SQLITE_032_VAULT);
    assert_eq!(fs::read(state.enc_db_path()).unwrap(), SQLITE_032_DATABASE);
    let new_recovery = state.recover_access(old_recovery, &new_password).unwrap();
    assert_ne!(new_recovery, old_recovery);
    assert_fresh_salts(
        &serde_json::from_slice(SQLITE_032_VAULT).unwrap(),
        &state.load_vault().unwrap().unwrap(),
    );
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
        .restore_encrypted_backup(&new_database, &new_vault, &new_password)
        .unwrap();
    restored.login(&new_password).unwrap();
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
    state.login(SQLITE_032.password).unwrap();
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
    reopened.login(SQLITE_032.password).unwrap();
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
    state.setup_master_password(&test_password()).unwrap();
    state
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Datos a reemplazar');",
            vec![],
        )
        .unwrap();

    state
        .restore_encrypted_backup(SQLITE_032_DATABASE, SQLITE_032_VAULT, SQLITE_032.password)
        .unwrap();
    assert!(!state.get_status().unwrap().is_unlocked);
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    reopened.login(SQLITE_032.password).unwrap();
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
    let password = test_password();
    state.setup_master_password(&password).unwrap();
    state
        .import_legacy_sqlite(include_bytes!(
            "../../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite"
        ))
        .unwrap();
    drop(state);

    let mut reopened = DbState::new(dir.clone());
    reopened.login(&password).unwrap();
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

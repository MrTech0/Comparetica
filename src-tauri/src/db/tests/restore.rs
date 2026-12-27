use super::*;

#[test]
fn backup_preserves_the_vault_and_rejects_missing_or_corrupt_data() {
    let dir = setup_test_dir("backup_bundle");
    let state = DbState::new(dir.clone());
    fs::write(state.vault_path(), SQLITE_032_VAULT).unwrap();
    assert!(state.backup_bundle().is_err());
    fs::write(state.enc_db_path(), SQLITE_032_DATABASE).unwrap();
    let bundle: Value = serde_json::from_slice(&state.backup_bundle().unwrap()).unwrap();
    assert_eq!(
        bundle["vault"],
        serde_json::from_slice::<Value>(SQLITE_032_VAULT).unwrap()
    );
    assert_eq!(
        bundle["db_enc"],
        general_purpose::STANDARD.encode(SQLITE_032_DATABASE)
    );
    fs::write(state.vault_path(), b"{").unwrap();
    assert!(state.backup_bundle().is_err());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn test_restore_rejects_wrong_password_without_changing_active_data() {
    let source_dir = setup_test_dir("restore_source_wrong_password");
    let target_dir = setup_test_dir("restore_target_wrong_password");

    let mut source = DbState::new(source_dir.clone());
    source.setup_master_password(&test_password()).unwrap();
    source
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Source');",
            vec![],
        )
        .unwrap();
    let backup_db = fs::read(source.enc_db_path()).unwrap();
    let backup_vault = fs::read(source.vault_path()).unwrap();

    let mut target = DbState::new(target_dir.clone());
    target.setup_master_password(&test_password()).unwrap();
    target
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Target');",
            vec![],
        )
        .unwrap();
    let original_db = fs::read(target.enc_db_path()).unwrap();
    let original_vault = fs::read(target.vault_path()).unwrap();

    let result = target.restore_encrypted_backup(&backup_db, &backup_vault, &test_password());
    assert!(result.is_err());
    assert_eq!(fs::read(target.enc_db_path()).unwrap(), original_db);
    assert_eq!(fs::read(target.vault_path()).unwrap(), original_vault);
    let rows = target
        .select("SELECT nombre FROM comercializadoras;", vec![])
        .unwrap();
    assert_eq!(rows[0]["nombre"], "Target");

    drop(target);
    drop(source);
    fs::remove_dir_all(source_dir).unwrap();
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_restore_rejects_corrupted_ciphertext_without_changing_active_data() {
    let source_dir = setup_test_dir("restore_source_corrupt");
    let target_dir = setup_test_dir("restore_target_corrupt");

    let mut source = DbState::new(source_dir.clone());
    let source_password = test_password();
    source.setup_master_password(&source_password).unwrap();
    let mut backup_db = fs::read(source.enc_db_path()).unwrap();
    let backup_vault = fs::read(source.vault_path()).unwrap();
    let last = backup_db.len() - 1;
    backup_db[last] ^= 0x01;

    let mut target = DbState::new(target_dir.clone());
    target.setup_master_password(&test_password()).unwrap();
    let original_db = fs::read(target.enc_db_path()).unwrap();
    let original_vault = fs::read(target.vault_path()).unwrap();

    let result = target.restore_encrypted_backup(&backup_db, &backup_vault, &source_password);
    assert!(result.is_err());
    assert_eq!(fs::read(target.enc_db_path()).unwrap(), original_db);
    assert_eq!(fs::read(target.vault_path()).unwrap(), original_vault);

    drop(target);
    drop(source);
    fs::remove_dir_all(source_dir).unwrap();
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_restore_rejects_invalid_recovery_metadata() {
    let source_dir = setup_test_dir("restore_source_bad_recovery");
    let target_dir = setup_test_dir("restore_target_bad_recovery");

    let mut source = DbState::new(source_dir.clone());
    let source_password = test_password();
    source.setup_master_password(&source_password).unwrap();
    let backup_db = fs::read(source.enc_db_path()).unwrap();
    let mut vault: serde_json::Value =
        serde_json::from_slice(&fs::read(source.vault_path()).unwrap()).unwrap();
    vault["salt_recovery"] = serde_json::Value::String("not base64".to_string());
    let backup_vault = serde_json::to_vec(&vault).unwrap();

    let mut target = DbState::new(target_dir.clone());
    target.setup_master_password(&test_password()).unwrap();
    let original_db = fs::read(target.enc_db_path()).unwrap();
    let original_vault = fs::read(target.vault_path()).unwrap();

    assert!(target
        .restore_encrypted_backup(&backup_db, &backup_vault, &source_password)
        .is_err());
    assert_eq!(fs::read(target.enc_db_path()).unwrap(), original_db);
    assert_eq!(fs::read(target.vault_path()).unwrap(), original_vault);

    drop(target);
    drop(source);
    fs::remove_dir_all(source_dir).unwrap();
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_restore_valid_backup_replaces_data_and_can_be_unlocked() {
    let source_dir = setup_test_dir("restore_source_valid");
    let target_dir = setup_test_dir("restore_target_valid");

    let mut source = DbState::new(source_dir.clone());
    let source_password = test_password();
    source.setup_master_password(&source_password).unwrap();
    source
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Source');",
            vec![],
        )
        .unwrap();
    let backup_db = fs::read(source.enc_db_path()).unwrap();
    let backup_vault = fs::read(source.vault_path()).unwrap();

    let mut target = DbState::new(target_dir.clone());
    let target_password = test_password();
    target.setup_master_password(&target_password).unwrap();
    target
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Target');",
            vec![],
        )
        .unwrap();

    target
        .restore_encrypted_backup(&backup_db, &backup_vault, &source_password)
        .unwrap();
    assert!(!target.get_status().unwrap().is_unlocked);
    drop(target);

    let mut reopened = DbState::new(target_dir.clone());
    assert!(reopened.login(&target_password).is_err());
    reopened.login(&source_password).unwrap();
    let rows = reopened
        .select("SELECT nombre FROM comercializadoras;", vec![])
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["nombre"], "Source");

    drop(reopened);
    drop(source);
    fs::remove_dir_all(source_dir).unwrap();
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_restore_valid_backup_into_new_installation() {
    let source_dir = setup_test_dir("restore_source_first_run");
    let target_dir = setup_test_dir("restore_target_first_run");
    let mut source = DbState::new(source_dir.clone());
    let source_password = test_password();
    source.setup_master_password(&source_password).unwrap();
    source
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Source');",
            vec![],
        )
        .unwrap();
    let backup_db = fs::read(source.enc_db_path()).unwrap();
    let backup_vault = fs::read(source.vault_path()).unwrap();

    let mut target = DbState::new(target_dir.clone());
    target
        .restore_encrypted_backup(&backup_db, &backup_vault, &source_password)
        .unwrap();
    assert!(!target_dir.join("restore-in-progress.json").exists());
    drop(target);

    let mut reopened = DbState::new(target_dir.clone());
    reopened.login(&source_password).unwrap();
    let rows = reopened
        .select("SELECT nombre FROM comercializadoras;", vec![])
        .unwrap();
    assert_eq!(rows[0]["nombre"], "Source");

    drop(reopened);
    drop(source);
    fs::remove_dir_all(source_dir).unwrap();
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_restore_recovers_original_pair_after_interrupted_swap() {
    let target_dir = setup_test_dir("restore_interrupted");
    let mut target = DbState::new(target_dir.clone());
    let target_password = test_password();
    target.setup_master_password(&target_password).unwrap();
    target
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Target');",
            vec![],
        )
        .unwrap();
    let original_db = fs::read(target.enc_db_path()).unwrap();
    let original_vault = fs::read(target.vault_path()).unwrap();
    drop(target);

    fs::write(
        target_dir.join("comparetica.db.enc.restore-old"),
        &original_db,
    )
    .unwrap();
    fs::write(target_dir.join("vault.json.restore-old"), &original_vault).unwrap();
    fs::write(
        target_dir.join("restore-in-progress.json"),
        br#"{"had_db":true,"had_vault":true}"#,
    )
    .unwrap();
    fs::write(target_dir.join("comparetica.db.enc"), b"partially replaced").unwrap();

    let mut recovered = DbState::new(target_dir.clone());
    recovered.recover_interrupted_restore().unwrap();
    assert_eq!(fs::read(recovered.enc_db_path()).unwrap(), original_db);
    assert_eq!(fs::read(recovered.vault_path()).unwrap(), original_vault);
    assert!(!target_dir.join("restore-in-progress.json").exists());
    recovered.login(&target_password).unwrap();
    let rows = recovered
        .select("SELECT nombre FROM comercializadoras;", vec![])
        .unwrap();
    assert_eq!(rows[0]["nombre"], "Target");

    drop(recovered);
    fs::remove_dir_all(target_dir).unwrap();
}

#[test]
fn test_factory_reset_discards_interrupted_restore_without_resurrecting_data() {
    let dir = setup_test_dir("restore_factory_reset");
    let mut state = DbState::new(dir.clone());
    state.setup_master_password(&test_password()).unwrap();
    let original_db = fs::read(state.enc_db_path()).unwrap();
    let original_vault = fs::read(state.vault_path()).unwrap();
    drop(state);

    fs::write(dir.join("comparetica.db.enc.restore-old"), original_db).unwrap();
    fs::write(dir.join("vault.json.restore-old"), original_vault).unwrap();
    fs::write(
        dir.join("restore-in-progress.json"),
        br#"{"had_db":true,"had_vault":true}"#,
    )
    .unwrap();

    let mut state = DbState::new(dir.clone());
    crate::reset::factory_reset(&mut state).unwrap();
    state.recover_interrupted_restore().unwrap();
    assert!(!state.enc_db_path().exists());
    assert!(!state.vault_path().exists());

    drop(state);
    fs::remove_dir_all(dir).unwrap();
}

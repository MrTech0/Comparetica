use super::*;

#[test]
fn test_logout_blocks_access_and_preserves_data_for_next_login() {
    let dir = setup_test_dir("logout_relogin");
    let mut state = DbState::new(dir.clone());
    state.setup_master_password("LogoutPassword2026!").unwrap();
    let vault_before = fs::read(state.vault_path()).unwrap();
    state.conn.as_ref().unwrap().execute_batch(
        "CREATE TABLE logout_probe (value TEXT); INSERT INTO logout_probe VALUES ('saved before logout');"
    ).unwrap();

    for _ in 0..2 {
        state.logout().unwrap();
        assert!(state.conn.is_none());
        assert!(state.mdk.is_none());
        let status = state.get_status().unwrap();
        assert!(status.is_initialized);
        assert!(!status.is_unlocked);
        assert!(state
            .select("SELECT * FROM logout_probe", vec![])
            .unwrap_err()
            .contains("bloqueada"));
        assert!(state
            .execute("DELETE FROM logout_probe", vec![])
            .unwrap_err()
            .contains("bloqueada"));
        assert!(state.login("WrongPassword2026!").is_err());
        assert!(!state.get_status().unwrap().is_unlocked);
        state.login("LogoutPassword2026!").unwrap();
        let rows = state
            .select("SELECT value FROM logout_probe", vec![])
            .unwrap();
        assert_eq!(rows[0]["value"], "saved before logout");
        assert_eq!(fs::read(state.vault_path()).unwrap(), vault_before);
    }
    drop(state);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn test_logout_keeps_session_available_if_persistence_fails() {
    let dir = setup_test_dir("logout_persistence_failure");
    let mut state = DbState::new(dir.clone());
    state.open_db([8; 32]).unwrap();
    state.conn.as_ref().unwrap().execute_batch(
        "CREATE TABLE logout_probe (value TEXT); INSERT INTO logout_probe VALUES ('not yet saved');"
    ).unwrap();
    let blocked_dir = dir.join("not-a-directory");
    fs::write(&blocked_dir, b"blocked").unwrap();
    state.app_data_dir = blocked_dir;

    assert!(state.logout().is_err());
    assert!(state.conn.is_some());
    assert!(state.mdk.is_some());
    assert_eq!(
        state
            .select("SELECT value FROM logout_probe", vec![])
            .unwrap()[0]["value"],
        "not yet saved"
    );

    state.app_data_dir = dir.clone();
    state.logout().unwrap();
    drop(state);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn test_logout_already_locked_is_safe() {
    let dir = setup_test_dir("logout_locked");
    let mut state = DbState::new(dir.clone());
    state.logout().unwrap();
    state.logout().unwrap();
    assert!(state.conn.is_none());
    assert!(state.mdk.is_none());
    assert!(!state.enc_db_path().exists());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn test_recovery_keys_keep_unambiguous_format_and_are_fresh() {
    let mut seen = std::collections::HashSet::new();
    for _ in 0..32 {
        let key = generate_unambiguous_recovery_key();
        let groups: Vec<&str> = key.split('-').collect();
        assert_eq!(groups.len(), 5);
        assert_eq!(groups[0], "RC");
        for group in &groups[1..] {
            assert_eq!(group.len(), 4);
            assert!(group
                .bytes()
                .all(|byte| UNAMBIGUOUS_ALPHABET.contains(&byte)));
        }
        assert!(
            seen.insert(key),
            "Cada clave de recuperación debe ser nueva"
        );
    }
}

#[test]
fn test_repeated_encryption_uses_fresh_nonces_and_preserves_payload() {
    let key = [7u8; 32];
    let payload = b"Synthetic nonce compatibility payload";
    let first = encrypt_bytes(&key, payload).unwrap();
    let second = encrypt_bytes(&key, payload).unwrap();
    assert_eq!(first.len(), 12 + payload.len() + 16);
    assert_eq!(second.len(), 12 + payload.len() + 16);
    assert_ne!(
        &first[..12],
        &second[..12],
        "Cada cifrado debe usar un nonce nuevo"
    );
    assert_eq!(decrypt_bytes(&key, &first).unwrap(), payload);
    assert_eq!(decrypt_bytes(&key, &second).unwrap(), payload);
}

#[test]
fn test_key_derivation_matches_argon2_053_vectors() {
    let fixture: Value = serde_json::from_str(include_str!(
        "../../../tests/fixtures/argon2-0.5.3/derived-keys.json"
    ))
    .unwrap();
    for vector in fixture["vectors"].as_array().unwrap() {
        let salt = general_purpose::STANDARD
            .decode(vector["salt_base64"].as_str().unwrap())
            .unwrap();
        let key = derive_key(vector["secret"].as_str().unwrap(), &salt).unwrap();
        assert_eq!(
            general_purpose::STANDARD.encode(key),
            vector["derived_key_base64"].as_str().unwrap(),
            "La derivación debe conservar la clave de {}",
            vector["name"].as_str().unwrap()
        );
    }
}

#[test]
fn test_vault_and_login_lifecycle() {
    let dir = setup_test_dir("vault_and_login_lifecycle");

    let mut db = DbState::new(dir.clone());
    let recovery_key = db
        .setup_master_password("PasswordSegura123")
        .expect("Setup master password failed");
    let original = fs::read(db.vault_path()).unwrap();
    assert!(db.setup_master_password("OtraClave456").is_err());
    assert_eq!(fs::read(db.vault_path()).unwrap(), original);

    // Verifies recovery key starts with "RC-"
    assert!(
        recovery_key.starts_with("RC-"),
        "Recovery key must start with RC-"
    );

    // Verifies status is initialized and unlocked
    let status = db.get_status().expect("get_status failed");
    assert!(status.is_initialized, "Expected vault to be initialized");
    assert!(status.is_unlocked, "Expected vault to be unlocked");

    drop(db);

    // Recreates a new DbState on the same directory (simulating app restart)
    let mut db_restarted = DbState::new(dir.clone());

    // Verifies status before login is initialized but NOT unlocked
    let status_before = db_restarted.get_status().expect("get_status failed");
    assert!(
        status_before.is_initialized,
        "Expected vault to remain initialized"
    );
    assert!(
        !status_before.is_unlocked,
        "Expected vault to be locked before login"
    );

    // Verifies login with a wrong password fails (is_err())
    assert!(
        db_restarted.login("ContrasenaIncorrecta123").is_err(),
        "Login with wrong password should fail"
    );
    let status_after_wrong = db_restarted.get_status().expect("get_status failed");
    assert!(
        !status_after_wrong.is_unlocked,
        "Expected vault to stay locked after failed login"
    );

    // Verifies login with the correct password succeeds and unlocks the DB
    assert!(
        db_restarted.login("PasswordSegura123").is_ok(),
        "Login with correct password should succeed"
    );
    let status_after_correct = db_restarted.get_status().expect("get_status failed");
    assert!(
        status_after_correct.is_unlocked,
        "Expected vault to be unlocked after successful login"
    );

    drop(db_restarted);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_recovery_key_flow() {
    let dir = setup_test_dir("recovery_key_flow");

    // Sets up master password and gets initial recovery key
    let mut db = DbState::new(dir.clone());
    let initial_recovery_key = db
        .setup_master_password("PasswordSegura123")
        .expect("Setup master password failed");
    assert!(
        initial_recovery_key.starts_with("RC-"),
        "Recovery key must start with RC-"
    );

    drop(db);

    // Recreates DbState and calls recover_access with the original recovery key and a new password ("NuevaPassword456")
    let mut db_recovered = DbState::new(dir.clone());
    let new_recovery_key = db_recovered
        .recover_access(&initial_recovery_key, "NuevaPassword456")
        .expect("recover_access failed");

    // Asserts that a new recovery key is returned and is different from the original
    assert!(
        new_recovery_key.starts_with("RC-"),
        "New recovery key must start with RC-"
    );
    assert_ne!(
        new_recovery_key, initial_recovery_key,
        "New recovery key must differ from the original key"
    );

    drop(db_recovered);

    // Asserts that the original recovery key can no longer be used (rotation / invalidation)
    let mut db_verify = DbState::new(dir.clone());
    let old_recovery_attempt =
        db_verify.recover_access(&initial_recovery_key, "TerceraPassword789");
    assert!(
        old_recovery_attempt.is_err(),
        "Old recovery key must be invalidated"
    );

    // Old password must also fail
    assert!(
        db_verify.login("PasswordSegura123").is_err(),
        "Old master password must fail"
    );

    // Asserts that login with the new password succeeds
    let new_login_result = db_verify.login("NuevaPassword456");
    assert!(
        new_login_result.is_ok(),
        "Login with new password must succeed"
    );
    let status = db_verify.get_status().expect("get_status failed");
    assert!(
        status.is_unlocked,
        "Database should be unlocked after login with new password"
    );

    drop(db_verify);
    let _ = fs::remove_dir_all(&dir);
}

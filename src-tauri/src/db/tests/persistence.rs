use super::*;

#[test]
fn test_persistence_roundtrip_integrity() {
    let dir = setup_test_dir("persistence_roundtrip_integrity");

    // Sets up master password
    let mut db = DbState::new(dir.clone());
    let _recovery = db
        .setup_master_password("PasswordSegura123")
        .expect("Setup master password failed");

    // Executes an INSERT query:
    // INSERT INTO comercializadoras (nombre) VALUES (?); with param Comercializadora Test S.L.
    // Asserts rowsAffected == 1
    let insert_res = db
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES (?);",
            vec![serde_json::json!("Comercializadora Test S.L.")],
        )
        .expect("INSERT into comercializadoras failed");

    let rows_affected = insert_res
        .get("rowsAffected")
        .and_then(|v| v.as_i64())
        .expect("rowsAffected must be an integer");
    assert_eq!(rows_affected, 1, "Expected exactly 1 row affected");

    drop(db);

    // Simulates app restart: recreates DbState on same dir, logs in with master password
    let mut db_restart = DbState::new(dir.clone());
    db_restart
        .login("PasswordSegura123")
        .expect("Login after restart failed");

    // Executes SELECT query:
    // SELECT nombre FROM comercializadoras WHERE nombre = ?; with param Comercializadora Test S.L.
    // Asserts 1 row returned and nombre matches
    let select_res = db_restart
        .select(
            "SELECT nombre FROM comercializadoras WHERE nombre = ?;",
            vec![serde_json::json!("Comercializadora Test S.L.")],
        )
        .expect("SELECT from comercializadoras failed");

    assert_eq!(select_res.len(), 1, "Expected exactly 1 record returned");
    let returned_nombre = select_res[0]
        .get("nombre")
        .and_then(|v| v.as_str())
        .expect("nombre should be a string");
    assert_eq!(returned_nombre, "Comercializadora Test S.L.");

    drop(db_restart);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_atomic_persistence_and_empty_file_handling() {
    let test_id = Uuid::new_v4().to_string();
    let test_dir = std::env::temp_dir().join(format!("comparetica_test_atomic_{}", test_id));
    let _ = fs::create_dir_all(&test_dir);

    let mut state = DbState::new(test_dir.clone());
    let pwd = "Password123!";
    let _rec = state.setup_master_password(pwd).unwrap();

    // 1. Verificar que persist_db generó comparetica.db.enc y NO dejó .enc.tmp
    let enc_file = test_dir.join("comparetica.db.enc");
    let tmp_file = test_dir.join("comparetica.db.enc.tmp");

    assert!(
        enc_file.exists(),
        "comparetica.db.enc debe existir tras setup"
    );
    assert!(
        !tmp_file.exists(),
        "comparetica.db.enc.tmp no debe quedar en disco tras persistir"
    );
    assert!(
        fs::metadata(&enc_file).unwrap().len() > 0,
        "El archivo cifrado no debe estar vacío"
    );

    // 2. Insertar registros y re-persistir asegurando atomicidad
    state
        .execute(
            "INSERT INTO comercializadoras (nombre) VALUES ('Test Atomic S.L.');",
            vec![],
        )
        .unwrap();
    assert!(
        !tmp_file.exists(),
        "El archivo temporal no debe existir tras execute"
    );

    // 3. Crear artificialmente un .enc.tmp huérfano y verificar que open_db lo limpia
    fs::write(&tmp_file, b"stale tmp file").unwrap();
    assert!(tmp_file.exists());

    // Cargar vault y abrir db para probar limpieza de .tmp
    let vault = state.load_vault().unwrap().unwrap();
    let salt_p = general_purpose::STANDARD
        .decode(&vault.salt_password)
        .unwrap();
    let key_p = derive_key(pwd, &salt_p).unwrap();
    let mdk_bytes = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password).unwrap();
    let mut mdk = [0u8; 32];
    mdk.copy_from_slice(&mdk_bytes);

    let mut fresh_state = DbState::new(test_dir.clone());
    fresh_state.open_db(mdk).unwrap();
    assert!(
        !tmp_file.exists(),
        "open_db debe limpiar cualquier .enc.tmp huérfano existente"
    );

    // 4. Simular un archivo de 0 bytes en un directorio limpio y verificar rechazo explícito
    let empty_test_dir = std::env::temp_dir().join(format!("comparetica_test_empty_{}", test_id));
    let _ = fs::create_dir_all(&empty_test_dir);
    let empty_enc = empty_test_dir.join("comparetica.db.enc");
    fs::write(&empty_enc, b"").unwrap();

    let mut empty_state = DbState::new(empty_test_dir.clone());
    let fake_mdk = [7u8; 32];
    let open_res = empty_state.open_db(fake_mdk);

    assert!(
        open_res.is_err(),
        "open_db debe fallar si el archivo cifrado tiene 0 bytes"
    );
    let err_msg = open_res.err().unwrap();
    assert!(
        err_msg.contains("0 bytes"),
        "El mensaje de error debe indicar archivo vacío: {}",
        err_msg
    );

    let _ = fs::remove_dir_all(test_dir);
    let _ = fs::remove_dir_all(empty_test_dir);
}

#[test]
fn test_ajustes_table_lifecycle_and_persistence() {
    let test_id = Uuid::new_v4().to_string();
    let test_dir = std::env::temp_dir().join(format!("comparetica_test_ajustes_{}", test_id));
    let _ = fs::create_dir_all(&test_dir);

    let mut state = DbState::new(test_dir.clone());
    let pwd = "Password123!";
    let _rec = state.setup_master_password(pwd).unwrap();

    // 1. Insertar y actualizar ajustes
    let insert_res = state.execute(
        "INSERT INTO ajustes (clave, valor) VALUES ('company_config', '{\"nombre\":\"Test S.L.\"}');",
        vec![]
    );
    assert!(
        insert_res.is_ok(),
        "Debe permitir insertar en la tabla ajustes"
    );

    let rows = state
        .select(
            "SELECT valor FROM ajustes WHERE clave = 'company_config';",
            vec![],
        )
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(
        rows[0].get("valor").unwrap().as_str(),
        Some("{\"nombre\":\"Test S.L.\"}")
    );

    // 2. Probar persistencia y recuperación tras reinicio de estado
    let vault = state.load_vault().unwrap().unwrap();
    let salt_p = general_purpose::STANDARD
        .decode(&vault.salt_password)
        .unwrap();
    let key_p = derive_key(pwd, &salt_p).unwrap();
    let mdk_bytes = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password).unwrap();
    let mut mdk = [0u8; 32];
    mdk.copy_from_slice(&mdk_bytes);

    drop(state);

    let mut restarted_state = DbState::new(test_dir.clone());
    restarted_state.open_db(mdk).unwrap();

    let recovered_rows = restarted_state
        .select(
            "SELECT valor FROM ajustes WHERE clave = 'company_config';",
            vec![],
        )
        .unwrap();
    assert_eq!(recovered_rows.len(), 1);
    assert_eq!(
        recovered_rows[0].get("valor").unwrap().as_str(),
        Some("{\"nombre\":\"Test S.L.\"}")
    );

    let _ = fs::remove_dir_all(test_dir);
}

#[test]
fn test_direct_bytes_encryption_and_in_memory_legacy_import() {
    // 1. Verificar primitivas de cifrado/descifrado directo en bytes
    let mut test_key = [0u8; 32];
    rng().fill_bytes(&mut test_key);
    let sample_payload = b"Prueba de cifrado directo en bytes sin Base64";

    let encrypted_bytes =
        encrypt_bytes(&test_key, sample_payload).expect("encrypt_bytes debe tener éxito");
    // Debe tener 12 bytes de nonce + ciphertext (payload + 16 bytes de tag Poly1305/GCM)
    assert_eq!(encrypted_bytes.len(), 12 + sample_payload.len() + 16);

    let decrypted_bytes =
        decrypt_bytes(&test_key, &encrypted_bytes).expect("decrypt_bytes debe tener éxito");
    assert_eq!(decrypted_bytes, sample_payload);

    // Corrupción de datos debe provocar fallo en decrypt_bytes
    let mut corrupted_bytes = encrypted_bytes.clone();
    corrupted_bytes[15] ^= 0xFF;
    assert!(
        decrypt_bytes(&test_key, &corrupted_bytes).is_err(),
        "Datos alterados deben fallar el descifrado"
    );

    // 2. Verificar importación de SQLite legacy 100% en memoria
    let test_id = Uuid::new_v4().to_string();
    let test_dir = std::env::temp_dir().join(format!("comparetica_test_legacy_import_{}", test_id));
    let _ = fs::create_dir_all(&test_dir);

    let mut state = DbState::new(test_dir.clone());
    let pwd = "MasterPassword2026!";
    let _ = state.setup_master_password(pwd).unwrap();

    // Crear una base de datos SQLite legacy en memoria y serializarla a bytes
    let mut legacy_conn = Connection::open_in_memory().unwrap();
    legacy_conn
        .execute(
            "CREATE TABLE legacy_clientes (id INTEGER PRIMARY KEY, nombre TEXT);",
            [],
        )
        .unwrap();
    legacy_conn
        .execute(
            "INSERT INTO legacy_clientes (nombre) VALUES ('Cliente Migrado SL');",
            [],
        )
        .unwrap();
    let legacy_bytes = legacy_conn.serialize("main").unwrap().to_vec();
    drop(legacy_conn);

    // Importar usando el método optimizado en memoria
    let import_res = state.import_legacy_sqlite(&legacy_bytes);
    assert!(
        import_res.is_ok(),
        "import_legacy_sqlite debe importar con éxito"
    );

    // Verificar que NUNCA se creó temp_legacy_import.db en disco
    let temp_legacy_file = test_dir.join("temp_legacy_import.db");
    assert!(
        !temp_legacy_file.exists(),
        "temp_legacy_import.db no debe existir en disco"
    );

    // Verificar que los datos legacy están disponibles en la conexión activa
    let rows = state
        .select("SELECT nombre FROM legacy_clientes;", vec![])
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(
        rows[0].get("nombre").unwrap().as_str(),
        Some("Cliente Migrado SL")
    );

    // 3. Verificar persistencia cifrada directa tras importación
    let vault = state.load_vault().unwrap().unwrap();
    let salt_p = general_purpose::STANDARD
        .decode(&vault.salt_password)
        .unwrap();
    let key_p = derive_key(pwd, &salt_p).unwrap();
    let mdk_bytes = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password).unwrap();
    let mut mdk = [0u8; 32];
    mdk.copy_from_slice(&mdk_bytes);

    drop(state);

    // Reabrir estado con open_db (usando decrypt_bytes directo)
    let mut reopened_state = DbState::new(test_dir.clone());
    reopened_state.open_db(mdk).unwrap();

    let reopened_rows = reopened_state
        .select("SELECT nombre FROM legacy_clientes;", vec![])
        .unwrap();
    assert_eq!(reopened_rows.len(), 1);
    assert_eq!(
        reopened_rows[0].get("nombre").unwrap().as_str(),
        Some("Cliente Migrado SL")
    );

    let _ = fs::remove_dir_all(test_dir);
}

#[test]
fn test_cliente_estado_columns_and_migration() {
    let test_id = Uuid::new_v4().to_string();
    let test_dir = std::env::temp_dir().join(format!("comparetica_test_estado_{}", test_id));
    let _ = fs::create_dir_all(&test_dir);

    let mut state = DbState::new(test_dir.clone());
    let pwd = "Password123!";
    let _ = state.setup_master_password(pwd).unwrap();

    // 1. Insertar cliente sin especificar estado (debe ser 'activo' por defecto)
    let insert_res = state.execute(
        "INSERT INTO clientes (nombre_empresa, cif, email) VALUES ('Cliente Activo SL', 'B11111111', 'test@activo.com');",
        vec![]
    );
    assert!(insert_res.is_ok(), "Debe insertar cliente correctamente");

    let rows = state.select("SELECT id, estado, bloqueado_en, bloqueado_hasta FROM clientes WHERE cif = 'B11111111';", vec![]).unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].get("estado").unwrap().as_str(), Some("activo"));
    assert!(rows[0].get("bloqueado_en").unwrap().is_null());
    assert!(rows[0].get("bloqueado_hasta").unwrap().is_null());

    // 2. Actualizar a estado 'bloqueado' con fechas LOPD
    let client_id = rows[0].get("id").unwrap().as_i64().unwrap();
    let update_res = state.execute(
        "UPDATE clientes SET estado = 'bloqueado', bloqueado_en = '2026-09-20T00:00:00Z', bloqueado_hasta = '2032-09-20' WHERE id = ?;",
        vec![serde_json::Value::from(client_id)]
    );
    assert!(update_res.is_ok(), "Debe actualizar estado y fechas LOPD");

    let updated_rows = state
        .select(
            "SELECT estado, bloqueado_en, bloqueado_hasta FROM clientes WHERE id = ?;",
            vec![serde_json::Value::from(client_id)],
        )
        .unwrap();
    assert_eq!(updated_rows.len(), 1);
    assert_eq!(
        updated_rows[0].get("estado").unwrap().as_str(),
        Some("bloqueado")
    );
    assert_eq!(
        updated_rows[0].get("bloqueado_en").unwrap().as_str(),
        Some("2026-09-20T00:00:00Z")
    );
    assert_eq!(
        updated_rows[0].get("bloqueado_hasta").unwrap().as_str(),
        Some("2032-09-20")
    );

    let _ = fs::remove_dir_all(test_dir);
}

#[test]
fn vault_save_preserves_previous_file_on_failure_and_replaces_an_interrupted_write() {
    let dir = setup_test_dir("vault_atomic_save");
    let state = DbState::new(dir.clone());
    fs::write(state.vault_path(), SQLITE_032_VAULT).unwrap();
    let previous_bytes = fs::read(state.vault_path()).unwrap();
    let previous_config = state.load_vault().unwrap().unwrap();
    let mut replacement = previous_config.clone();
    replacement.is_initialized = false;
    let temporary_path = dir.join("vault.json.tmp");

    // Un destino temporal no escribible debe conservar intacta la bóveda anterior.
    fs::create_dir(&temporary_path).unwrap();
    let failed_save = state.save_vault(&replacement);
    let bytes_after_failure = fs::read(state.vault_path()).unwrap();
    fs::remove_dir(&temporary_path).unwrap();
    assert!(
        failed_save.is_err(),
        "El guardado debe comunicar el fallo de escritura"
    );
    assert_eq!(bytes_after_failure, previous_bytes);

    // Una escritura temporal interrumpida no debe impedir leer o volver a guardar.
    fs::write(&temporary_path, b"{\"is_initialized\":").unwrap();
    assert_eq!(
        serde_json::to_value(state.load_vault().unwrap().unwrap()).unwrap(),
        serde_json::to_value(previous_config).unwrap()
    );
    state.save_vault(&replacement).unwrap();
    assert_eq!(
        serde_json::to_value(state.load_vault().unwrap().unwrap()).unwrap(),
        serde_json::to_value(replacement).unwrap()
    );
    assert!(!temporary_path.exists());
    fs::remove_dir_all(dir).unwrap();
}

use super::*;

#[test]
fn failed_write_cannot_bypass_persistence_using_select() {
    let dir = setup_test_dir("read_only");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    let result = state.select(
        "INSERT INTO agentes (nombre) VALUES ('Cambio') RETURNING id",
        vec![],
    );
    let rows = state.select("SELECT nombre FROM agentes", vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert!(result.is_err());
    assert!(rows.is_empty());
}

#[test]
fn failed_batch_rolls_back_sql_and_disk_errors_before_retry() {
    let dir = setup_test_dir("transaction");
    let mut state = DbState::new(dir.clone());
    let mdk = rand::random();
    state.open_db(mdk).unwrap();
    let original = fs::read(state.enc_db_path()).unwrap();
    let batch = |id| {
        vec![
            SqlStatement {
                query: "INSERT INTO clientes (nombre_empresa,cif) VALUES (?,?)".into(),
                params: vec!["Ficticio".into(), "PRUEBA".into()],
                expected_rows: None,
            },
            SqlStatement {
                query: "INSERT INTO puntos_suministro (cliente_id,cups) VALUES (?,?)".into(),
                params: vec![Value::from(id), "ES-FICTICIO".into()],
                expected_rows: None,
            },
        ]
    };
    let query = "SELECT cif FROM clientes";
    assert!(state
        .execute_batch(batch(99))
        .unwrap_err()
        .contains("FOREIGN KEY"));
    assert!(state.select(query, vec![]).unwrap().is_empty());
    let blocker = state.enc_db_path().with_extension("enc.tmp");
    fs::create_dir(&blocker).unwrap();
    assert!(state.execute_batch(batch(1)).is_err());
    assert_eq!(fs::read(state.enc_db_path()).unwrap(), original);
    assert!(state.select(query, vec![]).unwrap().is_empty());
    fs::remove_dir(blocker).unwrap();
    state.execute_batch(batch(1)).unwrap();
    drop(state);
    let mut reopened = DbState::new(dir.clone());
    reopened.open_db(mdk).unwrap();
    let rows = reopened
        .select(
            "SELECT cif, p.cups FROM clientes c JOIN puntos_suministro p ON p.cliente_id = c.id",
            vec![],
        )
        .unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(
        rows,
        vec![serde_json::json!({"cif":"PRUEBA","cups":"ES-FICTICIO"})]
    );
}

#[test]
fn failed_write_is_not_visible_or_saved_by_a_later_operation() {
    let dir = setup_test_dir("write_retry");
    let mut state = DbState::new(dir.clone());
    fs::write(state.vault_path(), SQLITE_032_VAULT).unwrap();
    fs::write(state.enc_db_path(), SQLITE_032_DATABASE).unwrap();
    state.login(SQLITE_032.password).unwrap();
    let original = fs::read(state.enc_db_path()).unwrap();
    let query = "SELECT nombre FROM agentes WHERE nombre = 'Agente de prueba'";
    let insert = "INSERT INTO agentes (nombre) VALUES ('Agente de prueba')";
    let blocker = state.enc_db_path().with_extension("enc.tmp");
    fs::create_dir(&blocker).unwrap();
    let error = state.execute(insert, vec![]).unwrap_err();
    let pending = state.select(query, vec![]).unwrap();
    let unchanged = fs::read(state.enc_db_path()).unwrap() == original;
    fs::remove_dir(blocker).unwrap();

    // Una operación distinta tampoco debe acabar guardando la que falló.
    state
        .execute(
            "INSERT INTO ajustes (clave, valor) VALUES ('prueba', '1')",
            vec![],
        )
        .unwrap();
    state.logout().unwrap();
    state.login(SQLITE_032.password).unwrap();
    let after_reopen = state.select(query, vec![]).unwrap();
    state.execute(insert, vec![]).unwrap();
    state.logout().unwrap();
    state.login(SQLITE_032.password).unwrap();
    let after_retry = state.select(query, vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert!(error.contains("temporal"), "{error}");
    assert!(unchanged);
    assert!(pending.is_empty(), "Cambio rechazado visible: {pending:?}");
    assert!(
        after_reopen.is_empty(),
        "Cambio rechazado guardado: {after_reopen:?}"
    );
    assert_eq!(after_retry.len(), 1);
}

#[test]
fn failed_imports_can_be_retried_without_duplicate_or_partial_rows() {
    let dir = setup_test_dir("batch_retry");
    let mut state = DbState::new(dir.clone());
    fs::write(
        state.legacy_db_path(),
        include_bytes!("../../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite"),
    )
    .unwrap();
    let mdk = rand::random();
    state.open_db(mdk).unwrap();
    let clients = || {
        vec![ClienteImportRow {
            nombre_empresa: "Cliente ficticio".into(),
            cif: "FICTICIO".into(),
            representante: None,
            email: None,
            cups: Some("ES-FICTICIO".into()),
            agente_id: None,
            agente_nombre: None,
            tipo_energia: None,
            fecha_firma: None,
            fecha_vencimiento: None,
        }]
    };
    let renewals = || {
        vec![RenovacionImportRow {
            cliente_id: 73,
            tipo_energia: None,
            cups: None,
            comercializadora_actual: None,
            tarifa_actual: None,
            fecha_firma: "2026-01-01".into(),
            duracion_meses: None,
            fecha_vencimiento: "2027-01-01".into(),
            notas: None,
        }]
    };
    let counts = |db: &DbState| {
        db.select(
            "SELECT (SELECT count(*) FROM clientes WHERE cif = 'FICTICIO') AS clientes,
                (SELECT count(*) FROM puntos_suministro WHERE cups = 'ES-FICTICIO') AS puntos,
                (SELECT count(*) FROM renovaciones WHERE cliente_id = 73) AS renovaciones",
            vec![],
        )
        .unwrap()
    };
    let before = counts(&state);
    let blocker = state.enc_db_path().with_extension("enc.tmp");
    fs::create_dir(&blocker).unwrap();
    assert!(state.import_clientes_batch(clients(), false).is_err());
    assert!(state.import_renovaciones_batch(renewals()).is_err());
    let pending = counts(&state);
    fs::remove_dir(blocker).unwrap();
    let retry = state.import_clientes_batch(clients(), false).unwrap();
    state.import_renovaciones_batch(renewals()).unwrap();
    state.logout().unwrap();
    state.open_db(mdk).unwrap();
    let persisted = counts(&state);
    let fk = state.select("PRAGMA foreign_keys", vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(pending, before);
    assert_eq!(retry, (1, 0, 0));
    assert_eq!(
        persisted[0],
        serde_json::json!({"clientes":1,"puntos":1,"renovaciones":1})
    );
    assert_eq!(fk[0]["foreign_keys"], 1);
}

#[test]
fn failed_migration_preserves_plaintext_until_encrypted_write_succeeds() {
    let dir = setup_test_dir("migration_retry");
    let mut state = DbState::new(dir.clone());
    let original = include_bytes!("../../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite");
    fs::write(state.legacy_db_path(), original).unwrap();
    let blocker = state.enc_db_path().with_extension("enc.tmp");
    fs::create_dir(&blocker).unwrap();
    let mdk = rand::random();
    assert!(state.open_db(mdk).is_err());
    assert_eq!(fs::read(state.legacy_db_path()).unwrap(), original);
    assert!(state.conn.is_none() && state.mdk.is_none());
    fs::remove_dir(blocker).unwrap();
    state.open_db(mdk).unwrap();
    assert!(!state.legacy_db_path().exists());
    assert!(state.enc_db_path().is_file());
    state.logout().unwrap();
    state.open_db(mdk).unwrap();
    assert_eq!(
        state.select("SELECT id FROM clientes", vec![]).unwrap()[0]["id"],
        73
    );
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn failed_plaintext_import_does_not_replace_the_active_session() {
    let dir = setup_test_dir("import_retry");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    let original = fs::read(state.enc_db_path()).unwrap();
    let blocker = state.enc_db_path().with_extension("enc.tmp");
    fs::create_dir(&blocker).unwrap();
    let bytes = include_bytes!("../../../tests/fixtures/rusqlite-0.32.1/legacy.sqlite");
    assert!(state.import_legacy_sqlite(bytes).is_err());
    assert!(state
        .select("SELECT id FROM clientes", vec![])
        .unwrap()
        .is_empty());
    assert_eq!(fs::read(state.enc_db_path()).unwrap(), original);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn guarded_batch_rolls_back_if_the_target_changed() {
    let dir = setup_test_dir("guarded_delete");
    let mut db = DbState::new(dir.clone());
    let mdk = rand::random();
    db.open_db(mdk).unwrap();
    db.execute(
        "INSERT INTO clientes (nombre_empresa,cif) VALUES ('Uno','A'),('Dos','B')",
        vec![],
    )
    .unwrap();
    let original = fs::read(db.enc_db_path()).unwrap();
    let batch = |sql: &str| {
        serde_json::from_value(serde_json::json!([
            {"query":"INSERT INTO agentes (nombre) VALUES ('Temporal')","params":[]},
            {"query":sql,"params":[],"expected_rows":1}
        ]))
        .unwrap()
    };
    for sql in ["DELETE FROM clientes WHERE id=99", "DELETE FROM clientes"] {
        let result = db.execute_batch(batch(sql));
        assert_eq!(result.unwrap_err(), "DB_UNEXPECTED_ROWS");
        assert_eq!(fs::read(db.enc_db_path()).unwrap(), original);
        assert!(db
            .select("SELECT id FROM agentes", vec![])
            .unwrap()
            .is_empty());
    }
    db.execute_batch(batch("DELETE FROM clientes WHERE id=1"))
        .unwrap();
    db.open_db(mdk).unwrap();
    let rows = db.select("SELECT cif FROM clientes", vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(rows, vec![serde_json::json!({"cif":"B"})]);
}

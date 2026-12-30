use super::*;

#[test]
fn ordinary_imports_respect_restrictions_and_do_not_create_partial_renewals() {
    let dir = setup_test_dir("restricted_imports");
    let mut db = DbState::new(dir.clone());
    let key = rand::random();
    db.open_db(key).unwrap();
    db.execute(
        "INSERT INTO clientes (id,nombre_empresa,cif,estado,bloqueado_en) VALUES
        (1,'Uno','U1','activo','?'),(2,'Dos','U2','bloqueado',NULL),(3,'Tres','U3','activo',NULL)",
        vec![],
    )
    .unwrap();
    let renewal = |cliente_id| RenovacionImportRow {
        cliente_id,
        tipo_energia: None,
        cups: None,
        comercializadora_actual: None,
        tarifa_actual: None,
        fecha_firma: "2026-01-01".into(),
        duracion_meses: None,
        fecha_vencimiento: "2027-01-01".into(),
        notas: None,
    };
    for protected in [1, 2] {
        assert!(db
            .import_renovaciones_batch(vec![renewal(3), renewal(protected)])
            .is_err());
    }
    assert!(db
        .select("SELECT id FROM renovaciones", vec![])
        .unwrap()
        .is_empty());
    assert_eq!(db.import_renovaciones_batch(vec![renewal(3)]).unwrap(), 1);
    let counts = db
        .import_clientes_batch(
            vec![
                csv_row("U1", "Reservado"),
                csv_row("U2", "Reservado"),
                csv_row("U3", "Ejemplo"),
            ],
            true,
        )
        .unwrap();
    assert_eq!(counts, (0, 1, 2));
    db.logout().unwrap();
    db.open_db(key).unwrap();
    assert!(db
        .select("SELECT id FROM renovaciones WHERE cliente_id<>3", vec![])
        .unwrap()
        .is_empty());
    assert_eq!(
        db.select(
            "SELECT id FROM clientes WHERE nombre_empresa IN ('Uno','Dos')",
            vec![]
        )
        .unwrap()
        .len(),
        2
    );
    assert!(db
        .select("SELECT id FROM agentes WHERE nombre='Reservado'", vec![])
        .unwrap()
        .is_empty());
    assert!(db
        .select(
            "SELECT id FROM puntos_suministro WHERE cliente_id<>3",
            vec![]
        )
        .unwrap()
        .is_empty());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn report_access_checks_owner_recipient_safeguard_and_late_block() {
    let dir = setup_test_dir("restricted_reports");
    let mut db = DbState::new(dir.clone());
    db.open_db(rand::random()).unwrap();
    db.execute("INSERT INTO clientes (id,nombre_empresa,cif,email) VALUES (1,'Uno','U1','uno@example.invalid'),(2,'Dos','U2',NULL)",vec![]).unwrap();
    db.execute(r#"INSERT INTO comparativas(id,cliente_nombre,tipo_energia,datos_cliente_json) VALUES(5,'Uno','LUZ','{"clientId":1}')"#,vec![]).unwrap();
    assert!(db.check_report_access(5, 1, None).is_ok());
    assert!(db
        .check_report_access(5, 1, Some("uno@example.invalid"))
        .is_ok());
    assert!(db.check_report_access(5, 2, None).is_err());
    assert!(db
        .check_report_access(5, 1, Some("otro@example.invalid"))
        .is_err());
    db.execute(
        "INSERT INTO resguardos_comparativas(comparativa_id,cliente_id) VALUES(5,2)",
        vec![],
    )
    .unwrap();
    assert!(db.check_report_access(5, 1, None).is_err());
    db.execute("DELETE FROM resguardos_comparativas", vec![])
        .unwrap();
    db.execute("UPDATE clientes SET bloqueado_hasta='?' WHERE id=1", vec![])
        .unwrap();
    assert!(db.check_report_access(5, 1, None).is_err());
    db.execute(
        "UPDATE clientes SET estado='bloqueado',bloqueado_hasta=NULL WHERE id=1",
        vec![],
    )
    .unwrap();
    assert!(db
        .check_report_access(5, 1, Some("uno@example.invalid"))
        .is_err());
    fs::remove_dir_all(dir).unwrap();
}

fn csv_row(cif: &str, agent: &str) -> ClienteImportRow {
    serde_json::from_value(serde_json::json!({
        "cif": cif, "nombre_empresa": "Cliente CSV", "agente_nombre": agent,
        "cups": " ES0031000000000002ab ", "fecha_firma": "2027-01-31",
        "fecha_vencimiento": "2028-01-31"
    }))
    .unwrap()
}

#[test]
fn csv_does_not_substitute_the_default_agent_when_the_insert_fails() {
    let dir = setup_test_dir("csv_new_agent");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    state
        .execute(
            "INSERT INTO agentes (nombre) VALUES ('Predeterminado')",
            vec![],
        )
        .unwrap();
    state.execute("CREATE TRIGGER espera BEFORE INSERT ON agentes BEGIN SELECT RAISE(ABORT,'fallo al crear agente'); END",vec![]).unwrap();
    let file = || vec![csv_row("B12345674", "Equipo")];
    let failure = state.import_clientes_batch(file(), false);
    let before = state.select("SELECT cif FROM clientes", vec![]).unwrap();
    state.execute("DROP TRIGGER espera", vec![]).unwrap();
    state.import_clientes_batch(file(), false).unwrap();
    let after=state.select("SELECT nombre FROM agentes JOIN clientes ON agente_id=agentes.id WHERE cif='B12345674'",vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert!(failure.unwrap_err().contains("fallo al crear agente"));
    assert!(before.is_empty());
    assert_eq!(after, vec![serde_json::json!({"nombre":"Equipo"})]);
}

#[test]
fn csv_skips_duplicates_before_creating_agents_points_or_contracts() {
    let dir = setup_test_dir("csv_skip");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    state
        .execute(
            "INSERT INTO clientes (nombre_empresa,cif) VALUES ('Anterior','b-12345674')",
            vec![],
        )
        .unwrap();
    let result = state
        .import_clientes_batch(
            vec![
                csv_row("B12345674", "Omitido"),
                csv_row("X 1234567 L", "María"),
                csv_row("x1234567l", "Otro"),
            ],
            false,
        )
        .unwrap();
    let rows=state.select("SELECT c.cif, a.nombre, p.cups, r.fecha_vencimiento FROM clientes c JOIN agentes a ON c.agente_id=a.id JOIN puntos_suministro p ON p.cliente_id=c.id JOIN renovaciones r ON r.cliente_id=c.id",vec![]).unwrap();
    let agents = state.select("SELECT nombre FROM agentes", vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(result, (1, 0, 2));
    assert_eq!(agents.len(), 1);
    assert_eq!(
        rows,
        vec![
            serde_json::json!({"cif":"X1234567L","nombre":"María","cups":"ES0031000000000002AB","fecha_vencimiento":"2028-01-31"})
        ]
    );
}

#[test]
fn csv_preserves_unmapped_values_and_existing_gas_on_repeat_update() {
    let dir = setup_test_dir("csv_repeat");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    state
        .execute(
            "INSERT INTO agentes (id,nombre) VALUES (10,'Ana'),(11,'Berta')",
            vec![],
        )
        .unwrap();
    state.execute("INSERT INTO clientes (id,nombre_empresa,cif,email,agente_id,cups) VALUES (1,'Anterior','B12345674','correo',11,'ES0031000000000002AB')", vec![]).unwrap();
    state.execute("INSERT INTO puntos_suministro(cliente_id,cups,tipo_energia) VALUES (1,'ES0031000000000002AB','GAS')",vec![]).unwrap();
    for _ in 0..2 {
        state
            .import_clientes_batch(vec![csv_row("B12345674", "")], true)
            .unwrap();
    }
    let mut partial = csv_row("B12345674", "");
    partial.cups = None;
    state.import_clientes_batch(vec![partial], true).unwrap();
    let rows=state.select("SELECT c.email,c.agente_id,c.cups,r.tipo_energia FROM clientes c JOIN renovaciones r ON r.cliente_id=c.id JOIN puntos_suministro p ON p.cliente_id=c.id",vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(
        rows,
        vec![
            serde_json::json!({"email":"correo","agente_id":11,"cups":"ES0031000000000002AB","tipo_energia":"Gas"})
        ]
    );
}

#[test]
fn csv_failed_renewal_rolls_back_whole_file_and_allows_retry() {
    let dir = setup_test_dir("csv_retry");
    let mut state = DbState::new(dir.clone());
    let mdk = rand::random();
    state.open_db(mdk).unwrap();
    state.execute("CREATE TRIGGER blocked BEFORE INSERT ON renovaciones WHEN NEW.cliente_id=2 BEGIN SELECT RAISE(ABORT, 'contrato rechazado'); END", vec![]).unwrap();
    let file = || {
        vec![
            csv_row("B12345674", "María"),
            csv_row("X1234567L", " MARÍA "),
        ]
    };
    let counts = |db: &DbState| {
        db.select("SELECT (SELECT count(*) FROM clientes) AS c,(SELECT count(*) FROM agentes) AS a,(SELECT count(*) FROM puntos_suministro) AS p,(SELECT count(*) FROM renovaciones) AS r", vec![]).unwrap()
    };
    let before = counts(&state);
    let failure = state.import_clientes_batch(file(), false);
    let after = counts(&state);
    state.execute("DROP TRIGGER blocked", vec![]).unwrap();
    state.import_clientes_batch(file(), false).unwrap();
    state.logout().unwrap();
    state.open_db(mdk).unwrap();
    let persisted = counts(&state);
    fs::remove_dir_all(dir).unwrap();
    assert!(failure.unwrap_err().contains("contrato rechazado"));
    assert_eq!(after, before);
    assert_eq!(
        persisted,
        vec![serde_json::json!({"c":2,"a":1,"p":2,"r":2})]
    );
}

#[test]
fn csv_rejects_ambiguous_agents_and_preserves_blocked_clients() {
    let dir = setup_test_dir("csv_ambiguity");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    state
        .execute(
            "INSERT INTO agentes(nombre) VALUES ('María'), ('MARÍA')",
            vec![],
        )
        .unwrap();
    state.execute("INSERT INTO clientes(nombre_empresa,cif,estado) VALUES ('Original','B12345674','bloqueado')",vec![]).unwrap();
    let blocked = state.import_clientes_batch(vec![csv_row("B12345674", "María")], true);
    let ambiguous = state.import_clientes_batch(vec![csv_row("X1234567L", "María")], true);
    let rows = state
        .select("SELECT nombre_empresa FROM clientes", vec![])
        .unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(blocked.unwrap(), (0, 0, 1));
    assert!(ambiguous.is_err());
    assert_eq!(rows, vec![serde_json::json!({"nombre_empresa":"Original"})]);
}

#[test]
fn failed_supply_import_rolls_back_the_client() {
    let dir = setup_test_dir("supply_retry");
    let mut state = DbState::new(dir.clone());
    state.open_db(rand::random()).unwrap();
    state.execute("CREATE TRIGGER blocked BEFORE INSERT ON puntos_suministro BEGIN SELECT RAISE(ABORT, 'punto rechazado'); END", vec![]).unwrap();
    let result = state.import_clientes_batch(
        vec![ClienteImportRow {
            nombre_empresa: "Cliente".into(),
            cif: "PRUEBA".into(),
            representante: None,
            email: None,
            cups: Some("ES-FICTICIO".into()),
            agente_id: None,
            agente_nombre: None,
            tipo_energia: None,
            fecha_firma: None,
            fecha_vencimiento: None,
        }],
        false,
    );
    let rows = state.select("SELECT cif FROM clientes", vec![]).unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert!(result.unwrap_err().contains("punto rechazado"));
    assert!(rows.is_empty());
}

#[test]
fn legacy_comparison_keeps_its_owner_after_csv_rename_and_reopen() {
    let dir = setup_test_dir("csv_comparison_owner");
    let mut db = DbState::new(dir.clone());
    let mdk = rand::random();
    db.open_db(mdk).unwrap();
    // Simular el último esquema sin la migración de titularidad.
    db.execute("DROP TABLE IF EXISTS resguardos_comparativas", vec![])
        .unwrap();
    db.execute(
        "INSERT INTO clientes (nombre_empresa,cif,creado_en) VALUES
        ('Original','B12345674','2020-01-01 10:00:00')",
        vec![],
    )
    .unwrap();
    db.execute(
        "INSERT INTO puntos_suministro (cliente_id,cups,tipo_energia)
        VALUES (1,'ES0031000000000001AB','GAS')",
        vec![],
    )
    .unwrap();
    db.execute(
        r#"INSERT INTO comparativas (cliente_nombre,cliente_cups,tipo_energia,datos_cliente_json)
       VALUES ('Original','ES0031000000000001AB','Gas','{"currentGasCost":600}'),
              ('Original',NULL,'Gas','{}')"#,
        vec![],
    )
    .unwrap();
    db.open_db(mdk).unwrap();
    db.import_clientes_batch(vec![csv_row("B12345674", "Equipo")], true)
        .unwrap();
    db.execute(
        "INSERT INTO clientes (nombre_empresa,cif) VALUES ('Original','B87654321')",
        vec![],
    )
    .unwrap();
    db.open_db(mdk).unwrap();
    let rows = db.select("SELECT cliente_nombre, json_extract(datos_cliente_json, '$.clientId') AS titular,
        json_extract(datos_cliente_json, '$.currentGasCost') AS coste FROM comparativas ORDER BY id",vec![]).unwrap();
    let blocked = db.execute("DELETE FROM clientes WHERE id=1", vec![]);
    let name = db
        .select("SELECT nombre_empresa FROM clientes WHERE id=1", vec![])
        .unwrap();
    fs::remove_dir_all(dir).unwrap();
    assert_eq!(
        rows,
        vec![
            serde_json::json!({"cliente_nombre":"Original","titular":1,"coste":600}),
            serde_json::json!({"cliente_nombre":"Original","titular":null,"coste":null})
        ]
    );
    assert!(blocked.unwrap_err().contains("FOREIGN KEY"));
    assert_eq!(
        name,
        vec![serde_json::json!({"nombre_empresa":"Cliente CSV"})]
    );
}

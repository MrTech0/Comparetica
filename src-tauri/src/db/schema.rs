use super::DbState;

impl DbState {
    pub(super) fn init_schema(&mut self) -> Result<(), String> {
        let conn = self
            .conn
            .as_ref()
            .ok_or_else(|| "BD no conectada".to_string())?;

        conn.execute("PRAGMA foreign_keys = ON;", [])
            .map_err(|e| e.to_string())?;

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS agentes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                telefono TEXT,
                email TEXT,
                activo INTEGER DEFAULT 1,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS clientes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre_empresa TEXT NOT NULL,
                cif TEXT NOT NULL UNIQUE,
                representante TEXT,
                cups TEXT,
                email TEXT,
                agente_id INTEGER REFERENCES agentes(id),
                estado TEXT NOT NULL DEFAULT 'activo',
                bloqueado_en TIMESTAMP,
                bloqueado_hasta DATE,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        // Migración defensiva: asegurar que las columnas nuevas existan en bases de datos existentes
        let client_cols: Vec<String> = {
            let mut stmt = conn
                .prepare("PRAGMA table_info(clientes);")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?;
            rows.filter_map(|r| r.ok()).collect()
        };
        if !client_cols.contains(&"agente_id".to_string()) {
            conn.execute(
                "ALTER TABLE clientes ADD COLUMN agente_id INTEGER REFERENCES agentes(id);",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !client_cols.contains(&"estado".to_string()) {
            conn.execute(
                "ALTER TABLE clientes ADD COLUMN estado TEXT NOT NULL DEFAULT 'activo';",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !client_cols.contains(&"bloqueado_en".to_string()) {
            conn.execute(
                "ALTER TABLE clientes ADD COLUMN bloqueado_en TIMESTAMP;",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !client_cols.contains(&"bloqueado_hasta".to_string()) {
            conn.execute("ALTER TABLE clientes ADD COLUMN bloqueado_hasta DATE;", [])
                .map_err(|e| e.to_string())?;
        }

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS comercializadoras (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL UNIQUE,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        conn.execute("
            CREATE TABLE IF NOT EXISTS tarifas_luz (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                comercializadora_id INTEGER NOT NULL,
                nombre TEXT NOT NULL,
                tipo_tarifa TEXT NOT NULL DEFAULT '2.0TD',
                potencia_p1 REAL NOT NULL,
                potencia_p2 REAL NOT NULL,
                potencia_p3 REAL DEFAULT 0.0,
                potencia_p4 REAL DEFAULT 0.0,
                potencia_p5 REAL DEFAULT 0.0,
                potencia_p6 REAL DEFAULT 0.0,
                energia_p1 REAL NOT NULL,
                energia_p2 REAL NOT NULL,
                energia_p3 REAL NOT NULL,
                energia_p4 REAL DEFAULT 0.0,
                energia_p5 REAL DEFAULT 0.0,
                energia_p6 REAL DEFAULT 0.0,
                excedente REAL DEFAULT 0.0,
                comision_tramos_consumo TEXT,
                comision_tramos_potencia TEXT,
                notas TEXT,
                activo INTEGER DEFAULT 1,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (comercializadora_id) REFERENCES comercializadoras(id) ON DELETE CASCADE,
                UNIQUE(comercializadora_id, nombre)
            );
        ", []).map_err(|e| e.to_string())?;

        conn.execute("
            CREATE TABLE IF NOT EXISTS tarifas_gas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                comercializadora_id INTEGER NOT NULL,
                nombre TEXT NOT NULL,
                tipo_tarifa TEXT NOT NULL DEFAULT 'RL.1',
                termino_fijo REAL NOT NULL,
                termino_variable REAL NOT NULL,
                comision_tramos_consumo TEXT,
                notas TEXT,
                activo INTEGER DEFAULT 1,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (comercializadora_id) REFERENCES comercializadoras(id) ON DELETE CASCADE,
                UNIQUE(comercializadora_id, nombre)
            );
        ", []).map_err(|e| e.to_string())?;

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS comparativas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cliente_nombre TEXT NOT NULL,
                cliente_cups TEXT,
                tipo_energia TEXT NOT NULL,
                fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                datos_cliente_json TEXT NOT NULL,
                comercializadora_luz_propuesta_id INTEGER,
                tarifa_luz_propuesta_id INTEGER,
                ahorro_luz_anual REAL DEFAULT 0.0,
                comercializadora_gas_propuesta_id INTEGER,
                tarifa_gas_propuesta_id INTEGER,
                ahorro_gas_anual REAL DEFAULT 0.0,
                comision_total REAL DEFAULT 0.0,
                estado TEXT NOT NULL DEFAULT 'Pendiente de aceptación',
                estado_cambiado_en TEXT,
                estado_cobro TEXT NOT NULL DEFAULT 'Pendiente',
                fecha_cobro TEXT,
                estado_contrato TEXT NOT NULL DEFAULT 'Pendiente',
                motivo_rechazo_scoring TEXT DEFAULT '',
                FOREIGN KEY (tarifa_luz_propuesta_id) REFERENCES tarifas_luz(id) ON DELETE SET NULL,
                FOREIGN KEY (tarifa_gas_propuesta_id) REFERENCES tarifas_gas(id) ON DELETE SET NULL
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        // Migración defensiva: asegurar columnas necesarias en comparativas
        let comp_cols: Vec<String> = {
            let mut stmt = conn
                .prepare("PRAGMA table_info(comparativas);")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?;
            rows.filter_map(|r| r.ok()).collect()
        };
        if !comp_cols.contains(&"ahorro_gas_anual".to_string()) {
            conn.execute(
                "ALTER TABLE comparativas ADD COLUMN ahorro_gas_anual REAL DEFAULT 0.0;",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"comision_total".to_string()) {
            conn.execute(
                "ALTER TABLE comparativas ADD COLUMN comision_total REAL DEFAULT 0.0;",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"estado".to_string()) {
            conn.execute("ALTER TABLE comparativas ADD COLUMN estado TEXT NOT NULL DEFAULT 'Pendiente de aceptación';", []).map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"estado_cambiado_en".to_string()) {
            conn.execute(
                "ALTER TABLE comparativas ADD COLUMN estado_cambiado_en TEXT;",
                [],
            )
            .map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"estado_cobro".to_string()) {
            conn.execute("ALTER TABLE comparativas ADD COLUMN estado_cobro TEXT NOT NULL DEFAULT 'Pendiente';", []).map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"fecha_cobro".to_string()) {
            conn.execute("ALTER TABLE comparativas ADD COLUMN fecha_cobro TEXT;", [])
                .map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"estado_contrato".to_string()) {
            conn.execute("ALTER TABLE comparativas ADD COLUMN estado_contrato TEXT NOT NULL DEFAULT 'Pendiente';", []).map_err(|e| e.to_string())?;
        }
        if !comp_cols.contains(&"motivo_rechazo_scoring".to_string()) {
            conn.execute(
                "ALTER TABLE comparativas ADD COLUMN motivo_rechazo_scoring TEXT DEFAULT '';",
                [],
            )
            .map_err(|e| e.to_string())?;
        }

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS renovaciones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cliente_id INTEGER NOT NULL,
                tipo_energia TEXT NOT NULL DEFAULT 'Luz',
                cups TEXT,
                comercializadora_actual TEXT,
                tarifa_actual TEXT,
                fecha_firma DATE NOT NULL,
                duracion_meses INTEGER DEFAULT 12,
                fecha_vencimiento DATE NOT NULL,
                fecha_aviso_personalizada DATE,
                estado_renovacion TEXT NOT NULL DEFAULT 'Pendiente',
                notas TEXT,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS puntos_suministro (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cliente_id INTEGER NOT NULL,
                cups TEXT NOT NULL,
                direccion_alias TEXT,
                tipo_energia TEXT DEFAULT 'LUZ',
                notas TEXT,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        // Evitar recorrer todos los puntos y contratos por cada fila del CSV.
        conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_puntos_cliente ON puntos_suministro(cliente_id);
             CREATE INDEX IF NOT EXISTS idx_renovaciones_cliente ON renovaciones(cliente_id);",
        )
        .map_err(|e| e.to_string())?;

        // Resolver solo el historial anterior a esta migración. No volver a interpretarlo
        // tras renombrar una ficha ni usar la energía por defecto de los puntos antiguos.
        let migrated: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='resguardos_comparativas')",
                [],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        if !migrated {
            // Los nombres y los CUPS de la tabla temporal deben permanecer en memoria.
            conn.pragma_update(None, "temp_store", "MEMORY")
                .map_err(|e| e.to_string())?;
            let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
            tx.execute_batch(include_str!("comparison_links.sql"))
                .map_err(|e| e.to_string())?;
            tx.commit().map_err(|e| e.to_string())?;
        }

        // Migración automática: Copiar CUPS de clientes a puntos_suministro si aún no existen
        conn.execute(
            "
            INSERT INTO puntos_suministro (cliente_id, cups, direccion_alias, tipo_energia)
            SELECT c.id, c.cups, 'Principal', 'LUZ'
            FROM clientes c
            WHERE c.cups IS NOT NULL AND c.cups != ''
              AND NOT EXISTS (
                  SELECT 1 FROM puntos_suministro ps WHERE ps.cliente_id = c.id AND ps.cups = c.cups
              );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "
            CREATE TABLE IF NOT EXISTS ajustes (
                clave TEXT PRIMARY KEY,
                valor TEXT NOT NULL,
                actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        ",
            [],
        )
        .map_err(|e| e.to_string())?;

        Ok(())
    }
}

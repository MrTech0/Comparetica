use super::{
    crypto::{decrypt_bytes, encrypt_bytes},
    DbState, VaultConfig,
};
use rusqlite::Connection;
use std::fs;
use std::io::Write;

pub(super) fn write_synced(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    let mut file = fs::File::create(path).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())
}

pub(super) fn copy_synced(
    source: &std::path::Path,
    destination: &std::path::Path,
) -> Result<(), String> {
    fs::copy(source, destination).map_err(|e| e.to_string())?;
    fs::OpenOptions::new()
        .write(true)
        .open(destination)
        .map_err(|e| e.to_string())?
        .sync_all()
        .map_err(|e| e.to_string())
}

pub(super) fn deserialize_into_conn(conn: &mut Connection, bytes: &[u8]) -> Result<(), String> {
    conn.deserialize_read_exact("main", bytes, bytes.len(), false)
        .map_err(|e| format!("Error al deserializar base de datos en memoria: {}", e))
}

impl DbState {
    pub(super) fn load_vault(&self) -> Result<Option<VaultConfig>, String> {
        let path = self.vault_path();
        if !path.exists() {
            return Ok(None);
        }
        let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let config: VaultConfig = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        Ok(Some(config))
    }

    pub(super) fn save_vault(&self, config: &VaultConfig) -> Result<(), String> {
        if !self.app_data_dir.exists() {
            fs::create_dir_all(&self.app_data_dir).map_err(|e| e.to_string())?;
        }
        let content = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
        let temporary_path = self.app_data_dir.join("vault.json.tmp");
        // Un cierre o una copia concurrente deben ver una bóveda completa.
        let result = write_synced(&temporary_path, content.as_bytes()).and_then(|_| {
            fs::rename(&temporary_path, self.vault_path()).map_err(|e| e.to_string())
        });
        if result.is_err() {
            let _ = fs::remove_file(&temporary_path);
        }
        result
    }

    pub fn open_db(&mut self, mdk: [u8; 32]) -> Result<(), String> {
        let enc_path = self.enc_db_path();
        let legacy_path = self.legacy_db_path();

        let tmp_path = enc_path.with_extension("enc.tmp");
        if tmp_path.exists() {
            let _ = fs::remove_file(&tmp_path);
        }

        let mut conn = Connection::open_in_memory().map_err(|e| e.to_string())?;

        let encrypted = enc_path.exists();
        let migrating = !encrypted && legacy_path.exists();
        if encrypted {
            let meta = fs::metadata(&enc_path).map_err(|e| e.to_string())?;
            if meta.len() == 0 {
                return Err(
                    "El archivo de base de datos cifrada existe pero está vacío (0 bytes)."
                        .to_string(),
                );
            }

            let enc_bytes = fs::read(&enc_path).map_err(|e| e.to_string())?;
            let db_bytes = decrypt_bytes(&mdk, &enc_bytes)?;

            if db_bytes.is_empty() {
                return Err("El contenido descifrado de la base de datos está vacío.".to_string());
            }

            deserialize_into_conn(&mut conn, &db_bytes)?;
        } else if migrating {
            // Migrar base de datos legacy en texto plano
            let disk_conn = Connection::open(&legacy_path).map_err(|e| e.to_string())?;
            {
                let backup = rusqlite::backup::Backup::new(&disk_conn, &mut conn)
                    .map_err(|e| e.to_string())?;
                backup
                    .run_to_completion(5, std::time::Duration::from_millis(10), None)
                    .map_err(|e| e.to_string())?;
            }
        }

        self.install_connection(conn, mdk)?;
        if migrating {
            fs::remove_file(&legacy_path).map_err(|e| {
                format!("Datos cifrados. No se pudo retirar el original sin cifrar: {e}")
            })?;
        }
        Ok(())
    }

    // No publicar una sesión nueva hasta validar su esquema y guardar la copia cifrada.
    pub(super) fn install_connection(
        &mut self,
        conn: Connection,
        mdk: [u8; 32],
    ) -> Result<(), String> {
        let mut candidate = Self::new(self.app_data_dir.clone());
        candidate.conn = Some(conn);
        candidate.mdk = Some(mdk);
        candidate.init_schema()?;
        candidate.persist_db()?;
        *self = candidate;
        Ok(())
    }

    pub fn persist_db(&mut self) -> Result<(), String> {
        let conn = match &mut self.conn {
            Some(c) => c,
            None => return Ok(()),
        };
        let mdk = match &self.mdk {
            Some(m) => m,
            None => return Ok(()),
        };

        let db_bytes = conn
            .serialize("main")
            .map_err(|e| format!("Error al serializar base de datos desde memoria: {}", e))?;

        let enc_bytes = encrypt_bytes(mdk, &db_bytes)?;

        let final_path = self.enc_db_path();
        let tmp_path = final_path.with_extension("enc.tmp");

        // Escritura forzada y sincronizada en archivo temporal adyacente
        {
            let mut file = fs::File::create(&tmp_path)
                .map_err(|e| format!("Error al crear archivo temporal de persistencia: {}", e))?;
            file.write_all(&enc_bytes)
                .map_err(|e| format!("Error al escribir datos cifrados temporales: {}", e))?;
            file.sync_all()
                .map_err(|e| format!("Error al sincronizar datos a disco: {}", e))?;
        }

        // Reemplazo atómico a nivel de sistema de archivos
        if let Err(e) = fs::rename(&tmp_path, &final_path) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!(
                "Error en reemplazo atómico de base de datos cifrada: {}",
                e
            ));
        }

        Ok(())
    }
}

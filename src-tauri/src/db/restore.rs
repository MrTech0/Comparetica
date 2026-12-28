use super::{
    crypto::{decrypt_aes_gcm, decrypt_bytes, derive_key},
    storage::{copy_synced, deserialize_into_conn, write_synced},
    DbState, VaultConfig,
};
use base64::{engine::general_purpose, Engine as _};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::fs;

#[derive(Serialize, Deserialize)]
struct RestoreJournal {
    had_db: bool,
    had_vault: bool,
}
fn check_integrity(conn: &Connection) -> Result<(), String> {
    let integrity: String = conn
        .query_row("PRAGMA integrity_check;", [], |row| row.get(0))
        .map_err(|e| format!("No se pudo comprobar la integridad de la copia: {e}"))?;
    if integrity != "ok" {
        return Err(format!(
            "La base de la copia no supera la comprobación de integridad: {integrity}"
        ));
    }
    Ok(())
}

impl DbState {
    pub fn backup_bundle(&self) -> Result<Vec<u8>, String> {
        let vault = self
            .load_vault()?
            .filter(|v| v.is_initialized)
            .ok_or_else(|| "No existe una bóveda inicializada para la copia.".to_string())?;
        let encrypted = fs::read(self.enc_db_path()).map_err(|e| e.to_string())?;
        if encrypted.is_empty() {
            return Err("La base de datos cifrada está vacía.".to_string());
        }
        serde_json::to_vec_pretty(&serde_json::json!({
            "db_enc": general_purpose::STANDARD.encode(encrypted),
            "vault": vault,
        }))
        .map_err(|e| e.to_string())
    }

    pub fn import_legacy_sqlite(&mut self, bytes: &[u8]) -> Result<String, String> {
        let is_initialized = self
            .load_vault()?
            .map(|v| v.is_initialized)
            .unwrap_or(false);

        if is_initialized && self.conn.is_none() {
            return Err("Debes desbloquear la aplicación con tu Contraseña Maestra antes de importar una copia de seguridad sin cifrar.".to_string());
        }
        let mut candidate = Connection::open_in_memory().map_err(|e| e.to_string())?;
        deserialize_into_conn(&mut candidate, bytes)?;
        check_integrity(&candidate)?;

        if let Some(mdk) = self.mdk {
            self.install_connection(candidate, mdk)?;

            Ok("Base de datos antigua (sin cifrar) importada y cifrada correctamente con tu Contraseña Maestra activa.".to_string())
        } else {
            // Primer uso. El original anterior se mantiene si falla la escritura.
            let legacy_path = self.legacy_db_path();
            let tmp = legacy_path.with_extension("db.tmp");
            write_synced(&tmp, bytes)
                .and_then(|_| fs::rename(&tmp, &legacy_path).map_err(|e| e.to_string()))
                .inspect_err(|_| {
                    let _ = fs::remove_file(&tmp);
                })?;
            Ok("Copia de seguridad antigua importada. Al configurar tu Contraseña Maestra, la base de datos se cifrará automáticamente.".to_string())
        }
    }

    fn validate_encrypted_backup(
        &self,
        db_bytes: &[u8],
        vault_bytes: &[u8],
        password: &str,
    ) -> Result<(), String> {
        let vault: VaultConfig = serde_json::from_slice(vault_bytes)
            .map_err(|_| "La bóveda de la copia no tiene un formato válido".to_string())?;
        if !vault.is_initialized {
            return Err("La bóveda de la copia no está inicializada".to_string());
        }
        let recovery_salt = general_purpose::STANDARD
            .decode(&vault.salt_recovery)
            .map_err(|_| "La sal de recuperación de la copia es inválida".to_string())?;
        let encrypted_recovery_key = general_purpose::STANDARD
            .decode(&vault.encrypted_mdk_recovery)
            .map_err(|_| "La clave de recuperación cifrada es inválida".to_string())?;
        if recovery_salt.len() != 32 || encrypted_recovery_key.len() != 60 {
            return Err("Los datos de recuperación de la copia están incompletos".to_string());
        }
        let salt = general_purpose::STANDARD
            .decode(&vault.salt_password)
            .map_err(|_| "La bóveda de la copia contiene una sal inválida".to_string())?;
        let key = derive_key(password, &salt)?;
        let mdk_bytes = decrypt_aes_gcm(&key, &vault.encrypted_mdk_password).map_err(|_| {
            "La contraseña de la copia es incorrecta o la bóveda está dañada".to_string()
        })?;
        let mdk: [u8; 32] = mdk_bytes
            .try_into()
            .map_err(|_| "La clave de la copia tiene una longitud inválida".to_string())?;
        let plaintext = decrypt_bytes(&mdk, db_bytes).map_err(|_| {
            "La base cifrada de la copia está dañada o no corresponde a la bóveda".to_string()
        })?;
        if !plaintext.starts_with(b"SQLite format 3\0") {
            return Err("La copia no contiene una base SQLite válida".to_string());
        }
        let mut conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        deserialize_into_conn(&mut conn, &plaintext)?;
        check_integrity(&conn)
    }

    pub fn recover_interrupted_restore(&self) -> Result<(), String> {
        let marker = self.app_data_dir.join("restore-in-progress.json");
        if !marker.exists() {
            return Ok(());
        }
        let journal: RestoreJournal =
            serde_json::from_slice(&fs::read(&marker).map_err(|e| e.to_string())?)
                .map_err(|e| format!("Registro de restauración inválido: {}", e))?;
        let db_old = self.app_data_dir.join("comparetica.db.enc.restore-old");
        let vault_old = self.app_data_dir.join("vault.json.restore-old");
        if (journal.had_db && !db_old.exists()) || (journal.had_vault && !vault_old.exists()) {
            return Err(
                "No se puede recuperar la restauración interrumpida: faltan archivos originales"
                    .to_string(),
            );
        }
        if journal.had_db {
            copy_synced(&db_old, &self.enc_db_path())?;
        } else if self.enc_db_path().exists() {
            fs::remove_file(self.enc_db_path()).map_err(|e| e.to_string())?;
        }
        if journal.had_vault {
            copy_synced(&vault_old, &self.vault_path())?;
        } else if self.vault_path().exists() {
            fs::remove_file(self.vault_path()).map_err(|e| e.to_string())?;
        }
        fs::remove_file(&marker).map_err(|e| e.to_string())?;
        let _ = fs::remove_file(db_old);
        let _ = fs::remove_file(vault_old);
        let _ = fs::remove_file(self.app_data_dir.join("comparetica.db.enc.restore-new"));
        let _ = fs::remove_file(self.app_data_dir.join("vault.json.restore-new"));
        let _ = fs::remove_file(
            self.app_data_dir
                .join("restore-in-progress.json.restore-new"),
        );
        Ok(())
    }

    pub fn restore_encrypted_backup(
        &mut self,
        db_bytes: &[u8],
        vault_bytes: &[u8],
        password: &str,
    ) -> Result<(), String> {
        self.validate_encrypted_backup(db_bytes, vault_bytes, password)?;
        fs::create_dir_all(&self.app_data_dir).map_err(|e| e.to_string())?;

        let db_path = self.enc_db_path();
        let vault_path = self.vault_path();
        let db_new = self.app_data_dir.join("comparetica.db.enc.restore-new");
        let vault_new = self.app_data_dir.join("vault.json.restore-new");
        let db_old = self.app_data_dir.join("comparetica.db.enc.restore-old");
        let vault_old = self.app_data_dir.join("vault.json.restore-old");
        let marker = self.app_data_dir.join("restore-in-progress.json");
        let marker_new = self
            .app_data_dir
            .join("restore-in-progress.json.restore-new");

        if marker.exists() {
            return Err(
                "Hay una restauración pendiente de recuperación; reinicia la aplicación"
                    .to_string(),
            );
        }
        for path in [&db_new, &vault_new, &db_old, &vault_old, &marker_new] {
            if path.exists() {
                fs::remove_file(path).map_err(|e| e.to_string())?;
            }
        }

        write_synced(&db_new, db_bytes)?;
        write_synced(&vault_new, vault_bytes)?;
        let journal = RestoreJournal {
            had_db: db_path.exists(),
            had_vault: vault_path.exists(),
        };
        if journal.had_db {
            copy_synced(&db_path, &db_old)?;
        }
        if journal.had_vault {
            copy_synced(&vault_path, &vault_old)?;
        }
        let marker_bytes = serde_json::to_vec(&journal).map_err(|e| e.to_string())?;
        write_synced(&marker_new, &marker_bytes)?;
        fs::rename(&marker_new, &marker).map_err(|e| e.to_string())?;

        let swap_result = fs::rename(&db_new, &db_path)
            .and_then(|_| fs::rename(&vault_new, &vault_path))
            .map_err(|e| e.to_string());
        if let Err(error) = swap_result {
            return match self.recover_interrupted_restore() {
                Ok(()) => Err(format!(
                    "No se pudo instalar la copia; se conservaron los datos anteriores: {}",
                    error
                )),
                Err(recovery_error) => Err(format!(
                    "Falló la restauración y la recuperación: {}; {}",
                    error, recovery_error
                )),
            };
        }
        if let Err(error) = fs::remove_file(&marker) {
            return match self.recover_interrupted_restore() {
                Ok(()) => Err(format!(
                    "No se pudo completar la restauración; se conservaron los datos anteriores: {}",
                    error
                )),
                Err(recovery_error) => Err(format!(
                    "Falló la finalización y la recuperación: {}; {}",
                    error, recovery_error
                )),
            };
        }
        let _ = fs::remove_file(db_old);
        let _ = fs::remove_file(vault_old);
        self.lock_session();
        Ok(())
    }
}

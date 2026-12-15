use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose, Engine as _};
use rand::{rng, Rng};
use rusqlite::Connection;
mod client_import;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

#[derive(Deserialize)]
pub struct SqlStatement {
    pub query: String,
    pub params: Vec<serde_json::Value>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct ClienteImportRow {
    pub nombre_empresa: String,
    pub cif: String,
    pub representante: Option<String>,
    pub cups: Option<String>,
    pub email: Option<String>,
    pub agente_id: Option<i64>,
    pub agente_nombre: Option<String>,
    pub tipo_energia: Option<String>,
    pub fecha_firma: Option<String>,
    pub fecha_vencimiento: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct RenovacionImportRow {
    pub cliente_id: i64,
    pub tipo_energia: Option<String>,
    pub cups: Option<String>,
    pub comercializadora_actual: Option<String>,
    pub tarifa_actual: Option<String>,
    pub fecha_firma: String,
    pub duracion_meses: Option<i32>,
    pub fecha_vencimiento: String,
    pub notas: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct VaultConfig {
    pub is_initialized: bool,
    pub salt_password: String,
    pub salt_recovery: String,
    pub encrypted_mdk_password: String,
    pub encrypted_mdk_recovery: String,
}

#[derive(Serialize, Deserialize)]
struct RestoreJournal {
    had_db: bool,
    had_vault: bool,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DbStatus {
    pub is_initialized: bool,
    pub is_unlocked: bool,
    pub needs_migration: bool,
}

pub struct DbState {
    pub conn: Option<Connection>,
    pub mdk: Option<[u8; 32]>,
    pub app_data_dir: PathBuf,
}

pub type SharedDbState = Arc<Mutex<DbState>>;

const UNAMBIGUOUS_ALPHABET: &[u8] = b"2345679ACDEFGHJKMNPQRSTVWXYZ";

pub fn generate_unambiguous_recovery_key() -> String {
    let mut rng = rng();
    let mut raw = String::new();
    for _ in 0..16 {
        let idx = (rng.next_u32() as usize) % UNAMBIGUOUS_ALPHABET.len();
        raw.push(UNAMBIGUOUS_ALPHABET[idx] as char);
    }
    format!(
        "RC-{}-{}-{}-{}",
        &raw[0..4],
        &raw[4..8],
        &raw[8..12],
        &raw[12..16]
    )
}

fn derive_key(secret: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    let params = Params::new(65536, 3, 1, Some(32)).map_err(|e| e.to_string())?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = [0u8; 32];
    argon2
        .hash_password_into(secret.as_bytes(), salt, &mut key)
        .map_err(|e| e.to_string())?;
    Ok(key)
}

fn encrypt_bytes(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let mut nonce_bytes = [0u8; 12];
    rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from(nonce_bytes);
    let ciphertext = cipher
        .encrypt(&nonce, plaintext)
        .map_err(|e| e.to_string())?;

    let mut combined = Vec::with_capacity(12 + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);
    Ok(combined)
}

fn decrypt_bytes(key: &[u8; 32], combined: &[u8]) -> Result<Vec<u8>, String> {
    if combined.len() < 12 {
        return Err("Datos cifrados inválidos".to_string());
    }
    let (nonce_bytes, ciphertext) = combined.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let nonce = Nonce::try_from(nonce_bytes).map_err(|_| "Datos cifrados inválidos".to_string())?;
    cipher
        .decrypt(&nonce, ciphertext)
        .map_err(|_| "Contraseña o clave incorrecta".to_string())
}

fn encrypt_aes_gcm(key: &[u8; 32], plaintext: &[u8]) -> Result<String, String> {
    let combined = encrypt_bytes(key, plaintext)?;
    Ok(general_purpose::STANDARD.encode(combined))
}

fn decrypt_aes_gcm(key: &[u8; 32], encoded: &str) -> Result<Vec<u8>, String> {
    let combined = general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| e.to_string())?;
    decrypt_bytes(key, &combined)
}

fn write_synced(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    let mut file = fs::File::create(path).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())
}

fn copy_synced(source: &std::path::Path, destination: &std::path::Path) -> Result<(), String> {
    fs::copy(source, destination).map_err(|e| e.to_string())?;
    fs::OpenOptions::new()
        .write(true)
        .open(destination)
        .map_err(|e| e.to_string())?
        .sync_all()
        .map_err(|e| e.to_string())
}

fn deserialize_into_conn(conn: &mut Connection, bytes: &[u8]) -> Result<(), String> {
    conn.deserialize_read_exact("main", bytes, bytes.len(), false)
        .map_err(|e| format!("Error al deserializar base de datos en memoria: {}", e))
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
    pub fn new(app_data_dir: PathBuf) -> Self {
        Self {
            conn: None,
            mdk: None,
            app_data_dir,
        }
    }

    pub fn vault_path(&self) -> PathBuf {
        self.app_data_dir.join("vault.json")
    }

    pub fn enc_db_path(&self) -> PathBuf {
        self.app_data_dir.join("comparetica.db.enc")
    }

    pub fn legacy_db_path(&self) -> PathBuf {
        self.app_data_dir.join("comparetica.db")
    }

    pub fn load_vault(&self) -> Result<Option<VaultConfig>, String> {
        let path = self.vault_path();
        if !path.exists() {
            return Ok(None);
        }
        let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let config: VaultConfig = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        Ok(Some(config))
    }

    pub fn save_vault(&self, config: &VaultConfig) -> Result<(), String> {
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

    pub fn get_status(&self) -> Result<DbStatus, String> {
        let vault = self.load_vault()?;
        let is_initialized = vault.as_ref().map(|v| v.is_initialized).unwrap_or(false);
        let is_unlocked = self.conn.is_some();
        let needs_migration = !is_initialized && self.legacy_db_path().exists();
        Ok(DbStatus {
            is_initialized,
            is_unlocked,
            needs_migration,
        })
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
    fn install_connection(&mut self, conn: Connection, mdk: [u8; 32]) -> Result<(), String> {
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

    pub fn discard_restore_artifacts(&self) -> Result<(), String> {
        for name in [
            "restore-in-progress.json",
            "restore-in-progress.json.restore-new",
            "comparetica.db.enc.restore-old",
            "vault.json.restore-old",
            "comparetica.db.enc.restore-new",
            "vault.json.restore-new",
        ] {
            let path = self.app_data_dir.join(name);
            if path.exists() {
                fs::remove_file(path).map_err(|e| e.to_string())?;
            }
        }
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
        self.conn = None;
        self.mdk = None;
        Ok(())
    }

    pub fn setup_master_password(&mut self, password: &str) -> Result<String, String> {
        if password.trim().len() < 6 {
            return Err("La contraseña debe tener al menos 6 caracteres".to_string());
        }

        if self.enc_db_path().exists() || self.get_status()?.is_initialized {
            return Err(
                "Ya hay una bóveda configurada. Inicia sesión o recupera el acceso.".to_string(),
            );
        }

        let mut salt_p = [0u8; 32];
        let mut salt_r = [0u8; 32];
        let mut mdk = [0u8; 32];
        rng().fill_bytes(&mut salt_p);
        rng().fill_bytes(&mut salt_r);
        rng().fill_bytes(&mut mdk);

        let key_p = derive_key(password, &salt_p)?;
        let recovery_key = generate_unambiguous_recovery_key();
        let key_r = derive_key(&recovery_key, &salt_r)?;

        let encrypted_mdk_password = encrypt_aes_gcm(&key_p, &mdk)?;
        let encrypted_mdk_recovery = encrypt_aes_gcm(&key_r, &mdk)?;

        let config = VaultConfig {
            is_initialized: true,
            salt_password: general_purpose::STANDARD.encode(salt_p),
            salt_recovery: general_purpose::STANDARD.encode(salt_r),
            encrypted_mdk_password,
            encrypted_mdk_recovery,
        };

        self.save_vault(&config)?;
        self.open_db(mdk)?;

        Ok(recovery_key)
    }

    pub fn login(&mut self, password: &str) -> Result<(), String> {
        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let salt_p = general_purpose::STANDARD
            .decode(&vault.salt_password)
            .map_err(|e| e.to_string())?;
        let key_p = derive_key(password, &salt_p)?;

        let mdk_bytes = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password)?;
        if mdk_bytes.len() != 32 {
            return Err("Error de integridad de clave".to_string());
        }

        let mut mdk = [0u8; 32];
        mdk.copy_from_slice(&mdk_bytes);

        self.open_db(mdk)?;
        Ok(())
    }

    pub fn logout(&mut self) -> Result<(), String> {
        // Conservar la sesión si falla el guardado para permitir reintentarlo sin perder datos.
        self.persist_db()?;
        self.conn = None;
        self.mdk = None;
        Ok(())
    }

    pub fn recover_access(
        &mut self,
        recovery_key: &str,
        new_password: &str,
    ) -> Result<String, String> {
        if new_password.trim().len() < 6 {
            return Err("La nueva contraseña debe tener al menos 6 caracteres".to_string());
        }

        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let clean_recovery_key = recovery_key.trim().to_uppercase().replace(" ", "");
        let salt_r = general_purpose::STANDARD
            .decode(&vault.salt_recovery)
            .map_err(|e| e.to_string())?;
        let key_r = derive_key(&clean_recovery_key, &salt_r)?;

        let mdk_bytes = decrypt_aes_gcm(&key_r, &vault.encrypted_mdk_recovery)?;
        if mdk_bytes.len() != 32 {
            return Err("Clave de recuperación incorrecta".to_string());
        }

        let mut mdk = [0u8; 32];
        mdk.copy_from_slice(&mdk_bytes);

        // Generar nuevos salts y NUEVA clave de recuperación (invalidando la anterior)
        let mut new_salt_p = [0u8; 32];
        let mut new_salt_r = [0u8; 32];
        rng().fill_bytes(&mut new_salt_p);
        rng().fill_bytes(&mut new_salt_r);

        let new_recovery_key = generate_unambiguous_recovery_key();
        let new_key_p = derive_key(new_password, &new_salt_p)?;
        let new_key_r = derive_key(&new_recovery_key, &new_salt_r)?;

        let encrypted_mdk_password = encrypt_aes_gcm(&new_key_p, &mdk)?;
        let encrypted_mdk_recovery = encrypt_aes_gcm(&new_key_r, &mdk)?;

        let new_config = VaultConfig {
            is_initialized: true,
            salt_password: general_purpose::STANDARD.encode(new_salt_p),
            salt_recovery: general_purpose::STANDARD.encode(new_salt_r),
            encrypted_mdk_password,
            encrypted_mdk_recovery,
        };

        self.save_vault(&new_config)?;
        self.open_db(mdk)?;

        Ok(new_recovery_key)
    }

    pub fn change_password(
        &mut self,
        current_password: &str,
        new_password: &str,
    ) -> Result<String, String> {
        if new_password.trim().len() < 6 {
            return Err("La nueva contraseña debe tener al menos 6 caracteres".to_string());
        }
        let mdk = match self.mdk {
            Some(m) => m,
            None => return Err("La aplicación está bloqueada".to_string()),
        };

        let vault = self
            .load_vault()?
            .ok_or_else(|| "La bóveda no está configurada".to_string())?;
        let salt_p = general_purpose::STANDARD
            .decode(&vault.salt_password)
            .map_err(|e| e.to_string())?;
        let key_p = derive_key(current_password, &salt_p)?;

        // Verificar contraseña actual
        let _ = decrypt_aes_gcm(&key_p, &vault.encrypted_mdk_password)?;

        // Generar nuevos salts y NUEVA clave de recuperación (invalidando la anterior)
        let mut new_salt_p = [0u8; 32];
        let mut new_salt_r = [0u8; 32];
        rng().fill_bytes(&mut new_salt_p);
        rng().fill_bytes(&mut new_salt_r);

        let new_recovery_key = generate_unambiguous_recovery_key();
        let new_key_p = derive_key(new_password, &new_salt_p)?;
        let new_key_r = derive_key(&new_recovery_key, &new_salt_r)?;

        let encrypted_mdk_password = encrypt_aes_gcm(&new_key_p, &mdk)?;
        let encrypted_mdk_recovery = encrypt_aes_gcm(&new_key_r, &mdk)?;

        let new_config = VaultConfig {
            is_initialized: true,
            salt_password: general_purpose::STANDARD.encode(new_salt_p),
            salt_recovery: general_purpose::STANDARD.encode(new_salt_r),
            encrypted_mdk_password,
            encrypted_mdk_recovery,
        };

        self.save_vault(&new_config)?;
        Ok(new_recovery_key)
    }

    fn init_schema(&mut self) -> Result<(), String> {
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

    pub fn select(&self, query: &str, params: Vec<Value>) -> Result<Vec<Value>, String> {
        let conn = self.conn.as_ref().ok_or_else(|| {
            "La base de datos está bloqueada. Por favor, introduce tu contraseña.".to_string()
        })?;

        let mut stmt = conn.prepare(query).map_err(|e| e.to_string())?;
        if !stmt.readonly() {
            return Err("La consulta debe ser de solo lectura.".into());
        }
        let col_names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();

        let rusqlite_params = params_to_rusqlite(&params);
        let param_refs: Vec<&dyn rusqlite::ToSql> =
            rusqlite_params.iter().map(|p| p.as_ref()).collect();

        let mut rows = stmt
            .query(param_refs.as_slice())
            .map_err(|e| e.to_string())?;
        let mut results = Vec::new();

        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let mut map = Map::new();
            for (idx, name) in col_names.iter().enumerate() {
                let val: Value = match row.get_ref(idx).map_err(|e| e.to_string())? {
                    rusqlite::types::ValueRef::Null => Value::Null,
                    rusqlite::types::ValueRef::Integer(i) => {
                        Value::Number(serde_json::Number::from(i))
                    }
                    rusqlite::types::ValueRef::Real(f) => serde_json::Number::from_f64(f)
                        .map(Value::Number)
                        .unwrap_or(Value::Null),
                    rusqlite::types::ValueRef::Text(t) => {
                        Value::String(String::from_utf8_lossy(t).to_string())
                    }
                    rusqlite::types::ValueRef::Blob(b) => {
                        Value::String(general_purpose::STANDARD.encode(b))
                    }
                };
                map.insert(name.clone(), val);
            }
            results.push(Value::Object(map));
        }

        Ok(results)
    }

    // SQLite trabaja en memoria. Un COMMIT no garantiza que el archivo cifrado se haya
    // sustituido. Mantener la conexión anterior hasta que ambas operaciones terminen
    // permite reintentar incluso cuando el disco ya no está disponible.
    fn write<T>(
        &mut self,
        operation: impl FnOnce(&rusqlite::Transaction<'_>) -> Result<T, String>,
    ) -> Result<T, String> {
        let (Some(active), Some(key)) = (&mut self.conn, self.mdk) else {
            return Err(
                "La base de datos está bloqueada. Por favor, introduce tu contraseña.".to_string(),
            );
        };
        let mut connection = Connection::open_in_memory().map_err(|e| e.to_string())?;
        {
            let bytes = active.serialize("main").map_err(|e| e.to_string())?;
            deserialize_into_conn(&mut connection, &bytes)?;
        }
        connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(|e| e.to_string())?;
        let tx = connection.transaction().map_err(|e| e.to_string())?;
        let result = operation(&tx)?;
        tx.commit()
            .map_err(|e| format!("Error al confirmar transacción SQLite: {e}"))?;
        let mut candidate = Self {
            conn: Some(connection),
            mdk: Some(key),
            app_data_dir: self.app_data_dir.clone(),
        };
        candidate.persist_db()?;
        *self = candidate;
        Ok(result)
    }

    pub fn execute(&mut self, query: &str, params: Vec<Value>) -> Result<Value, String> {
        self.write(|tx| execute_statement(tx, query, &params))
    }

    pub fn execute_batch(&mut self, statements: Vec<SqlStatement>) -> Result<(), String> {
        self.write(|tx| {
            for statement in statements {
                execute_statement(tx, &statement.query, &statement.params)?;
            }
            Ok(())
        })
    }

    pub fn import_clientes_batch(
        &mut self,
        rows: Vec<ClienteImportRow>,
        update_existing: bool,
    ) -> Result<(usize, usize, usize), String> {
        self.write(|tx| client_import::import(tx, rows, update_existing))
    }

    pub fn import_renovaciones_batch(
        &mut self,
        rows: Vec<RenovacionImportRow>,
    ) -> Result<usize, String> {
        self.write(|tx| {
            let mut count = 0;
            let mut insert_stmt = tx
                .prepare(
                    "INSERT INTO renovaciones (
                    cliente_id, tipo_energia, cups, comercializadora_actual, tarifa_actual,
                    fecha_firma, duracion_meses, fecha_vencimiento, notas
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                )
                .map_err(|e| e.to_string())?;

            for row in rows {
                let tipo = row.tipo_energia.as_deref().unwrap_or("Luz");
                let comercializadora = row
                    .comercializadora_actual
                    .as_deref()
                    .unwrap_or("Importado CSV");
                let tarifa = row.tarifa_actual.as_deref().unwrap_or("Tarifa CSV");
                let duracion = row.duracion_meses.unwrap_or(12);
                let notas = row
                    .notas
                    .as_deref()
                    .unwrap_or("Importado automáticamente desde CSV");

                insert_stmt
                    .execute(rusqlite::params![
                        row.cliente_id,
                        tipo,
                        row.cups.as_deref().map(str::trim),
                        comercializadora,
                        tarifa,
                        row.fecha_firma.trim(),
                        duracion,
                        row.fecha_vencimiento.trim(),
                        notas
                    ])
                    .map_err(|e| e.to_string())?;

                count += 1;
            }
            Ok(count)
        })
    }
}

fn execute_statement(conn: &Connection, query: &str, params: &[Value]) -> Result<Value, String> {
    let rusqlite_params = params_to_rusqlite(params);
    let param_refs: Vec<&dyn rusqlite::ToSql> =
        rusqlite_params.iter().map(|p| p.as_ref()).collect();

    let rows_affected = conn
        .execute(query, param_refs.as_slice())
        .map_err(|e| e.to_string())?;
    let last_insert_id = conn.last_insert_rowid();

    let mut res = Map::new();
    res.insert(
        "rowsAffected".to_string(),
        Value::Number(serde_json::Number::from(rows_affected)),
    );
    res.insert(
        "lastInsertId".to_string(),
        Value::Number(serde_json::Number::from(last_insert_id)),
    );

    Ok(Value::Object(res))
}

fn params_to_rusqlite(params: &[Value]) -> Vec<Box<dyn rusqlite::ToSql>> {
    params
        .iter()
        .map(|v| -> Box<dyn rusqlite::ToSql> {
            match v {
                Value::Null => Box::new(rusqlite::types::Null),
                Value::Bool(b) => Box::new(*b),
                Value::Number(n) => {
                    if let Some(i) = n.as_i64() {
                        Box::new(i)
                    } else if let Some(f) = n.as_f64() {
                        Box::new(f)
                    } else {
                        Box::new(n.to_string())
                    }
                }
                Value::String(s) => Box::new(s.clone()),
                _ => Box::new(v.to_string()),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct Uuid;
    impl Uuid {
        fn new_v4() -> String {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let rand_val: u64 = rand::random();
            format!("{}-{}", nanos, rand_val)
        }
    }

    fn setup_test_dir(test_name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let random_suffix: u64 = rand::random();
        let path = std::env::temp_dir().join(format!(
            "comparetica_test_{}_{}_{}",
            test_name, nanos, random_suffix
        ));
        let _ = fs::create_dir_all(&path);
        path
    }

    const SQLITE_032_PASSWORD: &str = "FixturePassword032!";
    const SQLITE_032_DATABASE: &[u8] =
        include_bytes!("../tests/fixtures/rusqlite-0.32.1/database.enc");
    const SQLITE_032_VAULT: &[u8] = include_bytes!("../tests/fixtures/rusqlite-0.32.1/vault.json");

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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
    fn failed_write_cannot_bypass_persistence_using_select() {
        let dir = setup_test_dir("read_only");
        let mut state = DbState::new(dir.clone());
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
        let original = fs::read(state.enc_db_path()).unwrap();
        let batch = |id| {
            vec![
                SqlStatement {
                    query: "INSERT INTO clientes (nombre_empresa,cif) VALUES (?,?)".into(),
                    params: vec!["Ficticio".into(), "PRUEBA".into()],
                },
                SqlStatement {
                    query: "INSERT INTO puntos_suministro (cliente_id,cups) VALUES (?,?)".into(),
                    params: vec![Value::from(id), "ES-FICTICIO".into()],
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
        reopened.open_db([4; 32]).unwrap();
        let rows = reopened.select("SELECT cif, p.cups FROM clientes c JOIN puntos_suministro p ON p.cliente_id = c.id", vec![]).unwrap();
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
        state.login(SQLITE_032_PASSWORD).unwrap();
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
        state.login(SQLITE_032_PASSWORD).unwrap();
        let after_reopen = state.select(query, vec![]).unwrap();
        state.execute(insert, vec![]).unwrap();
        state.logout().unwrap();
        state.login(SQLITE_032_PASSWORD).unwrap();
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
            include_bytes!("../tests/fixtures/rusqlite-0.32.1/legacy.sqlite"),
        )
        .unwrap();
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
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
        let original = include_bytes!("../tests/fixtures/rusqlite-0.32.1/legacy.sqlite");
        fs::write(state.legacy_db_path(), original).unwrap();
        let blocker = state.enc_db_path().with_extension("enc.tmp");
        fs::create_dir(&blocker).unwrap();
        assert!(state.open_db([4; 32]).is_err());
        assert_eq!(fs::read(state.legacy_db_path()).unwrap(), original);
        assert!(state.conn.is_none() && state.mdk.is_none());
        fs::remove_dir(blocker).unwrap();
        state.open_db([4; 32]).unwrap();
        assert!(!state.legacy_db_path().exists());
        assert!(state.enc_db_path().is_file());
        state.logout().unwrap();
        state.open_db([4; 32]).unwrap();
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
        state.open_db([4; 32]).unwrap();
        let original = fs::read(state.enc_db_path()).unwrap();
        let blocker = state.enc_db_path().with_extension("enc.tmp");
        fs::create_dir(&blocker).unwrap();
        let bytes = include_bytes!("../tests/fixtures/rusqlite-0.32.1/legacy.sqlite");
        assert!(state.import_legacy_sqlite(bytes).is_err());
        assert!(state
            .select("SELECT id FROM clientes", vec![])
            .unwrap()
            .is_empty());
        assert_eq!(fs::read(state.enc_db_path()).unwrap(), original);
        fs::remove_dir_all(dir).unwrap();
    }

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
            "../tests/fixtures/argon2-0.5.3/derived-keys.json"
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
    fn test_pre_upgrade_vault_password_change_preserves_existing_data() {
        let dir = setup_test_dir("pre_upgrade_password_change");
        fs::write(dir.join("comparetica.db.enc"), SQLITE_032_DATABASE).unwrap();
        fs::write(dir.join("vault.json"), SQLITE_032_VAULT).unwrap();
        let metadata: Value = serde_json::from_str(include_str!(
            "../tests/fixtures/rusqlite-0.32.1/metadata.json"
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
            "../tests/fixtures/rusqlite-0.32.1/metadata.json"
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
                "../tests/fixtures/rusqlite-0.32.1/legacy.sqlite"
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
        let empty_test_dir =
            std::env::temp_dir().join(format!("comparetica_test_empty_{}", test_id));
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
        let test_dir =
            std::env::temp_dir().join(format!("comparetica_test_legacy_import_{}", test_id));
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
    fn test_restore_rejects_wrong_password_without_changing_active_data() {
        let source_dir = setup_test_dir("restore_source_wrong_password");
        let target_dir = setup_test_dir("restore_target_wrong_password");

        let mut source = DbState::new(source_dir.clone());
        source.setup_master_password("SourcePassword123").unwrap();
        source
            .execute(
                "INSERT INTO comercializadoras (nombre) VALUES ('Source');",
                vec![],
            )
            .unwrap();
        let backup_db = fs::read(source.enc_db_path()).unwrap();
        let backup_vault = fs::read(source.vault_path()).unwrap();

        let mut target = DbState::new(target_dir.clone());
        target.setup_master_password("TargetPassword123").unwrap();
        target
            .execute(
                "INSERT INTO comercializadoras (nombre) VALUES ('Target');",
                vec![],
            )
            .unwrap();
        let original_db = fs::read(target.enc_db_path()).unwrap();
        let original_vault = fs::read(target.vault_path()).unwrap();

        let result = target.restore_encrypted_backup(&backup_db, &backup_vault, "WrongPassword123");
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
        source.setup_master_password("SourcePassword123").unwrap();
        let mut backup_db = fs::read(source.enc_db_path()).unwrap();
        let backup_vault = fs::read(source.vault_path()).unwrap();
        let last = backup_db.len() - 1;
        backup_db[last] ^= 0x01;

        let mut target = DbState::new(target_dir.clone());
        target.setup_master_password("TargetPassword123").unwrap();
        let original_db = fs::read(target.enc_db_path()).unwrap();
        let original_vault = fs::read(target.vault_path()).unwrap();

        let result =
            target.restore_encrypted_backup(&backup_db, &backup_vault, "SourcePassword123");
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
        source.setup_master_password("SourcePassword123").unwrap();
        let backup_db = fs::read(source.enc_db_path()).unwrap();
        let mut vault: serde_json::Value =
            serde_json::from_slice(&fs::read(source.vault_path()).unwrap()).unwrap();
        vault["salt_recovery"] = serde_json::Value::String("not base64".to_string());
        let backup_vault = serde_json::to_vec(&vault).unwrap();

        let mut target = DbState::new(target_dir.clone());
        target.setup_master_password("TargetPassword123").unwrap();
        let original_db = fs::read(target.enc_db_path()).unwrap();
        let original_vault = fs::read(target.vault_path()).unwrap();

        assert!(target
            .restore_encrypted_backup(&backup_db, &backup_vault, "SourcePassword123")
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
        source.setup_master_password("SourcePassword123").unwrap();
        source
            .execute(
                "INSERT INTO comercializadoras (nombre) VALUES ('Source');",
                vec![],
            )
            .unwrap();
        let backup_db = fs::read(source.enc_db_path()).unwrap();
        let backup_vault = fs::read(source.vault_path()).unwrap();

        let mut target = DbState::new(target_dir.clone());
        target.setup_master_password("TargetPassword123").unwrap();
        target
            .execute(
                "INSERT INTO comercializadoras (nombre) VALUES ('Target');",
                vec![],
            )
            .unwrap();

        target
            .restore_encrypted_backup(&backup_db, &backup_vault, "SourcePassword123")
            .unwrap();
        assert!(!target.get_status().unwrap().is_unlocked);
        drop(target);

        let mut reopened = DbState::new(target_dir.clone());
        assert!(reopened.login("TargetPassword123").is_err());
        reopened.login("SourcePassword123").unwrap();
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
        source.setup_master_password("SourcePassword123").unwrap();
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
            .restore_encrypted_backup(&backup_db, &backup_vault, "SourcePassword123")
            .unwrap();
        assert!(!target_dir.join("restore-in-progress.json").exists());
        drop(target);

        let mut reopened = DbState::new(target_dir.clone());
        reopened.login("SourcePassword123").unwrap();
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
        target.setup_master_password("TargetPassword123").unwrap();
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
        recovered.login("TargetPassword123").unwrap();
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
        state.setup_master_password("Password123").unwrap();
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

        let state = DbState::new(dir.clone());
        state.discard_restore_artifacts().unwrap();
        fs::remove_file(state.enc_db_path()).unwrap();
        fs::remove_file(state.vault_path()).unwrap();
        state.recover_interrupted_restore().unwrap();
        assert!(!state.enc_db_path().exists());
        assert!(!state.vault_path().exists());

        drop(state);
        fs::remove_dir_all(dir).unwrap();
    }
}

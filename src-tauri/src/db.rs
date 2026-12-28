mod client_import;
mod crypto;
mod queries;
mod restore;
mod schema;
mod session;
mod storage;

#[cfg(test)]
mod tests;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

#[derive(Deserialize)]
pub struct SqlStatement {
    pub query: String,
    pub params: Vec<serde_json::Value>,
    pub expected_rows: Option<usize>,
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
struct VaultConfig {
    pub is_initialized: bool,
    pub salt_password: String,
    pub salt_recovery: String,
    pub encrypted_mdk_password: String,
    pub encrypted_mdk_recovery: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DbStatus {
    pub is_initialized: bool,
    pub is_unlocked: bool,
    pub needs_migration: bool,
}

pub struct DbState {
    conn: Option<Connection>,
    mdk: Option<[u8; 32]>,
    pub(crate) app_data_dir: PathBuf,
}

pub type SharedDbState = Arc<Mutex<DbState>>;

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

    pub(crate) fn lock_session(&mut self) {
        self.conn = None;
        self.mdk = None;
    }
}

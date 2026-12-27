use super::crypto::*;
use crate::test_support::{test_password, SQLITE_032, SQLITE_032_DATABASE, SQLITE_032_VAULT};
use base64::{engine::general_purpose, Engine as _};
use serde_json::Value;

use super::*;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

fn assert_fresh_salts(previous: &VaultConfig, current: &VaultConfig) {
    let mut seen = std::collections::HashSet::new();
    for vault in [previous, current] {
        for encoded in [&vault.salt_password, &vault.salt_recovery] {
            let salt = general_purpose::STANDARD.decode(encoded).unwrap();
            assert_eq!(salt.len(), 32);
            assert!(seen.insert(salt), "Cada sal debe ser distinta");
        }
    }
}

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

mod compatibility;
mod imports;
mod persistence;
mod restore;
mod session;
mod transactions;

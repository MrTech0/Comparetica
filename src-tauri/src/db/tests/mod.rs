use super::crypto::*;
use base64::{engine::general_purpose, Engine as _};
use rand::{rng, Rng};
use serde_json::Value;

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
    include_bytes!("../../../tests/fixtures/rusqlite-0.32.1/database.enc");
const SQLITE_032_VAULT: &[u8] =
    include_bytes!("../../../tests/fixtures/rusqlite-0.32.1/vault.json");

mod compatibility;
mod imports;
mod persistence;
mod restore;
mod session;
mod transactions;

use std::sync::LazyLock;

pub(crate) fn test_password() -> String {
    format!("{:032x}", rand::random::<u128>())
}

// La copia histórica debe abrirse con las credenciales sintéticas de su propio manifiesto.
#[derive(serde::Deserialize)]
pub(crate) struct FixtureCredentials<'a> {
    pub password: &'a str,
    pub recovery_key: &'a str,
}

pub(crate) static SQLITE_032: LazyLock<FixtureCredentials<'static>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../fixtures/rusqlite-0.32.1/metadata.json"))
        .expect("Metadatos de la copia de prueba de rusqlite 0.32.1")
});
pub(crate) const SQLITE_032_DATABASE: &[u8] =
    include_bytes!("../fixtures/rusqlite-0.32.1/database.enc");
pub(crate) const SQLITE_032_VAULT: &[u8] = include_bytes!("../fixtures/rusqlite-0.32.1/vault.json");

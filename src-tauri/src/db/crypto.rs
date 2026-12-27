use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Key, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose, Engine as _};
use rand::{rng, Rng};

pub(super) const UNAMBIGUOUS_ALPHABET: &[u8] = b"2345679ACDEFGHJKMNPQRSTVWXYZ";

pub(super) fn generate_unambiguous_recovery_key() -> String {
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

pub(super) fn derive_key(secret: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    // Argon2 escribe la salida completa del tamaño que requiere AES-256.
    let mut key = Key::<Aes256Gcm>::default();
    let params = Params::new(65536, 3, 1, Some(key.len())).map_err(|e| e.to_string())?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    argon2
        .hash_password_into(secret.as_bytes(), salt, &mut key)
        .map_err(|e| e.to_string())?;
    Ok(key.into())
}

pub(super) fn encrypt_bytes(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let nonce_bytes = rand::random::<[u8; 12]>();
    let nonce = Nonce::from(nonce_bytes);
    let ciphertext = cipher
        .encrypt(&nonce, plaintext)
        .map_err(|e| e.to_string())?;

    let mut combined = Vec::with_capacity(12 + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);
    Ok(combined)
}

pub(super) fn decrypt_bytes(key: &[u8; 32], combined: &[u8]) -> Result<Vec<u8>, String> {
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

pub(super) fn encrypt_aes_gcm(key: &[u8; 32], plaintext: &[u8]) -> Result<String, String> {
    let combined = encrypt_bytes(key, plaintext)?;
    Ok(general_purpose::STANDARD.encode(combined))
}

pub(super) fn decrypt_aes_gcm(key: &[u8; 32], encoded: &str) -> Result<Vec<u8>, String> {
    let combined = general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| e.to_string())?;
    decrypt_bytes(key, &combined)
}

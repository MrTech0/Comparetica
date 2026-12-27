use base64::{engine::general_purpose::STANDARD, Engine as _};
use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
use lopdf::{Document, EncryptionState, EncryptionVersion, LoadOptions, Permissions};
use std::collections::BTreeMap;
use std::sync::Arc;

const PDF_ERROR: &str = "No se ha podido cifrar el PDF. Se ha cancelado la exportación.";
const PASSWORD_ERROR: &str = "La contraseña del PDF debe tener hasta 127 bytes UTF-8 y usar caracteres compatibles con el lector.";

#[tauri::command]
pub(crate) async fn encrypt_pdf(base64_data: String, password: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || protect(&base64_data, &password))
        .await
        .map_err(|_| PDF_ERROR.to_owned())?
}

struct PdfPassword<'a>(&'a str);

impl<'a> TryFrom<&'a str> for PdfPassword<'a> {
    type Error = &'static str;

    fn try_from(value: &'a str) -> Result<Self, Self::Error> {
        // R6 aplica SASLprep y recorta a 127 bytes. Rechazar cualquier cambio silencioso.
        if value.is_empty()
            || value.len() > 127
            || !stringprep::saslprep(value).is_ok_and(|prepared| prepared == value)
        {
            return Err(PASSWORD_ERROR);
        }
        Ok(Self(value))
    }
}

fn protect(base64_data: &str, password: &str) -> Result<String, String> {
    let password = PdfPassword::try_from(password)?;
    let input = STANDARD.decode(base64_data).map_err(|_| PDF_ERROR)?;
    let options = LoadOptions {
        strict: true,
        ..Default::default()
    };
    let mut pdf = Document::load_mem_with_options(&input, options).map_err(|_| PDF_ERROR)?;
    if pdf.is_encrypted() || pdf.was_encrypted() || pdf.page_iter().next().is_none() {
        return Err(PDF_ERROR.to_owned());
    }
    pdf.version = "2.0".to_owned();

    // En lopdf, V5 implementa la revisión 6. La clave del propietario es independiente y de un solo uso.
    let key = rand::random::<[u8; 32]>();
    let owner = STANDARD.encode(rand::random::<[u8; 32]>());
    let filter: Arc<dyn CryptFilter> = Arc::new(Aes256CryptFilter);
    let state = EncryptionState::try_from(EncryptionVersion::V5 {
        encrypt_metadata: true,
        crypt_filters: BTreeMap::from([(b"StdCF".to_vec(), filter)]),
        file_encryption_key: &key,
        stream_filter: b"StdCF".to_vec(),
        string_filter: b"StdCF".to_vec(),
        owner_password: &owner,
        user_password: password.0,
        permissions: Permissions::PRINTABLE
            | Permissions::PRINTABLE_IN_HIGH_QUALITY
            | Permissions::COPYABLE
            | Permissions::COPYABLE_FOR_ACCESSIBILITY,
    })
    .map_err(|_| PDF_ERROR)?;
    pdf.encrypt(&state).map_err(|_| PDF_ERROR)?;
    let mut encrypted = Vec::new();
    pdf.save_to(&mut encrypted).map_err(|_| PDF_ERROR)?;
    Ok(STANDARD.encode(encrypted))
}

#[cfg(test)]
#[path = "../../tests/unit/pdf.rs"]
mod tests;

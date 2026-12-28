use crate::dropped_files;

#[tauri::command]
pub(crate) fn save_pdf(filename: String, base64_data: String) -> Result<String, String> {
    use base64::{engine::general_purpose, Engine as _};
    use std::fs::File;
    use std::io::Write;

    let bytes = general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| e.to_string())?;

    let path = rfd::FileDialog::new()
        .set_file_name(&filename)
        .add_filter("PDF", &["pdf"])
        .save_file();

    if let Some(path) = path {
        let mut file = File::create(&path).map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        Ok(path.to_string_lossy().to_string())
    } else {
        Err("Cancelado por el usuario".to_string())
    }
}

#[tauri::command]
pub(crate) fn read_text_file(
    window: tauri::Window,
    state: tauri::State<'_, dropped_files::SharedDroppedFileState>,
    path: String,
) -> Result<Vec<u8>, String> {
    let files = state.lock().map_err(|e| e.to_string())?;
    files.read_csv(window.label(), std::path::Path::new(&path))
}

#[tauri::command]
pub(crate) fn read_dropped_logo_file(
    window: tauri::Window,
    state: tauri::State<'_, dropped_files::SharedDroppedFileState>,
    path: String,
) -> Result<Vec<u8>, String> {
    let files = state.lock().map_err(|e| e.to_string())?;
    files.read_logo(window.label(), std::path::Path::new(&path))
}

#[tauri::command]
pub(crate) fn open_email_with_attachment(
    recipient: String,
    pdf_filename: String,
    pdf_base64: String,
) -> Result<String, String> {
    use std::fs::File;
    use std::io::Write;

    let eml_content = compose_draft(&recipient, &pdf_filename, &pdf_base64)?;

    // Save EML to temporary file
    let temp_dir = std::env::temp_dir();
    let random_id = rand::random::<u128>();
    let eml_filename = format!("comparativa_correo_{}.eml", random_id);
    let eml_path = temp_dir.join(&eml_filename);

    let mut file = File::create_new(&eml_path).map_err(|e| e.to_string())?;
    file.write_all(eml_content.as_bytes())
        .map_err(|e| e.to_string())?;

    drop(file);
    open::that_detached(&eml_path).map_err(|e| e.to_string())?;

    Ok("Correo abierto correctamente".to_string())
}

pub(super) fn compose_draft(
    recipient: &str,
    pdf_filename: &str,
    pdf_base64: &str,
) -> Result<String, String> {
    if recipient.contains(['\r', '\n']) || pdf_filename.contains(['\r', '\n', '"']) {
        return Err("El destinatario o el nombre del archivo no son válidos.".to_string());
    }

    // Wrap base64 string to 76 chars per line for MIME spec compliance
    let mut wrapped_base64 = String::new();
    let chars: Vec<char> = pdf_base64.chars().collect();
    for chunk in chars.chunks(76) {
        let line: String = chunk.iter().collect();
        wrapped_base64.push_str(&line);
        wrapped_base64.push_str("\r\n");
    }

    // Generate EML content with X-Unsent: 1 to force compose mode
    Ok(format!(
        "X-Unsent: 1\r\n\
         To: {}\r\n\
         Subject: \r\n\
         MIME-Version: 1.0\r\n\
         Content-Type: multipart/mixed; boundary=\"boundary\"\r\n\
         \r\n\
         --boundary\r\n\
         Content-Type: text/plain; charset=\"utf-8\"\r\n\
         Content-Transfer-Encoding: 7bit\r\n\
         \r\n\
         \r\n\
         --boundary\r\n\
         Content-Type: application/pdf; name=\"{}\"\r\n\
         Content-Transfer-Encoding: base64\r\n\
         Content-Disposition: attachment; filename=\"{}\"\r\n\
         \r\n\
         {}\r\n\
         --boundary--\r\n",
        recipient, pdf_filename, pdf_filename, wrapped_base64
    ))
}

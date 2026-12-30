use crate::{db, dropped_files};

#[tauri::command]
pub(crate) fn save_comparison_pdf(
    state: tauri::State<'_, db::SharedDbState>,
    filename: String,
    base64_data: String,
    comparison_id: i64,
    client_id: i64,
) -> Result<String, String> {
    state
        .lock()
        .map_err(|e| e.to_string())?
        .check_report_access(comparison_id, client_id, None)?;
    save_document(
        filename,
        base64_data,
        Some((&state, comparison_id, client_id)),
    )
}

#[tauri::command]
pub(crate) fn save_pdf(filename: String, base64_data: String) -> Result<String, String> {
    save_document(filename, base64_data, None)
}

fn save_document(
    filename: String,
    base64_data: String,
    report: Option<(&db::SharedDbState, i64, i64)>,
) -> Result<String, String> {
    use base64::{engine::general_purpose, Engine as _};
    let bytes = general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| e.to_string())?;

    let path = rfd::FileDialog::new()
        .set_file_name(&filename)
        .add_filter("PDF", &["pdf"])
        .save_file();

    let path = path.ok_or("Cancelado por el usuario")?;
    write_selected_pdf(&path, &bytes, report)?;
    Ok(path.to_string_lossy().to_string())
}

fn write_selected_pdf(
    path: &std::path::Path,
    bytes: &[u8],
    report: Option<(&db::SharedDbState, i64, i64)>,
) -> Result<(), String> {
    // No retener la base mientras se elige carpeta. Comprobar de nuevo antes de crear o truncar.
    let _access = if let Some((state, comparison_id, client_id)) = report {
        let guard = state.lock().map_err(|e| e.to_string())?;
        guard.check_report_access(comparison_id, client_id, None)?;
        Some(guard)
    } else {
        None
    };
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

#[cfg(test)]
#[test]
fn late_block_preserves_existing_pdf_and_denies_new_files_after_reopen() {
    use std::{
        fs,
        sync::{Arc, Mutex},
    };
    let dir = tempfile::tempdir().unwrap();
    let mut db = db::DbState::new(dir.path().to_path_buf());
    let key = rand::random();
    db.open_db(key).unwrap();
    db.execute(
        "INSERT INTO clientes(id,nombre_empresa,cif) VALUES (7,'Demo','F7')",
        vec![],
    )
    .unwrap();
    db.execute(r#"INSERT INTO comparativas(id,cliente_nombre,tipo_energia,datos_cliente_json) VALUES(3,'Demo','GAS','{"clientId":7}')"#,vec![]).unwrap();
    let state = Arc::new(Mutex::new(db));
    let report = Some((&state, 3, 7));
    let path = dir.path().join("previo.pdf");
    write_selected_pdf(&path, b"anterior", report).unwrap();
    {
        let mut db = state.lock().unwrap();
        db.check_report_access(3, 7, None).unwrap();
        db.execute("UPDATE clientes SET estado='bloqueado' WHERE id=7", vec![])
            .unwrap();
    }
    assert!(write_selected_pdf(&path, b"cambio", report).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"anterior");
    {
        let mut db = state.lock().unwrap();
        db.logout().unwrap();
        db.open_db(key).unwrap();
    }
    let new_path = dir.path().join("nuevo.pdf");
    assert!(write_selected_pdf(&new_path, b"nuevo", report).is_err());
    assert!(!new_path.exists());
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
    state: tauri::State<'_, db::SharedDbState>,
    comparison_id: i64,
    client_id: i64,
    recipient: String,
    pdf_filename: String,
    pdf_base64: String,
) -> Result<String, String> {
    use std::fs::File;
    use std::io::Write;

    let eml_content = compose_draft(&recipient, &pdf_filename, &pdf_base64)?;

    let guard = state.lock().map_err(|e| e.to_string())?;
    guard.check_report_access(comparison_id, client_id, Some(&recipient))?;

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

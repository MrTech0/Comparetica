pub(crate) const LOGO_FORMATS: &[(&str, &str)] = &[
    ("logo.svg", "image/svg+xml"),
    ("logo.png", "image/png"),
    ("logo.jpg", "image/jpeg"),
    ("logo.jpeg", "image/jpeg"),
    ("logo.webp", "image/webp"),
    ("logo.avif", "image/avif"),
];

pub(crate) fn read_company_logo_file(
    app_data_dir: &std::path::Path,
) -> Result<Option<String>, String> {
    use base64::{engine::general_purpose, Engine as _};
    use std::fs;

    for &(name, mime) in LOGO_FORMATS {
        // exists() puede ocultar un error de acceso. Solo continuar si el archivo falta.
        let content = match fs::read(app_data_dir.join(name)) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err(format!("No se pudo leer {name}.")),
        };
        if content.is_empty() {
            return Err(format!("El archivo {name} está vacío."));
        }
        let encoded = general_purpose::STANDARD.encode(content);
        return Ok(Some(format!("data:{mime};base64,{encoded}")));
    }

    Ok(None)
}

pub(crate) fn remove_logos(dir: &std::path::Path, keep: Option<&str>) -> Result<(), String> {
    for &(name, _) in LOGO_FORMATS {
        if Some(name) == keep {
            continue;
        }
        match std::fs::remove_file(dir.join(name)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("No se pudo eliminar {name}: {e}")),
        }
    }
    Ok(())
}

pub(crate) fn save_company_logo_file(
    app_data_dir: &std::path::Path,
    base64_data: &str,
    extension: &str,
) -> Result<String, String> {
    use base64::{engine::general_purpose, Engine as _};
    use std::fs;
    use std::io::Write;

    let ext = extension.to_lowercase();
    // Input SVG is optimized by the frontend before persisting it.
    if ext != "png" {
        return Err("El logotipo debe guardarse como PNG optimizado.".to_string());
    }

    let bytes = general_purpose::STANDARD
        .decode(base64_data)
        .map_err(|e| e.to_string())?;
    if bytes.len() < 33
        || &bytes[..8] != b"\x89PNG\r\n\x1a\n"
        || &bytes[8..16] != b"\x00\x00\x00\x0dIHDR"
    {
        return Err("El logotipo optimizado no es un PNG válido.".to_string());
    }
    let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
    if width == 0 || height == 0 || width.max(height) > 512 {
        return Err(
            "El PNG optimizado debe tener un máximo de 512 px en su lado mayor.".to_string(),
        );
    }
    fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;

    let file_name = format!("logo.{}", ext);
    let logo_path = app_data_dir.join(&file_name);
    let temporary_path = app_data_dir.join(format!(".logo-{}.tmp", rand::random::<u64>()));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary_path)
        .map_err(|e| e.to_string())?;

    // Completar la escritura antes de reemplazar o retirar el logo anterior.
    let write_result = (|| {
        file.write_all(&bytes)?;
        file.sync_all()
    })();
    drop(file);
    if let Err(error) = write_result.and_then(|_| fs::rename(&temporary_path, &logo_path)) {
        let _ = fs::remove_file(&temporary_path);
        return Err(error.to_string());
    }

    remove_logos(app_data_dir, Some(&file_name))?;

    Ok(file_name)
}

#[cfg(test)]
mod company_logo_tests {
    use super::{read_company_logo_file, remove_logos, save_company_logo_file};
    use base64::{engine::general_purpose, Engine as _};
    use std::{fs, path::PathBuf};

    const PNG_DATA: &str = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC";

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let path = std::env::temp_dir()
                .join(format!("comparetica_logo_test_{}", rand::random::<u64>()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn read_distinguishes_absence_from_an_unreadable_or_empty_logo_and_retries() {
        let dir = TestDirectory::new();
        assert_eq!(read_company_logo_file(&dir.0).unwrap(), None);

        let path = dir.0.join("logo.png");
        fs::create_dir(&path).unwrap();
        assert!(read_company_logo_file(&dir.0).is_err());
        fs::remove_dir(&path).unwrap();
        fs::write(&path, []).unwrap();
        assert!(read_company_logo_file(&dir.0).is_err());

        fs::write(&path, general_purpose::STANDARD.decode(PNG_DATA).unwrap()).unwrap();
        assert_eq!(
            read_company_logo_file(&dir.0).unwrap(),
            Some(format!("data:image/png;base64,{PNG_DATA}"))
        );
    }

    #[test]
    fn delete_reports_file_errors_and_ignores_absent_logos() {
        let dir = TestDirectory::new();
        remove_logos(&dir.0, None).unwrap();
        fs::create_dir(dir.0.join("logo.png")).unwrap();
        assert!(remove_logos(&dir.0, None).unwrap_err().contains("logo.png"));
    }

    #[test]
    fn invalid_base64_preserves_the_previous_logo() {
        let dir = TestDirectory::new();
        let previous = dir.0.join("logo.png");
        fs::write(&previous, b"previous logo").unwrap();
        assert!(save_company_logo_file(&dir.0, "not base64!", "png").is_err());
        assert_eq!(fs::read(&previous).unwrap(), b"previous logo");
    }

    #[test]
    fn unsupported_extension_preserves_the_previous_logo() {
        let dir = TestDirectory::new();
        let previous = dir.0.join("logo.png");
        fs::write(&previous, b"previous logo").unwrap();
        let data = general_purpose::STANDARD.encode(b"new logo");
        assert!(save_company_logo_file(&dir.0, &data, "gif").is_err());
        assert_eq!(fs::read(&previous).unwrap(), b"previous logo");
    }

    #[test]
    fn only_optimized_png_storage_is_accepted_without_touching_existing_logos() {
        let dir = TestDirectory::new();
        let previous = dir.0.join("logo.webp");
        fs::write(&previous, b"previous logo").unwrap();
        let data = general_purpose::STANDARD.encode(b"new raster logo");
        for extension in ["svg", "jpg", "jpeg", "webp", "avif"] {
            assert!(
                save_company_logo_file(&dir.0, &data, extension).is_err(),
                "{} must be rejected",
                extension
            );
            assert_eq!(fs::read(&previous).unwrap(), b"previous logo");
            assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
        }
    }

    #[test]
    fn a_failed_replacement_preserves_the_previous_logo_and_removes_temporary_files() {
        let dir = TestDirectory::new();
        let previous = dir.0.join("logo.svg");
        fs::write(&previous, b"previous logo").unwrap();
        fs::create_dir(dir.0.join("logo.png")).unwrap();
        assert!(save_company_logo_file(&dir.0, PNG_DATA, "png").is_err());
        assert_eq!(fs::read(&previous).unwrap(), b"previous logo");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 2);
    }

    #[test]
    fn a_successful_format_change_removes_only_previous_logos() {
        let dir = TestDirectory::new();
        fs::write(dir.0.join("logo.webp"), b"previous webp").unwrap();
        fs::write(dir.0.join("logo.png"), b"previous png").unwrap();
        fs::write(dir.0.join("logo.svg"), b"previous svg source").unwrap();
        fs::write(dir.0.join("keep.txt"), b"unrelated file").unwrap();
        assert_eq!(
            save_company_logo_file(&dir.0, PNG_DATA, "PNG").unwrap(),
            "logo.png"
        );
        assert_eq!(
            fs::read(dir.0.join("logo.png")).unwrap(),
            general_purpose::STANDARD.decode(PNG_DATA).unwrap()
        );
        assert_eq!(fs::read(dir.0.join("keep.txt")).unwrap(), b"unrelated file");
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 2);
    }

    #[test]
    fn an_existing_logo_can_be_replaced_with_the_same_format() {
        let dir = TestDirectory::new();
        fs::write(dir.0.join("logo.png"), b"previous logo").unwrap();
        assert_eq!(
            save_company_logo_file(&dir.0, PNG_DATA, "png").unwrap(),
            "logo.png"
        );
        assert_eq!(
            fs::read(dir.0.join("logo.png")).unwrap(),
            general_purpose::STANDARD.decode(PNG_DATA).unwrap()
        );
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }

    #[test]
    fn invalid_or_oversized_png_preserves_the_previous_logo() {
        let dir = TestDirectory::new();
        fs::write(dir.0.join("logo.svg"), b"previous source").unwrap();
        let invalid = general_purpose::STANDARD.encode(b"not a PNG");
        assert!(save_company_logo_file(&dir.0, &invalid, "png").is_err());
        let mut oversized = general_purpose::STANDARD.decode(PNG_DATA).unwrap();
        oversized[16..20].copy_from_slice(&513_u32.to_be_bytes());
        assert!(save_company_logo_file(
            &dir.0,
            &general_purpose::STANDARD.encode(oversized),
            "png"
        )
        .is_err());
        assert_eq!(
            fs::read(dir.0.join("logo.svg")).unwrap(),
            b"previous source"
        );
        assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 1);
    }
}

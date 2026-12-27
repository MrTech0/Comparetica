use super::{protect, PdfPassword, PASSWORD_ERROR};
use crate::commands::files::compose_draft;
use crate::test_support::test_password;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use lopdf::{dictionary, Document, LoadOptions, Permissions, Stream};

const CONTENT: &[u8] = b"BT (Comparativa confidencial) Tj ET";

fn report() -> String {
    let mut pdf = Document::with_version("1.3");
    let pages = pdf.new_object_id();
    let stream = pdf.add_object(Stream::new(dictionary! {}, CONTENT.to_vec()));
    let page = pdf.add_object(dictionary! {
        "Type" => "Page", "Parent" => pages, "Contents" => stream,
        "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
    });
    pdf.objects.insert(
        pages,
        dictionary! {
            "Type" => "Pages", "Count" => 1, "Kids" => vec![page.into()],
        }
        .into(),
    );
    let root = pdf.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages });
    let info =
        pdf.add_object(dictionary! { "Title" => lopdf::Object::string_literal("Titulo privado") });
    pdf.trailer.set("Root", root);
    pdf.trailer.set("Info", info);
    pdf.trailer.set(
        "ID",
        vec![lopdf::Object::string_literal("0123456789abcdef"); 2],
    );
    let mut bytes = Vec::new();
    pdf.save_to(&mut bytes).unwrap();
    STANDARD.encode(bytes)
}

#[test]
fn report_requires_user_password_and_preserves_print_and_copy() {
    let input = report();
    let password = format!("Contraseña {}", test_password());
    let encrypted = protect(&input, &password).unwrap();
    let bytes = STANDARD.decode(&encrypted).unwrap();
    assert!(bytes.starts_with(b"%PDF-2.0"));
    for secret in [CONTENT, b"Titulo privado", password.as_bytes()] {
        assert!(!bytes.windows(secret.len()).any(|part| part == secret));
    }
    let pdf = Document::load_mem(&bytes).unwrap();
    let encryption = pdf
        .get_object(pdf.trailer.get(b"Encrypt").unwrap().as_reference().unwrap())
        .unwrap()
        .as_dict()
        .unwrap();
    for (field, value) in [("V", 5), ("R", 6), ("Length", 256)] {
        assert_eq!(
            encryption.get(field.as_bytes()).unwrap().as_i64().unwrap(),
            value
        );
    }
    let permissions =
        Permissions::from_bits_truncate(encryption.get(b"P").unwrap().as_i64().unwrap() as u64);
    assert_eq!(
        permissions,
        Permissions::PRINTABLE
            | Permissions::PRINTABLE_IN_HIGH_QUALITY
            | Permissions::COPYABLE
            | Permissions::COPYABLE_FOR_ACCESSIBILITY
    );
    assert!(pdf.authenticate_password("").is_err());
    assert!(pdf.authenticate_password(&test_password()).is_err());
    assert!(pdf.authenticate_owner_password(&password).is_err());
    assert!(pdf
        .authenticate_password(&format!("{password}_owner"))
        .is_err());
    let pdf =
        Document::load_mem_with_options(&bytes, LoadOptions::with_password(&password)).unwrap();
    let streams = pdf.get_page_contents(pdf.get_pages()[&1]);
    assert_eq!(streams.len(), 1);
    assert_eq!(
        pdf.get_object(streams[0])
            .unwrap()
            .as_stream()
            .unwrap()
            .content,
        CONTENT
    );
    assert_ne!(encrypted, protect(&input, &password).unwrap());
}

#[test]
fn rejects_empty_ambiguous_or_truncated_passwords() {
    for invalid in ["", "\u{00ad}", "a\u{0007}", &"á".repeat(64)] {
        assert_eq!(PdfPassword::try_from(invalid).err(), Some(PASSWORD_ERROR));
    }
}

#[test]
fn preserves_valid_spaces_and_non_ascii_characters_in_the_pdf_password() {
    let original = format!("  Contraseña {}  ", test_password());
    let encrypted = protect(&report(), &original).unwrap();
    let bytes = STANDARD.decode(encrypted).unwrap();
    let pdf = Document::load_mem(&bytes).unwrap();
    assert!(pdf.authenticate_password(&original).is_ok());
    assert!(pdf.authenticate_password(original.trim()).is_err());
}

#[test]
fn enforces_the_utf8_byte_limit_before_encrypting() {
    let input = report();
    let password = test_password();
    let limit = format!("{password}{}x", "á".repeat(47));
    assert_eq!(limit.len(), 127);
    assert_eq!(
        protect(&input, &format!("{limit}x")).unwrap_err(),
        PASSWORD_ERROR
    );
    assert_eq!(
        protect(&input, &format!("{password}\u{00ad}")).unwrap_err(),
        PASSWORD_ERROR
    );
    let bytes = STANDARD.decode(protect(&input, &limit).unwrap()).unwrap();
    assert_eq!(
        Document::load_mem_with_options(&bytes, LoadOptions::with_password(&limit))
            .unwrap()
            .get_pages()
            .len(),
        1
    );
}

#[test]
fn rejects_invalid_pdf_data() {
    let password = test_password();
    for invalid in ["?", &STANDARD.encode(b"no es un PDF")] {
        assert!(protect(invalid, &password).is_err());
    }
}

#[test]
fn draft_contains_the_exact_encrypted_attachment_without_the_password() {
    let password = test_password();
    let encrypted = protect(&report(), &password).unwrap();
    let draft = compose_draft("demo@example.invalid", "informe.pdf", &encrypted).unwrap();
    assert!(!draft.contains(&password));
    let (_, part) = draft
        .split_once("filename=\"informe.pdf\"\r\n\r\n")
        .unwrap();
    let (wrapped, _) = part.split_once("\r\n--boundary--").unwrap();
    assert!(wrapped.lines().all(|line| line.len() <= 76));
    assert_eq!(wrapped.replace("\r\n", ""), encrypted);
}

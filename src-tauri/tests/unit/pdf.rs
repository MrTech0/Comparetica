use super::protect;
use crate::commands::files::compose_draft;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use lopdf::{dictionary, Document, LoadOptions, Permissions, Stream};

const SECRET: &str = "Contraseña de prueba 42";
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
    let encrypted = protect(&input, SECRET).unwrap();
    let bytes = STANDARD.decode(&encrypted).unwrap();
    assert!(bytes.starts_with(b"%PDF-2.0"));
    for secret in [CONTENT, b"Titulo privado", SECRET.as_bytes()] {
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
    assert!(pdf.authenticate_password("incorrecta").is_err());
    assert!(pdf.authenticate_owner_password(SECRET).is_err());
    assert!(pdf
        .authenticate_password(&format!("{SECRET}_owner"))
        .is_err());
    let pdf = Document::load_mem_with_options(&bytes, LoadOptions::with_password(SECRET)).unwrap();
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
    assert_ne!(encrypted, protect(&input, SECRET).unwrap());
}

#[test]
fn rejects_empty_ambiguous_or_truncated_passwords_and_invalid_data() {
    let input = report();
    for invalid in ["", "\u{00ad}", "a\u{0007}", &"á".repeat(64)] {
        assert!(protect(&input, invalid).is_err());
    }
    let limit = format!("{}x", "á".repeat(63));
    let bytes = STANDARD.decode(protect(&input, &limit).unwrap()).unwrap();
    assert_eq!(
        Document::load_mem_with_options(&bytes, LoadOptions::with_password(&limit))
            .unwrap()
            .get_pages()
            .len(),
        1
    );
    for invalid in ["?", &STANDARD.encode(b"no es un PDF")] {
        assert!(protect(invalid, SECRET).is_err());
    }
}

#[test]
fn draft_contains_the_exact_encrypted_attachment_without_the_password() {
    let encrypted = protect(&report(), SECRET).unwrap();
    let draft = compose_draft("demo@example.invalid", "informe.pdf", &encrypted).unwrap();
    assert!(!draft.contains(SECRET));
    let (_, part) = draft
        .split_once("filename=\"informe.pdf\"\r\n\r\n")
        .unwrap();
    let (wrapped, _) = part.split_once("\r\n--boundary--").unwrap();
    assert!(wrapped.lines().all(|line| line.len() <= 76));
    assert_eq!(wrapped.replace("\r\n", ""), encrypted);
}

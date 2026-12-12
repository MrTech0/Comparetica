use std::process::Command;

fn record_version(variable: &str, program: &std::ffi::OsStr) {
    let version = Command::new(program)
        .arg("--version")
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| String::from_utf8(output.stdout).ok());
    if let Some(line) = version.as_deref().and_then(|text| text.lines().next()) {
        println!("cargo:rustc-env={variable}={line}");
    }
}

fn main() {
    // Los usuarios del MSI no necesitan instalar las herramientas de compilación.
    record_version("BUILD_RUSTC", &std::env::var_os("RUSTC").unwrap());
    record_version("BUILD_NODE", "node".as_ref());
    tauri_build::build()
}

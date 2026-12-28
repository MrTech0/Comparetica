//! Configuración local compartida por la vista de copias y la limpieza al cerrar.
use serde_json::{Map, Value};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::Path,
};

pub(super) type Config = Map<String, Value>;

pub(super) fn read(dir: &Path) -> Result<Config, String> {
    match fs::read(dir.join("config.json")) {
        Ok(data) => serde_json::from_slice(&data)
            .map_err(|e| format!("Configuración de copias ilegible. {e}")),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Config::new()),
        Err(e) => Err(e.to_string()),
    }
}

pub(super) fn write(dir: &Path, config: &Config) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(config).map_err(|e| e.to_string())?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    // El plazo y la carpeta comparten archivo. Nunca truncar la configuración anterior.
    let temp = dir.join(format!(".config-{}.tmp", rand::random::<u64>()));
    let mut file = fs::File::create_new(&temp).map_err(|e| e.to_string())?;
    let result = file.write_all(&bytes).and_then(|_| file.sync_all());
    drop(file);
    if let Err(error) = result.and_then(|_| fs::rename(&temp, dir.join("config.json"))) {
        let _ = fs::remove_file(&temp);
        return Err(error.to_string());
    }
    Ok(())
}

fn validate(days: u32) -> Result<u32, String> {
    if (1..=365).contains(&days) {
        Ok(days)
    } else {
        Err("El plazo debe estar entre 1 y 365 días.".into())
    }
}

pub(super) fn retention(config: &Config) -> Result<u32, String> {
    match config.get("retention_days") {
        None => Ok(7),
        Some(value) => {
            let days = value
                .as_u64()
                .and_then(|n| u32::try_from(n).ok())
                .ok_or("Plazo de retención ilegible.")?;
            validate(days)
        }
    }
}

pub(super) fn get_retention(dir: &Path) -> Result<u32, String> {
    retention(&read(dir)?)
}

pub(super) fn set_retention(dir: &Path, days: u32) -> Result<u32, String> {
    validate(days)?;
    let mut config = read(dir)?;
    config.insert("retention_days".into(), days.into());
    write(dir, &config)?;
    Ok(days)
}

#[cfg(test)]
mod tests {
    use super::{get_retention, set_retention};
    use std::{fs, path::PathBuf};

    struct Profile(PathBuf);
    impl Profile {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("cmp-retention-{}", rand::random::<u64>()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for Profile {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn only_a_missing_setting_uses_seven_days() {
        let dir = Profile::new();
        let path = dir.0.join("config.json");
        assert_eq!(get_retention(&dir.0), Ok(7));
        fs::write(&path, "{}").unwrap();
        assert_eq!(get_retention(&dir.0), Ok(7));
        for value in [
            "{",
            "null",
            "[]",
            r#"{"retention_days":null}"#,
            r#"{"retention_days":0}"#,
            r#"{"retention_days":"19"}"#,
            r#"{"retention_days":4294967303}"#,
        ] {
            fs::write(&path, value).unwrap();
            assert!(get_retention(&dir.0).is_err(), "{value}");
        }
    }

    #[test]
    fn unreadable_settings_are_not_replaced() {
        let dir = Profile::new();
        let path = dir.0.join("config.json");
        for value in ["{", "[]", "false"] {
            fs::write(&path, value).unwrap();
            let result = set_retention(&dir.0, 19);
            assert_eq!(fs::read_to_string(&path).unwrap(), value);
            assert!(result.is_err());
        }
    }

    #[test]
    fn valid_retention_preserves_other_settings_and_can_be_retried() {
        let dir = Profile::new();
        let path = dir.0.join("config.json");
        fs::write(
            &path,
            r#"{"backup_dir":"test","retention_days":28,"backups_migrated_v2":true}"#,
        )
        .unwrap();
        for days in [0, 366, u32::MAX] {
            assert!(set_retention(&dir.0, days).is_err());
            assert_eq!(get_retention(&dir.0), Ok(28));
        }
        for days in [1, 365, 19] {
            assert_eq!(set_retention(&dir.0, days), Ok(days));
            assert_eq!(get_retention(&dir.0), Ok(days));
        }
        let stored: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(stored["backup_dir"], "test");
        assert_eq!(stored["backups_migrated_v2"], true);
    }
}

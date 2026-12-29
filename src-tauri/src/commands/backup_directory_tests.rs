use super::{configure_directory, BackupPaths};
use std::{
    fs,
    path::{Path, PathBuf},
};

struct Profile(PathBuf);

impl Profile {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("cmp-folder-{}", rand::random::<u64>()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn data(&self) -> PathBuf {
        self.0.join("data")
    }

    fn folder(&self, name: &str) -> PathBuf {
        let path = self.0.join(name);
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn installed(&self, home: &Path) -> BackupPaths {
        BackupPaths::Installed {
            data: self.data(),
            home: home.to_owned(),
        }
    }

    fn select(&self, selected: &Path) -> Result<PathBuf, String> {
        configure_directory(
            &self.installed(&self.0.join("personal")),
            Some(selected),
            |_, _| panic!("confirmación inesperada"),
        )
        .map(PathBuf::from)
    }
}

impl Drop for Profile {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn development_never_migrates_or_reconfigures_installed_backups() {
    let profile = Profile::new();
    let data = profile.folder("desarrollo");
    let paths = BackupPaths::Development { data: data.clone() };
    let home = profile.folder("personal");
    let installed = profile.folder("personal/Comparetica_backups");
    fs::write(installed.join("anterior.bak"), b"original").unwrap();
    fs::write(home.join("comparetica_backup_antigua.db"), b"anterior").unwrap();
    super::super::backup_settings::migrate_existing_backups_if_needed(&paths);
    assert_eq!(fs::read_dir(&data).unwrap().count(), 0);
    for outside in [&home, &installed, &data.join("../personal")] {
        assert!(super::preview_directory(&paths, Some(outside)).is_err());
        assert!(configure_directory(&paths, Some(outside), |_, _| true).is_err());
    }
    let initial = configure_directory(&paths, None, |_, _| panic!("carpeta nueva")).unwrap();
    assert_eq!(Path::new(&initial), data.join("Comparetica_backups"));
    let custom = profile.folder("desarrollo/pruebas");
    let saved = configure_directory(&paths, Some(&custom), |_, _| true).unwrap();
    assert_eq!(Path::new(&saved), custom.join("Comparetica_backups"));
    assert_eq!(
        fs::read(installed.join("anterior.bak")).unwrap(),
        b"original"
    );
    assert_eq!(
        fs::read(home.join("comparetica_backup_antigua.db")).unwrap(),
        b"anterior"
    );
    assert_eq!(fs::read_dir(home).unwrap().count(), 2);
}

#[test]
fn selecting_the_same_parent_preserves_all_files_and_the_saved_path() {
    let profile = Profile::new();
    let parent = profile.folder("Pruebas con espacios y acentos á");
    let active = profile.select(&parent).unwrap();
    let config = profile.data().join("config.json");
    fs::write(
        active.join("comparetica_auto_backup_anterior.bak"),
        b"automatica",
    )
    .unwrap();
    fs::write(active.join("manual.db"), b"manual").unwrap();
    let before = fs::read(&config).unwrap();
    assert_eq!(profile.select(&parent).unwrap(), active);
    assert_eq!(
        fs::read(active.join("comparetica_auto_backup_anterior.bak")).unwrap(),
        b"automatica"
    );
    assert_eq!(fs::read(active.join("manual.db")).unwrap(), b"manual");
    assert_eq!(fs::read_dir(parent).unwrap().count(), 1);
    assert_eq!(fs::read(config).unwrap(), before);
}

#[test]
fn choosing_the_active_directory_does_not_create_a_nested_folder() {
    let profile = Profile::new();
    let parent = profile.folder("padre");
    let active = profile.select(&parent).unwrap();
    fs::write(active.join("manual.bak"), b"manual").unwrap();
    assert_eq!(profile.select(&active).unwrap(), active);
    assert!(!active.join("Comparetica_backups").exists());
    assert_eq!(fs::read(active.join("manual.bak")).unwrap(), b"manual");
}

#[test]
fn an_equivalent_parent_path_is_not_a_new_destination() {
    let profile = Profile::new();
    let parent = profile.folder("datos");
    let active = profile.select(&parent).unwrap();
    fs::write(active.join("manual.bak"), b"manual").unwrap();
    let alias = profile.folder("datos/intermedia").join("..");
    assert_eq!(profile.select(&alias).unwrap(), active);
    assert_eq!(fs::read(active.join("manual.bak")).unwrap(), b"manual");
}

#[test]
fn cancel_then_confirm_only_archives_the_other_destination_once() {
    let profile = Profile::new();
    let active = profile.select(&profile.folder("activa")).unwrap();
    fs::write(active.join("actual.bak"), b"actual").unwrap();
    super::backup_config::set_retention(&profile.data(), 23).unwrap();
    let previous = fs::read(profile.data().join("config.json")).unwrap();
    let parent = profile.folder("otra");
    let other = profile.folder("otra/Comparetica_backups");
    fs::write(other.join("externa.bak"), b"externa").unwrap();
    let result = configure_directory(
        &profile.installed(&profile.0),
        Some(&parent),
        |target, _| {
            assert_eq!(target, other);
            false
        },
    );
    assert_eq!(result.unwrap_err(), "Cancelado por el usuario");
    assert_eq!(
        fs::read(profile.data().join("config.json")).unwrap(),
        previous
    );
    assert_eq!(fs::read_dir(&parent).unwrap().count(), 1);
    assert_eq!(fs::read(other.join("externa.bak")).unwrap(), b"externa");

    let mut archived = PathBuf::new();
    let saved = configure_directory(
        &profile.installed(&profile.0),
        Some(&parent),
        |target, archive| {
            assert_eq!(target, other);
            assert_eq!(archive.parent(), Some(parent.as_path()));
            archived = archive.to_owned();
            true
        },
    )
    .unwrap();
    assert_eq!(Path::new(&saved), other);
    assert_eq!(fs::read_dir(&other).unwrap().count(), 0);
    assert_eq!(fs::read(archived.join("externa.bak")).unwrap(), b"externa");
    assert_eq!(fs::read(active.join("actual.bak")).unwrap(), b"actual");
    fs::write(other.join("nueva.bak"), b"nueva").unwrap();
    assert_eq!(profile.select(&parent).unwrap(), other);
    assert_eq!(fs::read(other.join("nueva.bak")).unwrap(), b"nueva");
    assert_eq!(fs::read_dir(parent).unwrap().count(), 2);
    assert_eq!(
        super::backup_config::get_retention(&profile.data()).unwrap(),
        23
    );
}

#[test]
fn empty_destination_is_reused_and_a_file_in_its_place_is_never_moved() {
    let profile = Profile::new();
    let parent = profile.folder("otra");
    let target = parent.join("Comparetica_backups");
    fs::write(&target, b"fichero").unwrap();
    assert!(profile.select(&parent).is_err());
    assert_eq!(fs::read(&target).unwrap(), b"fichero");
    assert!(!profile.data().join("config.json").exists());
    fs::remove_file(&target).unwrap();
    fs::create_dir(&target).unwrap();
    assert_eq!(profile.select(&parent).unwrap(), target);
    assert_eq!(fs::read_dir(parent).unwrap().count(), 1);
}

#[test]
fn selecting_a_different_backup_folder_directly_does_not_nest_it() {
    let profile = Profile::new();
    let folder = profile.folder("otra/Comparetica_backups");
    assert_eq!(profile.select(&folder).unwrap(), folder);
    assert_eq!(fs::read_dir(folder).unwrap().count(), 0);
}

#[test]
fn an_archive_name_taken_while_confirming_does_not_replace_anything() {
    let profile = Profile::new();
    let parent = profile.folder("otra");
    let other = profile.folder("otra/Comparetica_backups");
    fs::write(other.join("manual.bak"), b"manual").unwrap();
    let result = configure_directory(
        &profile.installed(&profile.0),
        Some(&parent),
        |_, archive| {
            fs::create_dir(archive).unwrap();
            true
        },
    );
    assert!(result.is_err());
    assert_eq!(fs::read(other.join("manual.bak")).unwrap(), b"manual");
    assert!(!profile.data().join("config.json").exists());
}

#[cfg(windows)]
#[test]
fn failed_config_write_restores_the_original_destination() {
    use std::os::windows::fs::OpenOptionsExt;
    let profile = Profile::new();
    let active = profile.select(&profile.folder("activa")).unwrap();
    let parent = profile.folder("otra");
    let other = profile.folder("otra/Comparetica_backups");
    fs::write(other.join("manual.bak"), b"manual").unwrap();

    // FILE_SHARE_READ permite comprobar la configuración mientras impide sustituirla.
    let config = profile.data().join("config.json");
    let lock = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(&config)
        .unwrap();
    let mut confirmed = false;
    let result = configure_directory(&profile.installed(&profile.0), Some(&parent), |_, _| {
        confirmed = true;
        true
    });
    drop(lock);
    assert!(confirmed);
    assert!(result.is_err());
    assert_eq!(profile.select(&active).unwrap(), active);
    assert_eq!(fs::read(other.join("manual.bak")).unwrap(), b"manual");
    assert_eq!(fs::read_dir(parent).unwrap().count(), 1);
    assert_eq!(fs::read_dir(profile.data()).unwrap().count(), 1);
}

#[test]
fn preview_does_not_create_folders_or_change_settings() {
    let profile = Profile::new();
    let home = profile.folder("personal");
    let other = profile.folder("otra");
    let preview =
        |selection| super::preview_directory(&profile.installed(&home), selection).unwrap();
    assert_eq!(Path::new(&preview(None)), home.join("Comparetica_backups"));
    assert_eq!(
        Path::new(&preview(Some(&other))),
        other.join("Comparetica_backups")
    );
    assert_eq!(fs::read_dir(home).unwrap().count(), 0);
    assert_eq!(fs::read_dir(other).unwrap().count(), 0);
    assert!(!profile.data().exists());
}

#[cfg(windows)]
#[test]
fn locked_destination_can_be_retried_without_changing_the_active_folder() {
    use std::os::windows::fs::OpenOptionsExt;
    let profile = Profile::new();
    let active = profile.select(&profile.folder("activa")).unwrap();
    let parent = profile.folder("otra");
    let other = profile.folder("otra/Comparetica_backups");
    let file = other.join("manual.bak");
    fs::write(&file, b"manual").unwrap();
    let lock = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&file)
        .unwrap();
    assert!(
        configure_directory(&profile.installed(&profile.0), Some(&parent), |_, _| true).is_err()
    );
    drop(lock);
    assert_eq!(fs::read(&file).unwrap(), b"manual");
    assert_eq!(profile.select(&active).unwrap(), active);
    assert!(
        configure_directory(&profile.installed(&profile.0), Some(&parent), |_, _| true).is_ok()
    );
}

#[test]
fn the_implicit_default_remains_active_even_without_a_config_file() {
    let profile = Profile::new();
    let home = profile.folder("personal");
    let default = profile.folder("personal/Comparetica_backups");
    fs::write(default.join("auto.bak"), b"anterior").unwrap();
    let selected =
        configure_directory(&profile.installed(&home), None, |_, _| panic!("ya activa")).unwrap();
    assert_eq!(Path::new(&selected), default);
    assert_eq!(profile.select(&home).unwrap(), default);
    assert_eq!(fs::read(default.join("auto.bak")).unwrap(), b"anterior");
}

#[test]
fn selecting_the_parent_of_a_legacy_nested_directory_preserves_it() {
    let profile = Profile::new();
    let parent = profile.folder("otra/Comparetica_backups");
    let nested = profile.folder("otra/Comparetica_backups/Comparetica_backups");
    fs::write(nested.join("manual.bak"), b"manual").unwrap();
    let config = serde_json::json!({"backup_dir": nested, "backups_migrated_v2": true});
    super::backup_config::write(&profile.data(), config.as_object().unwrap()).unwrap();
    let preview = super::preview_directory(&profile.installed(&profile.0), Some(&parent)).unwrap();
    assert_eq!(Path::new(&preview), nested);
    assert_eq!(profile.select(&parent).unwrap(), nested);
    assert_eq!(fs::read(nested.join("manual.bak")).unwrap(), b"manual");
}

#[test]
fn selecting_an_ancestor_cannot_move_application_data() {
    let profile = Profile::new();
    let other = profile.folder("otra/Comparetica_backups");
    let app_data = profile.folder("otra/Comparetica_backups/datos");
    fs::write(app_data.join("base"), b"datos").unwrap();
    let result = configure_directory(
        &BackupPaths::Installed {
            data: app_data.clone(),
            home: profile.0.clone(),
        },
        Some(&other),
        |_, _| true,
    );
    assert!(result.is_err());
    assert_eq!(fs::read(app_data.join("base")).unwrap(), b"datos");
}

#[test]
fn a_concurrent_change_to_retention_is_not_overwritten_after_confirmation() {
    let profile = Profile::new();
    let parent = profile.folder("otra");
    let other = profile.folder("otra/Comparetica_backups");
    fs::write(other.join("manual.bak"), b"manual").unwrap();
    let result = configure_directory(&profile.installed(&profile.0), Some(&parent), |_, _| {
        super::backup_config::set_retention(&profile.data(), 30).unwrap();
        true
    });
    assert!(result.is_err());
    assert_eq!(
        super::backup_config::get_retention(&profile.data()).unwrap(),
        30
    );
    assert_eq!(fs::read(other.join("manual.bak")).unwrap(), b"manual");
}

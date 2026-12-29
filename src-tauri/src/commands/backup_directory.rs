use super::backup_config;
use std::{
    fs,
    path::{Path, PathBuf},
};

pub(super) const FOLDER: &str = "Comparetica_backups";
pub(super) const CANCELLED: &str = "Cancelado por el usuario";

pub(crate) enum BackupPaths {
    Installed { data: PathBuf, home: PathBuf },
    Development { data: PathBuf },
}

impl BackupPaths {
    pub(crate) fn for_profile(
        data: PathBuf,
        home: impl FnOnce() -> tauri::Result<PathBuf>,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        if tauri::is_dev() {
            let paths = Self::Development { data };
            paths
                .validate(paths.data())
                .map_err(std::io::Error::other)?;
            fs::create_dir_all(paths.data())?;
            Ok(paths)
        } else {
            Ok(Self::Installed {
                data,
                home: home()?,
            })
        }
    }

    pub(crate) fn data(&self) -> &Path {
        match self {
            Self::Installed { data, .. } | Self::Development { data } => data,
        }
    }

    pub(super) fn default_parent(&self) -> &Path {
        match self {
            Self::Installed { home, .. } => home,
            Self::Development { data } => data,
        }
    }

    // En desarrollo tampoco se debe seguir una ruta externa guardada en config.json.
    // Comprobar cada directorio existente antes de crear, renombrar o aplicar la retención.
    fn validate(&self, path: &Path) -> Result<(), String> {
        let Self::Development { data } = self else {
            return Ok(());
        };
        let outside = || {
            format!(
                "En desarrollo elige una carpeta dentro de «{}», sin enlaces.",
                data.display()
            )
        };
        let relative = path.strip_prefix(data).map_err(|_| outside())?;
        let check = |dir: &Path| match fs::symlink_metadata(dir) {
            Ok(meta) if meta.is_dir() && !is_link(&meta) => Ok(()),
            Ok(_) => Err(outside()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.to_string()),
        };
        let mut current = data.clone();
        check(&current)?;
        for component in relative.components() {
            let std::path::Component::Normal(name) = component else {
                return Err(outside());
            };
            current.push(name);
            check(&current)?;
        }
        Ok(())
    }

    pub(super) fn default_directory(&self) -> Result<PathBuf, String> {
        let folder = self.default_parent().join(FOLDER);
        self.validate(&folder)?;
        Ok(folder)
    }

    pub(super) fn active(&self, config: Option<&backup_config::Config>) -> Result<PathBuf, String> {
        if let Some(value) = config
            .and_then(|c| c.get("backup_dir"))
            .and_then(|v| v.as_str())
        {
            let path = Path::new(value);
            if matches!(self, Self::Installed { .. })
                || (is_backup_folder(path) && self.validate(path).is_ok())
            {
                return Ok(path.to_owned());
            }
        }
        self.default_directory()
    }
}

// Las uniones de directorios de Windows también pueden redirigir una carpeta.
fn is_link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    meta.is_symlink()
}

fn is_backup_folder(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            if cfg!(windows) {
                name.eq_ignore_ascii_case(FOLDER)
            } else {
                name == FOLDER
            }
        })
}

// Conservamos la ruta guardada, sin exponer los prefijos de canonicalize de Windows.
fn same_directory(left: &Path, right: &Path) -> bool {
    if left == right {
        return true;
    }
    match (left.canonicalize(), right.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

fn prepare_directory(
    target: &Path,
    authorize: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<Option<PathBuf>, String> {
    if !target.try_exists().map_err(|e| e.to_string())? {
        fs::create_dir(target)
            .map_err(|e| format!("No se pudo crear la carpeta de copias. {e}"))?;
        return Ok(None);
    }
    let mut contents =
        fs::read_dir(target).map_err(|e| format!("No se pudo abrir la carpeta de copias. {e}"))?;
    if contents
        .next()
        .transpose()
        .map_err(|e| e.to_string())?
        .is_none()
    {
        return Ok(None);
    }
    let timestamp = jiff::ZonedDateTime::now()
        .strftime("%Y_%m_%d_%H_%M_%S")
        .to_string();
    let archive = target.with_file_name(format!("old_{timestamp}_{FOLDER}"));
    authorize(&archive)?;
    if archive.try_exists().map_err(|e| e.to_string())? {
        return Err(
            "El nombre reservado para las copias anteriores ya está en uso. Vuelve a intentarlo."
                .into(),
        );
    }
    fs::rename(target, &archive)
        .map_err(|e| format!("No se pudo apartar la carpeta anterior. {e}"))?;
    if let Err(e) = fs::create_dir(target) {
        let message = format!("No se pudo crear la carpeta de copias. {e}");
        return Err(restore_archive(target, &archive, message));
    }
    Ok(Some(archive))
}

fn restore_archive(target: &Path, archive: &Path, error: String) -> String {
    if !target.exists() && fs::rename(archive, target).is_ok() {
        return error;
    }
    format!(
        "{error} Los archivos anteriores siguen en «{}».",
        archive.display()
    )
}

struct Destination {
    active: PathBuf,
    target: PathBuf,
    config: backup_config::Config,
}

fn resolve_directory(paths: &BackupPaths, selection: Option<&Path>) -> Result<Destination, String> {
    let home_dir = paths.default_parent();
    let selected = selection.unwrap_or(home_dir);
    paths.validate(selected)?;
    if !selected.is_dir() {
        return Err("La carpeta seleccionada no existe o no es un directorio válido.".into());
    }
    let config = backup_config::read(paths.data())?;
    let active = paths.active(Some(&config))?;
    let child = selected.join(FOLDER);
    // Versiones anteriores permitían anidar dos carpetas de copias. Comprobar
    // ambas rutas antes de interpretar el nombre de la carpeta seleccionada.
    let target = if active.is_dir()
        && (same_directory(selected, &active) || same_directory(&child, &active))
    {
        active.clone()
    } else if is_backup_folder(selected) && !same_directory(selected, home_dir) {
        selected.to_owned()
    } else {
        child
    };
    paths.validate(&target)?;
    Ok(Destination {
        active,
        target,
        config,
    })
}

pub(super) fn preview_directory(
    paths: &BackupPaths,
    selection: Option<&Path>,
) -> Result<String, String> {
    let dest = resolve_directory(paths, selection)?;
    dest.target
        .into_os_string()
        .into_string()
        .map_err(|_| "La ruta no es válida.".into())
}

pub(super) fn configure_directory(
    paths: &BackupPaths,
    selection: Option<&Path>,
    confirm: impl FnOnce(&Path, &Path) -> bool,
) -> Result<String, String> {
    let app_data_dir = paths.data();
    let Destination {
        active,
        target,
        mut config,
    } = resolve_directory(paths, selection)?;
    let target = target.as_path();
    let path_str = target.to_str().ok_or("La ruta no es válida.")?.to_owned();
    if target == active && active.is_dir() {
        return Ok(path_str);
    }
    let archive = prepare_directory(target, |archive| {
        let resolved = target.canonicalize().map_err(|e| e.to_string())?;
        for protected in [active.as_path(), app_data_dir, paths.default_parent()] {
            if protected.is_dir()
                && protected
                    .canonicalize()
                    .map_err(|e| e.to_string())?
                    .starts_with(&resolved)
            {
                return Err("La carpeta elegida contiene datos de la aplicación o las copias activas. Elige otra ubicación.".into());
            }
        }
        if !confirm(target, archive) {
            return Err(CANCELLED.into());
        }
        paths.validate(target)?;
        if backup_config::read(app_data_dir)? != config {
            return Err("La configuración de copias ha cambiado. Vuelve a intentarlo.".into());
        }
        Ok(())
    })?;
    config.insert("backup_dir".into(), path_str.clone().into());
    config.insert("backups_migrated_v2".into(), true.into());
    if let Err(error) = backup_config::write(app_data_dir, &config) {
        if let Some(archive) = archive {
            // Si otro proceso ha escrito algo, conservar ambas carpetas.
            let _ = fs::remove_dir(target);
            return Err(restore_archive(target, &archive, error));
        }
        return Err(error);
    }
    Ok(path_str)
}

#[cfg(test)]
#[path = "backup_directory_tests.rs"]
mod tests;

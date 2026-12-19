use super::backup_config;
use std::{
    fs,
    path::{Path, PathBuf},
};

pub(super) const FOLDER: &str = "Comparetica_backups";
pub(super) const CANCELLED: &str = "Cancelado por el usuario";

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

fn resolve_directory(
    app_data_dir: &Path,
    home_dir: &Path,
    selection: Option<&Path>,
) -> Result<Destination, String> {
    let selected = selection.unwrap_or(home_dir);
    if !selected.is_dir() {
        return Err("La carpeta seleccionada no existe o no es un directorio válido.".into());
    }
    let config = backup_config::read(app_data_dir)?;
    let active = config
        .get("backup_dir")
        .and_then(|v| v.as_str())
        .map(PathBuf::from)
        .unwrap_or_else(|| home_dir.join(FOLDER));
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
    Ok(Destination {
        active,
        target,
        config,
    })
}

pub(super) fn preview_directory(
    app_data_dir: &Path,
    home_dir: &Path,
    selection: Option<&Path>,
) -> Result<String, String> {
    let dest = resolve_directory(app_data_dir, home_dir, selection)?;
    dest.target
        .into_os_string()
        .into_string()
        .map_err(|_| "La ruta no es válida.".into())
}

pub(super) fn configure_directory(
    app_data_dir: &Path,
    home_dir: &Path,
    selection: Option<&Path>,
    confirm: impl FnOnce(&Path, &Path) -> bool,
) -> Result<String, String> {
    let Destination {
        active,
        target,
        mut config,
    } = resolve_directory(app_data_dir, home_dir, selection)?;
    let target = target.as_path();
    let path_str = target.to_str().ok_or("La ruta no es válida.")?.to_owned();
    if target == active && active.is_dir() {
        return Ok(path_str);
    }
    let archive = prepare_directory(target, |archive| {
        let resolved = target.canonicalize().map_err(|e| e.to_string())?;
        for protected in [active.as_path(), app_data_dir, home_dir] {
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

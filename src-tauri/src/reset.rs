//! Restablecimiento local. Las copias del usuario nunca forman parte de esta operación.
use crate::db::DbState;
use crate::logos::LOGO_FORMATS;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

const STAGED: &str = ".comparetica-reset-staged";
const COMMITTED: &str = ".comparetica-reset-committed";
const RESET_FLAG: &str = "reset_db.flag";

const DATABASE: &[&str] = &[
    "comparetica.db",
    "comparetica.db.tmp",
    "comparetica.db.enc",
    "comparetica.db.enc.tmp",
    "vault.json",
    "vault.json.tmp",
    "restore-in-progress.json",
    "restore-in-progress.json.restore-new",
    "comparetica.db.enc.restore-old",
    "vault.json.restore-old",
    "comparetica.db.enc.restore-new",
    "vault.json.restore-new",
    RESET_FLAG,
];

#[derive(Clone, Copy)]
enum Scope {
    Database,
    Application,
}

fn targets(scope: Scope) -> impl Iterator<Item = &'static str> {
    let extra = std::iter::once("config.json").chain(LOGO_FORMATS.iter().map(|(name, _)| *name));
    DATABASE
        .iter()
        .copied()
        .chain(extra.filter(move |_| matches!(scope, Scope::Application)))
}

// No seguir enlaces, borrar carpetas ni interpretar un fallo de permisos como ausencia.
fn exists(path: &Path, directory: bool) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(meta) if (directory && meta.is_dir()) || (!directory && meta.is_file()) => Ok(true),
        Ok(_) => Err(io::Error::other(format!(
            "Tipo de archivo inesperado en {}",
            path.display()
        ))),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

// Repetible incluso si se interrumpió la recuperación. Nunca sustituir un archivo nuevo.
fn rollback(root: &Path) -> io::Result<()> {
    let staged = root.join(STAGED);
    if !exists(&staged, true)? {
        return Ok(());
    }
    for name in targets(Scope::Application) {
        let saved = staged.join(name);
        if exists(&saved, false)? {
            let original = root.join(name);
            if exists(&original, false)? {
                return Err(io::Error::other(format!(
                    "Ya existe {name} al deshacer el restablecimiento"
                )));
            }
            fs::rename(saved, original)?;
        }
    }
    fs::remove_dir(staged)
}

fn finish(root: &Path) -> io::Result<()> {
    let committed = root.join(COMMITTED);
    if !exists(&committed, true)? {
        return Ok(());
    }
    for name in targets(Scope::Application) {
        let path = committed.join(name);
        if exists(&path, false)? {
            fs::remove_file(path)?;
        }
    }
    // Si hay archivos ajenos se conserva la carpeta y se informa del problema.
    fs::remove_dir(committed)
}

fn stage(root: &Path, scope: Scope) -> io::Result<()> {
    let staged = root.join(STAGED);
    for name in targets(scope) {
        let source = root.join(name);
        if exists(&source, false)? {
            if fs::metadata(&source)?.permissions().readonly() {
                return Err(io::Error::new(
                    ErrorKind::PermissionDenied,
                    format!("{name} es de solo lectura"),
                ));
            }
            fs::rename(source, staged.join(name))?;
        }
    }
    // Un único cambio de nombre distingue una preparación recuperable del borrado confirmado.
    fs::rename(staged, root.join(COMMITTED))
}

fn begin(root: &Path, scope: Scope) -> Result<(), String> {
    fs::create_dir(root.join(STAGED))
        .map_err(|e| format!("No se pudo iniciar el restablecimiento: {e}"))?;
    if let Err(error) = stage(root, scope) {
        rollback(root).map_err(|other| {
            format!("Falló el restablecimiento ({error}) y su recuperación ({other})")
        })?;
        return Err(format!("No se pudo preparar el restablecimiento: {error}"));
    }
    Ok(())
}

fn recover(root: &Path) -> Result<(), String> {
    rollback(root)
        .and_then(|_| finish(root))
        .map_err(|e| format!("Restablecimiento pendiente de recuperación: {e}"))
}

pub(crate) fn prepare_startup(state: &DbState) -> Result<(), String> {
    let root = &state.app_data_dir;
    recover(root)?;
    if exists(&root.join(RESET_FLAG), false).map_err(|e| e.to_string())? {
        // La marca de instalaciones anteriores solo reinicia la base, no las preferencias.
        begin(root, Scope::Database)?;
        finish(root).map_err(|e| e.to_string())
    } else {
        state.recover_interrupted_restore()
    }
}

pub(crate) fn factory_reset(state: &mut DbState) -> Result<(), String> {
    recover(&state.app_data_dir)?;
    begin(&state.app_data_dir, Scope::Application)?;
    // Se mantiene el mutex hasta terminar. Nunca volver a persistir una base ya retirada.
    state.lock_session();
    finish(&state.app_data_dir).map_err(|e| format!("No se pudo completar el borrado local: {e}"))
}

#[cfg(test)]
mod tests;

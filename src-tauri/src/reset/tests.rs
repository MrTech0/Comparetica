use super::*;
use std::fs;
use std::path::PathBuf;

struct Profile(PathBuf);

impl Profile {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("comparetica-reset-{}", rand::random::<u64>()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn session(&self) -> DbState {
        let mut state = DbState::new(self.0.clone());
        state.open_db(rand::random()).unwrap();
        fs::write(state.vault_path(), b"vault").unwrap();
        fs::write(self.0.join("config.json"), b"{}").unwrap();
        state
    }
}

impl Drop for Profile {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

#[test]
fn reset_error_preserves_the_active_session_and_files() {
    let dir = Profile::new();
    let mut state = dir.session();
    let encrypted = fs::read(state.enc_db_path()).unwrap();
    fs::create_dir(dir.0.join("logo.png")).unwrap();
    assert!(factory_reset(&mut state).is_err());
    assert_eq!(fs::read(state.enc_db_path()).unwrap(), encrypted);
    assert_eq!(fs::read(state.vault_path()).unwrap(), b"vault");
    assert_eq!(fs::read(dir.0.join("config.json")).unwrap(), b"{}");
    assert!(state.select("SELECT 1", vec![]).is_ok());
    fs::remove_dir(dir.0.join("logo.png")).unwrap();
    factory_reset(&mut state).unwrap();
    assert!(state.select("SELECT 1", vec![]).is_err());
}

#[test]
fn reset_removes_owned_files_but_keeps_backups_and_unrelated_files() {
    let dir = Profile::new();
    let mut state = dir.session();
    let owned = [
        "comparetica.db",
        "comparetica.db.tmp",
        "comparetica.db.enc.tmp",
        "vault.json.tmp",
        "logo.jpg",
        "logo.png",
        "restore-in-progress.json",
        "vault.json.restore-old",
        "comparetica.db.enc.restore-old",
    ];
    for name in owned {
        fs::write(dir.0.join(name), b"demo").unwrap();
    }
    for name in ["personal.txt", "comparetica_backup_1.bak"] {
        fs::write(dir.0.join(name), b"keep").unwrap();
    }
    factory_reset(&mut state).unwrap();
    prepare_startup(&state).unwrap();
    assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 2);
    for name in ["personal.txt", "comparetica_backup_1.bak"] {
        assert_eq!(fs::read(dir.0.join(name)).unwrap(), b"keep");
    }
    factory_reset(&mut state).unwrap();
}

#[test]
fn startup_reset_preserves_settings_and_can_retry_if_vault_is_blocked() {
    let dir = Profile::new();
    let state = DbState::new(dir.0.clone());
    fs::write(dir.0.join("reset_db.flag"), b"").unwrap();
    fs::write(state.enc_db_path(), b"database").unwrap();
    fs::write(dir.0.join("config.json"), b"{}").unwrap();
    fs::create_dir(state.vault_path()).unwrap();
    assert!(prepare_startup(&state).is_err());
    assert!(dir.0.join("reset_db.flag").exists());
    assert!(state.enc_db_path().exists());
    fs::remove_dir(state.vault_path()).unwrap();
    prepare_startup(&state).unwrap();
    assert!(!state.enc_db_path().exists());
    assert!(!dir.0.join("reset_db.flag").exists());
    assert!(dir.0.join("config.json").exists());
}

#[test]
fn startup_rolls_back_before_commit_and_finishes_after_commit() {
    let dir = Profile::new();
    let state = dir.session();
    let root = &dir.0;
    let staged = root.join(STAGED);
    fs::create_dir(&staged).unwrap();
    fs::rename(state.vault_path(), staged.join("vault.json")).unwrap();
    prepare_startup(&state).unwrap();
    assert_eq!(fs::read(state.vault_path()).unwrap(), b"vault");
    assert!(!staged.exists());

    begin(root, Scope::Application).unwrap();
    prepare_startup(&state).unwrap();
    assert!(!state.vault_path().exists());
    assert!(!state.enc_db_path().exists());
    assert!(!root.join(COMMITTED).exists());
}

#[test]
fn startup_refuses_to_overwrite_a_conflicting_file_or_remove_unrelated_content() {
    let dir = Profile::new();
    let state = dir.session();
    let staged = dir.0.join(STAGED);
    fs::create_dir(&staged).unwrap();
    fs::write(staged.join("vault.json"), b"previous").unwrap();
    assert!(prepare_startup(&state).is_err());
    assert_eq!(fs::read(state.vault_path()).unwrap(), b"vault");
    assert_eq!(fs::read(staged.join("vault.json")).unwrap(), b"previous");
    fs::remove_file(staged.join("vault.json")).unwrap();
    fs::write(staged.join("unknown"), b"keep").unwrap();
    fs::rename(staged, dir.0.join(COMMITTED)).unwrap();
    assert!(prepare_startup(&state).is_err());
    assert_eq!(
        fs::read(dir.0.join(COMMITTED).join("unknown")).unwrap(),
        b"keep"
    );
}

#[cfg(windows)]
#[test]
fn reset_rolls_back_if_windows_blocks_an_open_file() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = Profile::new();
    let mut state = dir.session();
    let lock = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(state.vault_path())
        .unwrap();
    assert!(factory_reset(&mut state).is_err());
    assert!(state.enc_db_path().exists());
    assert!(state.select("SELECT 1", vec![]).is_ok());
    drop(lock);
    factory_reset(&mut state).unwrap();
    assert!(!state.vault_path().exists());
}

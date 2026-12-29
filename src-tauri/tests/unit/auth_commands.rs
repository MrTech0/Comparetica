use crate::db::{DbState, SharedDbState};
use crate::test_support::{test_password, SQLITE_032, SQLITE_032_DATABASE, SQLITE_032_VAULT};
use serde_json::{json, Value};
use std::fs;
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::ipc::{CallbackFn, InvokeBody, InvokeResponse};
use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tempfile::TempDir;

struct LoginFixture {
    state: SharedDbState,
    dir: TempDir,
}

impl LoginFixture {
    fn empty() -> Self {
        let dir = TempDir::with_prefix("comparetica-login-ipc-").unwrap();
        let state = Arc::new(Mutex::new(DbState::new(dir.path().to_owned())));
        Self { dir, state }
    }

    fn with_vault() -> Self {
        let fixture = Self::empty();
        let dir = fixture.dir.path();
        fs::write(dir.join("comparetica.db.enc"), SQLITE_032_DATABASE).unwrap();
        fs::write(dir.join("vault.json"), SQLITE_032_VAULT).unwrap();
        fixture
    }

    fn app(&self) -> tauri::App<MockRuntime> {
        mock_builder()
            .manage(Arc::clone(&self.state))
            .invoke_handler(tauri::generate_handler![
                crate::commands::session::db_setup_master_password,
                crate::commands::session::db_recover_access,
                crate::commands::session::db_login,
                crate::commands::session::db_change_password
            ])
            .build(mock_context(noop_assets()))
            .unwrap()
    }
}

impl Drop for LoginFixture {
    fn drop(&mut self) {
        // En Windows hay que cerrar la conexión antes de que TempDir borre los archivos.
        self.state.lock().unwrap().lock_session();
    }
}

#[test]
fn parallel_login_fixtures_isolate_data_and_cleanup() {
    let start = std::sync::Barrier::new(2);
    let (empty, populated) = std::thread::scope(|scope| {
        let worker = scope.spawn(|| {
            start.wait();
            LoginFixture::with_vault()
        });
        start.wait();
        (LoginFixture::empty(), worker.join().unwrap())
    });

    let empty_dir = empty.state.lock().unwrap().app_data_dir.clone();
    let vault = populated.state.lock().unwrap().vault_path();
    assert!(fs::read_dir(&empty_dir).unwrap().next().is_none());
    drop(empty);
    assert!(!empty_dir.try_exists().unwrap());
    assert_eq!(fs::read(&vault).unwrap(), SQLITE_032_VAULT);
    drop(populated);
    assert!(!vault.try_exists().unwrap());
}

fn session_request(command: &str, body: Value) -> InvokeRequest {
    InvokeRequest {
        cmd: command.into(),
        callback: CallbackFn(0),
        error: CallbackFn(1),
        url: if cfg!(any(windows, target_os = "android")) {
            "http://tauri.localhost"
        } else {
            "tauri://localhost"
        }
        .parse()
        .unwrap(),
        body: InvokeBody::Json(body),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.into(),
    }
}

fn login_request(password: &str) -> InvokeRequest {
    session_request("db_login", json!({ "password": password }))
}

// El hilo de la ventana debe poder volver al bucle de eventos mientras la base está ocupada.
fn invoke_while_database_busy(
    fixture: &LoginFixture,
    webview: &tauri::WebviewWindow<MockRuntime>,
    request: InvokeRequest,
) -> InvokeResponse {
    let command = request.cmd.clone();
    let state = Arc::clone(&fixture.state);
    let (ready_tx, ready_rx) = mpsc::channel();
    let (ui_free_tx, ui_free_rx) = mpsc::channel();
    let database_thread = std::thread::spawn(move || {
        let guard = state.lock().unwrap();
        ready_tx.send(()).unwrap();
        let ui_was_free = ui_free_rx.recv_timeout(Duration::from_secs(5)).is_ok();
        drop(guard);
        ui_was_free
    });
    ready_rx.recv_timeout(Duration::from_secs(5)).unwrap();

    let (response_tx, response_rx) = mpsc::channel();
    webview.as_ref().clone().on_message(
        request,
        Box::new(move |_, _, response, _, _| {
            response_tx.send(response).unwrap();
        }),
    );
    let _ = ui_free_tx.send(());
    let ui_was_free = database_thread.join().unwrap();
    let response = response_rx.recv_timeout(Duration::from_secs(30)).unwrap();
    assert!(ui_was_free, "{command} bloqueó el hilo de la ventana");
    response
}

fn recovery_key(response: InvokeResponse) -> String {
    match response {
        InvokeResponse::Ok(body) => {
            let key = body.deserialize::<String>().unwrap();
            assert!(key.starts_with("RC-"));
            key
        }
        InvokeResponse::Err(error) => panic!("Se esperaba una clave de recuperación: {error:?}"),
    }
}

#[test]
fn setup_uses_the_supplied_password_without_blocking_the_ui() {
    let fixture = LoginFixture::empty();
    let app = fixture.app();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let password = test_password();
    let request = session_request("db_setup_master_password", json!({ "password": password }));
    let response = invoke_while_database_busy(&fixture, &webview, request);
    recovery_key(response);
    fixture.state.lock().unwrap().logout().unwrap();
    assert!(tauri::test::get_ipc_response(&webview, login_request(&test_password())).is_err());
    assert!(tauri::test::get_ipc_response(&webview, login_request(&password)).is_ok());
}

#[test]
fn recovery_uses_the_supplied_credentials_without_blocking_the_ui() {
    let fixture = LoginFixture::with_vault();
    let app = fixture.app();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let new_password = test_password();
    let request = |key: &str| {
        session_request(
            "db_recover_access",
            json!({
                "recoveryKey": key,
                "newPassword": new_password,
            }),
        )
    };
    let vault_before = fs::read(fixture.dir.path().join("vault.json")).unwrap();
    assert!(tauri::test::get_ipc_response(&webview, request(&test_password())).is_err());
    assert_eq!(
        fs::read(fixture.dir.path().join("vault.json")).unwrap(),
        vault_before
    );
    let response = invoke_while_database_busy(&fixture, &webview, request(SQLITE_032.recovery_key));
    let rotated = recovery_key(response);
    assert_ne!(rotated, SQLITE_032.recovery_key);
    fixture.state.lock().unwrap().logout().unwrap();
    assert!(tauri::test::get_ipc_response(&webview, login_request(SQLITE_032.password)).is_err());
    assert!(tauri::test::get_ipc_response(&webview, login_request(&new_password)).is_ok());
}

#[test]
fn login_command_releases_the_ui_thread_before_waiting_for_the_database() {
    let fixture = LoginFixture::with_vault();
    let app = fixture.app();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let response =
        invoke_while_database_busy(&fixture, &webview, login_request(SQLITE_032.password));
    match response {
        InvokeResponse::Ok(body) => assert_eq!(body.deserialize::<Value>().unwrap(), Value::Null),
        InvokeResponse::Err(error) => panic!("El acceso válido debe funcionar: {error:?}"),
    }
    assert!(
        fixture
            .state
            .lock()
            .unwrap()
            .get_status()
            .unwrap()
            .is_unlocked
    );
}

#[test]
fn login_command_rejects_wrong_password_and_allows_retry_and_relogin() {
    let fixture = LoginFixture::with_vault();
    let app = fixture.app();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();

    let wrong = tauri::test::get_ipc_response(&webview, login_request(&test_password()));
    assert!(wrong.is_err());
    assert!(
        !fixture
            .state
            .lock()
            .unwrap()
            .get_status()
            .unwrap()
            .is_unlocked
    );

    for _ in 0..2 {
        let valid = tauri::test::get_ipc_response(&webview, login_request(SQLITE_032.password));
        assert_eq!(valid.unwrap().deserialize::<Value>().unwrap(), Value::Null);
        let mut state = fixture.state.lock().unwrap();
        assert!(state.get_status().unwrap().is_unlocked);
        state.logout().unwrap();
        assert!(!state.get_status().unwrap().is_unlocked);
    }
}

#[test]
fn password_change_releases_the_ui_thread_and_preserves_access_with_the_new_password() {
    let fixture = LoginFixture::with_vault();
    fixture
        .state
        .lock()
        .unwrap()
        .login(SQLITE_032.password)
        .unwrap();
    let app = fixture.app();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let new_password = test_password();
    let request = |current_password: &str| {
        session_request(
            "db_change_password",
            json!({
                "currentPassword": current_password,
                "newPassword": new_password,
            }),
        )
    };
    let vault_before = fs::read(fixture.dir.path().join("vault.json")).unwrap();
    let wrong = tauri::test::get_ipc_response(&webview, request(&test_password()));
    assert!(wrong.is_err());
    assert_eq!(
        fs::read(fixture.dir.path().join("vault.json")).unwrap(),
        vault_before
    );

    let response = invoke_while_database_busy(&fixture, &webview, request(SQLITE_032.password));
    let new_recovery_key = recovery_key(response);
    assert_ne!(new_recovery_key, SQLITE_032.recovery_key);
    {
        let mut state = fixture.state.lock().unwrap();
        assert!(state.get_status().unwrap().is_unlocked);
        state.logout().unwrap();
    }
    assert!(tauri::test::get_ipc_response(&webview, login_request(SQLITE_032.password)).is_err());
    assert!(tauri::test::get_ipc_response(&webview, login_request(&new_password)).is_ok());
    assert_eq!(
        fixture
            .state
            .lock()
            .unwrap()
            .select("SELECT nombre_empresa FROM clientes", vec![])
            .unwrap(),
        vec![json!({ "nombre_empresa": "Cliente Compatibilidad SL" })]
    );
}

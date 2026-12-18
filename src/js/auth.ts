import { checkDbStatus, setupMasterPassword, loginDb, logoutDb, recoverDbAccess } from './db.js';
import { showToast, showConfirm } from './ui.js';
import { element, input } from './utils/forms.ts';
import { bindRestore } from './views/backup/restore.ts';
import { bindRecoveryActions } from './pdf/recovery.ts';

type Unlock = () => void | Promise<void>;
export async function initAuthGuard(onUnlocked?: Unlock) {
  const overlay = element('auth-overlay');
  const app = element('app-container');
  const title = element('auth-title');
  const subtitle = element('auth-subtitle');
  const alert = element('auth-alert');
  const welcome = element('auth-onboarding-welcome');
  const setup = element<HTMLFormElement>('auth-form-setup');
  const login = element<HTMLFormElement>('auth-form-login');
  const recover = element<HTMLFormElement>('auth-form-recover');
  const display = element('auth-recovery-display');
  const recoveryKey = input('display-recovery-key');
  const password = input('login-password');
  const eula = input('auth-accept-eula');
  const create = element<HTMLButtonElement>('btn-onboarding-new-setup');
  const back = element('btn-onboarding-back');
  let busy = false;
  let unlocked = false;

  function hideAlert() {
    alert.classList.add('hidden');
    alert.textContent = '';
  }
  function notify(text: string, type: 'error' | 'success' = 'error', path?: string) {
    alert.textContent = text;
    alert.className = 'auth-alert ' + type;
    alert.classList.remove('hidden');
    if (path) {
      const label = document.createElement('span');
      label.className = 'auth-saved-path';
      label.textContent = path;
      alert.appendChild(label);
    }
  }
  function clearFields() {
    for (const id of [
      'login-password',
      'setup-password',
      'setup-password-confirm',
      'recover-key',
      'recover-password',
      'display-recovery-key',
    ])
      input(id).value = '';
    password.type = 'password';
  }
  function show(target: HTMLElement, heading: string, detail: string) {
    hideAlert();
    for (const panel of [welcome, setup, login, recover, display]) panel.classList.add('hidden');
    target.classList.remove('hidden');
    title.textContent = heading;
    subtitle.textContent = detail;
  }
  function showLogin() {
    show(
      login,
      'Desbloquear Comparetica',
      'Introduce tu Contraseña Maestra para acceder a tus clientes, tarifas y comparativas cifradas.',
    );
    password.focus();
  }
  function showWelcome() {
    show(welcome, '¡Bienvenido a Comparetica!', 'Selecciona cómo deseas comenzar a configurar tu aplicación.');
  }
  function showKey(key: string) {
    clearFields();
    recoveryKey.value = key;
    show(
      display,
      '¡Bóveda Configurada con Éxito!',
      'Guarda tu Clave de Recuperación de Emergencia en un lugar seguro.',
    );
  }
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    clearFields();
    hideAlert();
    overlay.classList.add('hidden');
    app.inert = false;
    if (onUnlocked)
      void Promise.resolve(onUnlocked()).catch(error => {
        console.error('Error al iniciar las vistas:', error);
        showToast('No se pudo completar el inicio. Vuelve a abrir la aplicación.', 'error');
      });
  }
  function submit(form: HTMLFormElement, id: string, label: string, work: () => Promise<void>) {
    const button = element<HTMLButtonElement>(id);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || unlocked) return;
      busy = true;
      hideAlert();
      const original = button.innerHTML;
      form.inert = true;
      button.disabled = true;
      button.innerText = label;
      try {
        await work();
      } finally {
        button.innerHTML = original;
        button.disabled = false;
        form.inert = false;
        busy = false;
        if (form === login && !unlocked) password.focus();
      }
    });
  }

  const logout = element<HTMLButtonElement>('nav-logout');
  logout.addEventListener('click', async () => {
    if (logout.disabled) return;
    logout.disabled = true;
    try {
      if (
        !(await showConfirm(
          '¿Quieres cerrar la sesión? Los cambios que no hayas guardado en los formularios se perderán.',
          'Cerrar sesión',
        ))
      )
        return;
      await logoutDb();
      app.inert = true;
      window.location.reload();
    } catch (error) {
      console.error('Error al cerrar la sesión:', error);
      showToast('No se ha podido cerrar la sesión. Vuelve a intentarlo.', 'error');
    } finally {
      logout.disabled = false;
      if (!app.inert) logout.focus({ preventScroll: true });
    }
  });

  create.disabled = !eula.checked;
  eula.addEventListener('change', () => {
    create.disabled = !eula.checked;
  });
  create.addEventListener('click', () => {
    if (!eula.checked) {
      notify('Debes aceptar los términos de uso y el descargo de responsabilidad para continuar.');
      return;
    }
    show(
      setup,
      'Configurar Contraseña Maestra',
      'Establece la Contraseña Maestra para proteger la aplicación y tus datos de forma cifrada.',
    );
    back.classList.remove('hidden');
  });
  back.addEventListener('click', () => {
    if (!busy) {
      clearFields();
      showWelcome();
    }
  });
  bindRestore(element('btn-onboarding-restore-backup'), 'welcome', notify);
  element('toggle-login-password-visibility').addEventListener('click', () => {
    password.type = password.type === 'password' ? 'text' : 'password';
  });
  element('btn-goto-recover').addEventListener('click', () => {
    if (busy) return;
    clearFields();
    show(
      recover,
      'Recuperar Acceso de Emergencia',
      'Introduce tu Clave de Recuperación y la nueva Contraseña Maestra que deseas utilizar.',
    );
    input('recover-key').focus();
  });
  element('btn-goto-login').addEventListener('click', () => {
    if (!busy) {
      clearFields();
      showLogin();
    }
  });
  bindRecoveryActions(recoveryKey, element('btn-copy-recovery-key'), element('btn-download-recovery-pdf'), notify);
  element('btn-confirm-recovery-done').addEventListener('click', () => {
    if (recoveryKey.value) unlock();
  });

  submit(setup, 'btn-setup-submit', 'Cifrando información…', async () => {
    const first = input('setup-password').value;
    if (first.trim().length < 6) {
      notify('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (first !== input('setup-password-confirm').value) {
      notify('Las contraseñas no coinciden. Por favor, verifícalas.');
      return;
    }
    try {
      showKey(await setupMasterPassword(first));
    } catch (error) {
      notify(String(error));
    }
  });
  submit(login, 'btn-login-submit', 'Verificando contraseña…', async () => {
    try {
      await loginDb(password.value);
      unlock();
    } catch {
      password.value = '';
      password.type = 'password';
      notify('Contraseña incorrecta. Por favor, vuelve a intentarlo.');
    }
  });
  submit(recover, 'btn-recover-submit', 'Desbloqueando…', async () => {
    const next = input('recover-password').value;
    if (next.trim().length < 6) {
      notify('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    try {
      showKey(await recoverDbAccess(input('recover-key').value, next));
    } catch {
      notify('Clave de recuperación incorrecta o inválida.');
    }
  });

  app.inert = true;
  overlay.classList.remove('hidden');
  try {
    const status = await checkDbStatus();
    if (status.is_unlocked) unlock();
    else if (status.is_initialized) showLogin();
    else if (status.needs_migration) {
      show(
        setup,
        'Actualizar a Bóveda Cifrada',
        'Hemos detectado datos anteriores. Crea una Contraseña Maestra para cifrar tu base de datos.',
      );
      back.classList.add('hidden');
    } else showWelcome();
  } catch (error) {
    console.error('Error al comprobar el estado de autenticación:', error);
    showLogin();
  }
}

import { changeMasterPassword } from '../../db.js';
import { showToast } from '../../ui.js';
import { input, element, onSave } from '../../utils/forms.ts';
import { bindRecoveryActions } from '../../pdf/recovery.ts';

export function setupSecuritySettings() {
  const form = document.getElementById('settings-security-form') as HTMLFormElement | null;
  if (!form) return;
  const dialog = element('dialog-settings-new-key');
  const display = input('settings-display-new-key');
  onSave(form, async () => {
    const current = input('settings-current-password').value;
    const next = input('settings-new-password').value;
    if (next.trim().length < 6) {
      showToast('La nueva contraseña debe tener al menos 6 caracteres.', 'error');
      return;
    }
    if (next !== input('settings-new-password-confirm').value) {
      showToast('La nueva contraseña y la confirmación no coinciden.', 'error');
      return;
    }
    try {
      const key = await changeMasterPassword(current, next);
      form.reset();
      display.value = key;
      dialog.classList.add('active');
      showToast('¡Contraseña Maestra actualizada y nueva clave generada!', 'success');
    } catch {
      showToast('Error al cambiar la contraseña. Verifica tu contraseña actual.', 'error');
    }
  });
  bindRecoveryActions(
    display,
    element('btn-settings-copy-new-key'),
    element('btn-settings-download-new-pdf'),
    (message, type, path) => showToast(path ? message + ' ' + path : message, type),
    true,
  );
  element('btn-settings-close-new-key').addEventListener('click', () => {
    display.value = '';
    dialog.classList.remove('active');
  });
}

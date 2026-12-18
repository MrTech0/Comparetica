import { getTauri, invoke } from '../../ipc.ts';
import { showToast } from '../../ui.ts';
import { input, element } from '../../utils/forms.ts';
import { scheduleRestart } from '../backup/restore.ts';

export function setupCleanup() {
  const reset = document.getElementById('factory-reset-btn');
  if (!reset) return;
  const first = element('dialog-reset-confirm'),
    second = element('dialog-reset-confirm-2');
  const next = element<HTMLButtonElement>('dialog-reset-next');
  const submit = element<HTMLButtonElement>('dialog-reset-submit');
  const cancel = element<HTMLButtonElement>('dialog-reset-close-2');
  const confirmation = input('reset-confirm-input');
  const confirmed = () => confirmation.value.trim().toUpperCase() === 'BORRAR';
  reset.addEventListener('click', () => {
    confirmation.value = '';
    next.disabled = true;
    first.classList.add('active');
  });
  element('dialog-reset-close').addEventListener('click', () => first.classList.remove('active'));
  confirmation.addEventListener('input', () => {
    next.disabled = !confirmed();
  });
  next.addEventListener('click', () => {
    if (!confirmed()) return;
    first.classList.remove('active');
    second.classList.add('active');
  });
  cancel.addEventListener('click', () => second.classList.remove('active'));
  submit.addEventListener('click', async () => {
    if (submit.disabled || !confirmed() || !second.classList.contains('active')) return;
    if (!getTauri()?.core) {
      showToast('El restablecimiento solo está disponible en la aplicación de escritorio.', 'info');
      return;
    }
    const label = submit.innerText;
    submit.disabled = cancel.disabled = true;
    submit.innerText = 'Restableciendo...';
    try {
      // Rust controla la bóveda y la base. No vaciar las tablas antes del restablecimiento.
      const result = await invoke('factory_reset');
      localStorage.clear();
      showToast(result === 'DEV_MODE' ? 'Aplicación restablecida. Recargando…' : result, 'success');
      scheduleRestart(result);
    } catch (error) {
      console.error('Error al restablecer la aplicación:', error);
      submit.disabled = cancel.disabled = false;
      submit.innerText = label;
      showToast('No se pudo completar el restablecimiento de la aplicación.', 'error');
      second.classList.remove('active');
    }
  });
}

import { decimalDays, validRetention } from '../../domain/settings.ts';
import { getTauri, invoke } from '../../ipc.ts';
import { showToast } from '../../ui.ts';

const editors = new WeakMap<HTMLInputElement, () => Promise<void>>();

export function loadRetention(field: HTMLInputElement) {
  let load = editors.get(field);
  if (!load) {
    load = bindRetention(field);
    editors.set(field, load);
  }
  return load();
}

function bindRetention(field: HTMLInputElement) {
  const panel = document.getElementById('backup-retention-recovery');
  const message = document.getElementById('backup-retention-status');
  const retry = document.getElementById('backup-retention-retry');
  let revision = 0;
  let state: 'loading' | 'ready' | 'failed' = 'loading';
  let edited = false;
  let pendingChange = false;

  function recovery(text = '') {
    if (panel) panel.hidden = !text;
    if (message) message.textContent = text;
    if (retry) retry.textContent = state === 'failed' ? 'Reintentar lectura' : 'Guardar plazo';
  }

  function display(days: number) {
    field.defaultValue = String(days);
    if (!edited) field.value = field.defaultValue;
  }

  async function save() {
    if (field.disabled || state !== 'ready') return;
    const days = decimalDays(field.value);
    edited = false;
    recovery();
    if (!validRetention(days)) {
      field.value = field.defaultValue;
      showToast('Introduce un plazo de entre 1 y 365 días completos.', 'error');
      return;
    }
    if (!getTauri()?.core) return;
    field.disabled = true;
    try {
      const saved = await invoke('set_backup_retention', { days });
      if (saved !== days) {
        state = 'failed';
        recovery('No se pudo confirmar el plazo guardado. Vuelve a leerlo antes de modificarlo.');
        return;
      }
      display(saved);
    } catch (error) {
      field.value = field.defaultValue;
      showToast('No se pudo guardar el plazo. Se ha recuperado el valor anterior.', 'error');
      console.error('Error al guardar los días de retención.', error);
    } finally {
      field.disabled = false;
    }
  }

  async function load() {
    if (field.disabled) return;
    const request = ++revision;
    state = 'loading';
    recovery();
    try {
      const days = getTauri()?.core ? await invoke('get_backup_retention') : 7;
      if (request !== revision) return;
      if (!validRetention(days)) throw new Error('Plazo de retención inválido.');
      display(days);
      state = 'ready';
    } catch (error) {
      if (request !== revision) return;
      state = 'failed';
      pendingChange = false;
      console.error('Error al leer los días de retención.', error);
      recovery('No se pudo leer el plazo. Los cambios no se han guardado.');
      return;
    }
    // Si falló una lectura anterior, el reintento no debe autorizar escrituras pendientes.
    if (pendingChange) {
      pendingChange = false;
      await save();
    } else if (edited) {
      recovery('Tienes un plazo sin guardar.');
    }
  }

  field.addEventListener('input', () => {
    edited = true;
    pendingChange = false;
  });
  field.addEventListener('change', (): void | Promise<void> => {
    if (field.disabled) return;
    edited = true;
    if (state === 'loading') pendingChange = true;
    else if (state === 'ready') return save();
  });
  retry?.addEventListener('click', () => (state === 'failed' ? load() : save()));
  return load;
}

import { getTauri, invoke } from '../ipc.ts';
import { showToast } from '../ui.js';
import { bindRestore } from './backup/restore.ts';

const directory = () => document.getElementById('backup-directory-input') as HTMLInputElement | null;
const retention = () => document.getElementById('backup-retention-input') as HTMLInputElement | null;
const button = (id: string) => document.getElementById(id) as HTMLButtonElement | null;
let revision = 0;

function showRetention(input: HTMLInputElement, days: number) {
  input.value = String(days);
  input.defaultValue = input.value;
}

export async function loadBackupConfig() {
  const dir = directory(),
    days = retention();
  if (!dir && !days) return;
  const request = ++revision;
  if (!getTauri()?.core) {
    if (dir) dir.value = 'Modo Navegador (Sin ruta local)';
    if (days) showRetention(days, 7);
    return;
  }
  try {
    const [path, count] = await Promise.all([invoke('get_backup_directory'), invoke('get_backup_retention')]);
    if (request !== revision) return;
    if (dir) dir.value = path;
    if (days && !days.disabled) showRetention(days, count);
  } catch (error) {
    console.error('Error al cargar la configuración de copias de seguridad:', error);
  }
}

function setupDirectory() {
  const change = button('change-backup-dir-btn'),
    reset = button('reset-backup-dir-btn');
  const dir = directory();
  async function choose(useDefault: boolean) {
    if (change?.disabled || reset?.disabled) return;
    if (!getTauri()?.core) {
      showToast('Esta acción solo está disponible en la aplicación de escritorio.', 'info');
      return;
    }
    if (change) change.disabled = true;
    if (reset) reset.disabled = true;
    try {
      const parentPath = useDefault ? null : await invoke('select_backup_directory');
      const path = await invoke('setup_backup_directory', { parentPath });
      revision++;
      if (dir) dir.value = path;
      showToast(
        useDefault ? 'Se ha restablecido la carpeta de copias predeterminada.' : 'Ubicación de las copias actualizada.',
        'success',
      );
    } catch (error) {
      if (error !== 'Cancelado por el usuario') showToast('Error al configurar el directorio: ' + error, 'error');
    } finally {
      if (change) change.disabled = false;
      if (reset) reset.disabled = false;
    }
  }
  change?.addEventListener('click', () => choose(false));
  reset?.addEventListener('click', () => choose(true));
}

function setupRetention() {
  const field = retention();
  if (!field) return;
  field.addEventListener('change', async () => {
    if (field.disabled) return;
    const days = Number(field.value);
    const previous = field.defaultValue || '7';
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      field.value = previous;
      showToast('Introduce un plazo de entre 1 y 365 días completos.', 'error');
      return;
    }
    if (!getTauri()?.core) return;
    field.disabled = true;
    try {
      const saved = await invoke('set_backup_retention', { days });
      revision++;
      showRetention(field, saved);
    } catch (error) {
      field.value = previous;
      showToast('Error al guardar los días de retención: ' + error, 'error');
    } finally {
      field.disabled = false;
    }
  });
}

const initialized = new WeakSet<HTMLElement>();
export async function initBackupView() {
  const exportBtn = button('export-backup-btn');
  const importBtn = button('import-backup-btn');
  const root = importBtn ?? exportBtn ?? retention();
  if (root && !initialized.has(root)) {
    initialized.add(root);
    setupDirectory();
    setupRetention();
    bindRestore(importBtn, 'backup', showToast);
    exportBtn?.addEventListener('click', async () => {
      if (exportBtn.disabled) return;
      if (!getTauri()?.core) {
        showToast('La exportación solo está disponible en la aplicación de escritorio.', 'info');
        return;
      }
      const label = exportBtn.innerHTML;
      exportBtn.disabled = true;
      exportBtn.innerText = 'Exportando...';
      try {
        const path = await invoke('export_backup');
        showToast('Copia de seguridad guardada con éxito en: ' + path, 'success');
      } catch (error) {
        if (error !== 'Cancelado por el usuario')
          showToast('Error al exportar la copia de seguridad: ' + error, 'error');
      } finally {
        exportBtn.disabled = false;
        exportBtn.innerHTML = label;
      }
    });
  }
  await loadBackupConfig();
}

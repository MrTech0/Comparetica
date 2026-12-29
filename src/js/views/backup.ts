import { loadRetention } from './backup/retention.ts';
import { development } from '../environment.ts';
import { getTauri, invoke } from '../ipc.ts';
import { showToast } from '../ui.ts';
import { bindRestore } from './backup/restore.ts';

const directory = () => document.getElementById('backup-directory-input') as HTMLInputElement | null;
const retention = () => document.getElementById('backup-retention-input') as HTMLInputElement | null;
const button = (id: string) => document.getElementById(id) as HTMLButtonElement | null;
let directoryRevision = 0;

async function loadDirectory(field: HTMLInputElement) {
  const request = ++directoryRevision;
  try {
    const path = getTauri()?.core ? await invoke('get_backup_directory') : 'Modo Navegador (Sin ruta local)';
    if (request === directoryRevision) field.value = path;
  } catch (error) {
    if (request !== directoryRevision) return;
    console.error('Error al cargar la carpeta de copias de seguridad.', error);
    field.placeholder = 'No se pudo leer el directorio';
  }
}

export async function loadBackupConfig() {
  const dir = directory(),
    days = retention();
  await Promise.all([dir && loadDirectory(dir), days && loadRetention(days)]);
}

export async function selectBackupDirectory() {
  const path = await invoke('select_backup_directory');
  // setup_backup_directory reserva null para restablecer la ubicación predeterminada.
  if (typeof path !== 'string' || !path.trim()) throw new Error('La carpeta seleccionada no es válida.');
  return path;
}

function setupDirectory() {
  if (development) {
    for (const id of ['wizard-backup-description', 'backup-directory-description']) {
      const description = document.getElementById(id);
      if (description)
        description.textContent =
          'Las copias automáticas de desarrollo se guardan al cerrar la aplicación. Puedes elegir otra carpeta dentro del perfil de desarrollo.';
    }
  }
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
      const parentPath = useDefault ? null : await selectBackupDirectory();
      const path = await invoke('setup_backup_directory', { parentPath });
      directoryRevision++;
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

const initialized = new WeakSet<HTMLElement>();
export async function initBackupView() {
  const exportBtn = button('export-backup-btn');
  const importBtn = button('import-backup-btn');
  const root = importBtn ?? exportBtn ?? retention();
  if (root && !initialized.has(root)) {
    initialized.add(root);
    setupDirectory();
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

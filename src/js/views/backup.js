/* src/js/views/backup.js */

import { invoke } from '../ipc.js';
import { showToast, showConfirm, showBackupPasswordPrompt } from '../ui.js';

// Cargar la configuración de copias de seguridad actual
export async function loadBackupConfig() {
  const dirInput = document.getElementById('backup-directory-input');
  const retentionInput = document.getElementById('backup-retention-input');

  if (typeof window !== 'undefined' && window.__TAURI__) {
    try {
      const currentDir = await invoke('get_backup_directory');
      if (dirInput) dirInput.value = currentDir;

      const currentDays = await invoke('get_backup_retention');
      if (retentionInput) retentionInput.value = currentDays;
    } catch (err) {
      console.error('Error al cargar la configuración de copias de seguridad:', err);
    }
  } else {
    if (dirInput) dirInput.value = 'Modo Navegador (Sin ruta local)';
    if (retentionInput) retentionInput.value = 7;
  }
}

export function initBackupView() {
  const exportBtn = document.getElementById('export-backup-btn');
  const importBtn = document.getElementById('import-backup-btn');
  const dirInput = document.getElementById('backup-directory-input');
  const changeDirBtn = document.getElementById('change-backup-dir-btn');
  const resetDirBtn = document.getElementById('reset-backup-dir-btn');
  const retentionInput = document.getElementById('backup-retention-input');

  loadBackupConfig();

  // Cambiar directorio de copias de seguridad
  if (changeDirBtn) {
    changeDirBtn.addEventListener('click', async () => {
      if (typeof window === 'undefined' || !window.__TAURI__) {
        showToast('Esta acción solo está disponible en modo de escritorio (Tauri).', 'info');
        return;
      }

      try {
        changeDirBtn.disabled = true;
        const selectedParent = await invoke('select_backup_directory');
        const savedPath = await invoke('setup_backup_directory', { parentPath: selectedParent });
        if (dirInput) dirInput.value = savedPath;
        showToast('⚡ Ubicación de copias de seguridad actualizada a Comparetica_backups.', 'success');
      } catch (error) {
        if (error !== 'Cancelado por el usuario') {
          showToast(`Error al configurar el directorio: ${error}`, 'error');
        }
      } finally {
        changeDirBtn.disabled = false;
      }
    });
  }

  // Restablecer directorio de copias de seguridad
  if (resetDirBtn) {
    resetDirBtn.addEventListener('click', async () => {
      if (typeof window === 'undefined' || !window.__TAURI__) {
        showToast('Esta acción solo está disponible en modo de escritorio (Tauri).', 'info');
        return;
      }

      try {
        resetDirBtn.disabled = true;
        const savedPath = await invoke('setup_backup_directory', { parentPath: null });
        if (dirInput) dirInput.value = savedPath;
        showToast(
          'Ubicación de copia automática restablecida a la carpeta Comparetica_backups en la Home del usuario.',
          'success',
        );
      } catch (error) {
        showToast(`Error al restablecer el directorio: ${error}`, 'error');
      } finally {
        resetDirBtn.disabled = false;
      }
    });
  }

  // Escuchar cambios en los días de retención
  if (retentionInput) {
    retentionInput.addEventListener('change', async e => {
      let days = parseInt(e.target.value, 10);
      if (isNaN(days) || days < 1) {
        days = 7;
        e.target.value = 7;
      }

      if (typeof window !== 'undefined' && window.__TAURI__) {
        try {
          await invoke('set_backup_retention', { days });
        } catch (err) {
          showToast(`Error al guardar los días de retención: ${err}`, 'error');
        }
      }
    });
  }

  // Exportación manual
  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      if (typeof window === 'undefined' || !window.__TAURI__) {
        showToast(
          'Las copias de seguridad nativas solo están disponibles ejecutando la aplicación de escritorio (Tauri).',
          'info',
        );
        return;
      }

      const originalText = exportBtn.innerHTML;
      try {
        exportBtn.disabled = true;
        exportBtn.innerText = 'Exportando...';

        const resultPath = await invoke('export_backup');
        showToast(`Copia de seguridad guardada con éxito en: ${resultPath}`, 'success');
      } catch (error) {
        if (error !== 'Cancelado por el usuario') {
          showToast(`Error al exportar la copia de seguridad: ${error}`, 'error');
        }
      } finally {
        exportBtn.disabled = false;
        exportBtn.innerHTML = originalText;
      }
    });
  }

  // Importación manual
  if (importBtn) {
    importBtn.addEventListener('click', async () => {
      if (typeof window === 'undefined' || !window.__TAURI__) {
        showToast(
          'Las copias de seguridad nativas solo están disponibles ejecutando la aplicación de escritorio (Tauri).',
          'info',
        );
        return;
      }

      const confirmRestore = await showConfirm(
        '¿Estás seguro de que deseas restaurar una copia de seguridad?\n\n' +
          'Esta acción eliminará de forma permanente TODOS tus datos locales actuales (tarifas, comercializadoras e historial) y los reemplazará por los del archivo de copia de seguridad.\n\n' +
          'La aplicación se REINICIARÁ automáticamente tras completarse la importación.',
        'Restaurar Copia de Seguridad',
      );

      if (!confirmRestore) return;

      const password = await showBackupPasswordPrompt();
      if (password === null) return;

      const originalText = importBtn.innerHTML;
      try {
        importBtn.disabled = true;
        importBtn.innerText = 'Restaurando...';

        const msg = await invoke('import_backup', { password });
        localStorage.setItem('first_run_completed', 'true');

        if (msg === 'DEV_MODE') {
          showToast('Copia de seguridad restaurada. Recargando aplicación...', 'success');
          setTimeout(() => {
            window.location.reload();
          }, 1500);
        } else {
          showToast(msg, 'success');
          setTimeout(async () => {
            if (typeof window !== 'undefined' && window.__TAURI__) {
              await invoke('restart_app');
            }
          }, 1500);
        }
      } catch (error) {
        if (error !== 'Cancelado por el usuario') {
          showToast(`Error al importar la copia de seguridad: ${error}`, 'error');
        }
      } finally {
        importBtn.disabled = false;
        importBtn.innerHTML = originalText;
      }
    });
  }
}

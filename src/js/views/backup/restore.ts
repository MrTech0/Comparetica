import { getTauri, invoke } from '../../ipc.ts';
import { showBackupPasswordPrompt, showConfirm } from '../../ui.ts';

type Notify = (message: string, type: 'error' | 'success') => void;

function pauseInteraction() {
  const paused: HTMLElement[] = [];
  for (const id of ['app-container', 'auth-overlay']) {
    const container = document.getElementById(id);
    if (container && !container.inert) {
      container.inert = true;
      paused.push(container);
    }
  }
  return paused;
}

export function bindRestore(button: HTMLButtonElement | null, mode: 'welcome' | 'backup', notify: Notify) {
  if (!button) return;
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    if (!getTauri()?.core) {
      notify('La restauración solo está disponible en la aplicación de escritorio.', 'error');
      return;
    }
    const label = button.innerHTML;
    button.disabled = true;
    let restored = false;
    let paused: HTMLElement[] = [];
    try {
      if (
        mode === 'backup' &&
        !(await showConfirm(
          '¿Deseas restaurar una copia de seguridad?\n\nLa copia reemplazará todos los datos locales, incluidos clientes, tarifas, agentes e historial. La aplicación se reiniciará al terminar.',
          'Restaurar Copia de Seguridad',
        ))
      )
        return;
      // Una cadena vacía indica una copia SQLite sin cifrar. Solo null significa cancelar.
      const password = await showBackupPasswordPrompt();
      if (password === null) return;
      button.innerText = 'Restaurando...';
      paused = pauseInteraction();
      const result = await invoke('import_backup', { password });
      restored = true;
      localStorage.setItem('first_run_completed', 'true');
      notify(result === 'DEV_MODE' ? 'Copia de seguridad restaurada. Recargando aplicación...' : result, 'success');
      scheduleRestart(result);
    } catch (error) {
      if (restored) {
        notify('La copia se ha restaurado. Vuelve a abrir la aplicación.', 'error');
        scheduleRestart('DEV_MODE');
      } else if (error !== 'Cancelado por el usuario')
        notify('Error al importar la copia de seguridad: ' + error, 'error');
    } finally {
      if (!restored) {
        // No reactivar la aplicación si ya estaba bloqueada en la bienvenida.
        for (const container of paused) container.inert = false;
        button.disabled = false;
        button.innerHTML = label;
        // Estaba deshabilitado al cerrar el diálogo y el navegador no pudo devolverle el foco.
        button.focus({ preventScroll: true });
      }
    }
  });
}

// El backend ya programa el reinicio de una copia cifrada en producción.
// Las copias SQLite antiguas necesitan recargar la interfaz también en desarrollo.
export function scheduleRestart(result: string) {
  // Los datos que se ven en pantalla ya no corresponden a la base restaurada.
  pauseInteraction();
  setTimeout(async () => {
    if (result === 'DEV_MODE' || !getTauri()?.core) {
      window.location.reload();
      return;
    }
    try {
      await invoke('restart_app');
    } catch (error) {
      console.error('No se pudo reiniciar la aplicación.', error);
    }
    window.location.reload();
  }, 1800);
}

import { getTauri, invoke } from '../ipc.ts';
import { development } from '../environment.ts';
import { showToast } from '../ui.ts';
import { element, message } from '../utils/forms.ts';

function details(update: { date?: string; body?: string }) {
  const date = update.date ? new Date(update.date) : null;
  const published =
    date && Number.isFinite(date.getTime()) ? 'Publicada el ' + date.toLocaleDateString('es-ES') + '\n\n' : '';
  return published + 'Notas de versión\n' + (update.body || 'Sin detalles.');
}
function checkFailed(source: string, error: unknown) {
  console.error('Error al comprobar actualizaciones.', error);
  void invoke('log_frontend_error', { error: source + ' check error: ' + message(error) }).catch(console.error);
}
function restart() {
  showToast('Actualización instalada con éxito. Reiniciando...', 'success');
  setTimeout(() => {
    void invoke('restart_app').catch(() => showToast('Actualización instalada. Vuelve a abrir la aplicación.', 'info'));
  }, 1500);
}

export async function initStartupUpdateCheck() {
  if (development) return;
  const updater = getTauri()?.updater;
  if (!updater || localStorage.getItem('auto_update_enabled') === 'false') return;
  if (Date.now() < Number(localStorage.getItem('update_postponed_until'))) return;
  try {
    const update = await updater.check();
    if (!update) return;
    const overlay = element('dialog-update-alert');
    const close = element('dialog-update-alert-close');
    const postpone = element('dialog-update-alert-postpone');
    const accept = element<HTMLButtonElement>('dialog-update-alert-accept');
    element('dialog-update-alert-message').innerText =
      `Hay una nueva versión de Comparetica v${update.version}\n${details(update)}\n\n¿Deseas descargarla e instalarla ahora? La aplicación se reiniciará automáticamente.`;
    overlay.classList.add('active');
    close.onclick = () => overlay.classList.remove('active');
    postpone.onclick = () => {
      localStorage.setItem('update_postponed_until', String(Date.now() + 24 * 60 * 60 * 1000));
      showToast('Actualización pospuesta durante 24 horas.', 'info');
      overlay.classList.remove('active');
    };
    accept.onclick = async () => {
      if (accept.disabled) return;
      accept.disabled = true;
      accept.textContent = 'Descargando...';
      postpone.style.display = close.style.display = 'none';
      try {
        await update.downloadAndInstall();
        restart();
      } catch (error) {
        console.error(error);
        showToast('Error al descargar e instalar la actualización.', 'error');
        accept.disabled = false;
        accept.textContent = 'Reintentar';
        postpone.style.display = close.style.display = '';
      }
    };
  } catch (error) {
    checkFailed('Startup', error);
  }
}

export function setupUpdates() {
  const version = document.getElementById('update-current-version');
  const app = getTauri()?.app;
  if (version) {
    version.textContent = '—';
    if (app)
      void app
        .getVersion()
        .then(v => {
          version.textContent = v;
        })
        .catch(console.error);
  }
  const auto = document.getElementById('settings-auto-update-checkbox') as HTMLInputElement | null;
  const check = document.getElementById('settings-check-update-btn') as HTMLButtonElement | null;
  if (development) {
    if (auto) {
      auto.checked = false;
      auto.disabled = true;
    }
    if (check) check.disabled = true;
    const description = document.getElementById('settings-updates-description');
    if (description)
      description.textContent = 'Las actualizaciones de la aplicación instalada están desactivadas en desarrollo.';
    return;
  }
  if (auto) {
    auto.checked = localStorage.getItem('auto_update_enabled') !== 'false';
    auto.addEventListener('change', () => localStorage.setItem('auto_update_enabled', String(auto.checked)));
  }
  check?.addEventListener('click', async () => {
    if (check.disabled) return;
    const updater = getTauri()?.updater;
    if (!updater) {
      showToast('El servicio de actualizaciones solo está disponible dentro de la aplicación instalada.', 'info');
      return;
    }
    const statusTitle = element('settings-update-status-title');
    const statusDesc = element('settings-update-status-desc');
    const progressContainer = element('settings-update-progress-container');
    const progressBar = element('settings-update-progress-bar');
    const actionsContainer = element('settings-update-actions');
    element('settings-update-status-card').style.display = 'block';
    statusTitle.textContent = 'Buscando actualizaciones...';
    statusTitle.style.color = '';
    statusDesc.textContent = 'Conectando con el servidor de actualizaciones en GitHub...';
    progressContainer.style.display = 'none';
    actionsContainer.innerHTML = '';
    check.disabled = true;
    try {
      const update = await updater.check();
      if (update) {
        statusTitle.textContent = '¡Actualización Disponible!';
        statusTitle.style.color = 'var(--color-primary)';
        statusDesc.textContent = 'Versión v' + update.version + '\n' + details(update);
        actionsContainer.innerHTML = '';
        const installBtn = document.createElement('button');
        installBtn.className = 'm3-btn';
        installBtn.textContent = 'Descargar e Instalar';

        installBtn.addEventListener('click', async () => {
          if (installBtn.disabled) return;
          check.disabled = installBtn.disabled = true;
          installBtn.textContent = 'Descargando...';
          progressContainer.style.display = 'block';
          progressBar.style.width = '0%';

          try {
            let downloaded = 0;
            let contentLength = 0;

            await update.downloadAndInstall(event => {
              switch (event.event) {
                case 'Started':
                  contentLength = event.data.contentLength || 0;
                  break;
                case 'Progress':
                  downloaded += event.data.chunkLength;
                  if (contentLength > 0) {
                    const percent = Math.min(100, Math.round((downloaded / contentLength) * 100));
                    progressBar.style.width = `${percent}%`;
                  }
                  break;
                case 'Finished':
                  progressBar.style.width = '100%';
                  break;
              }
            });

            restart();
          } catch (err) {
            console.error(err);
            showToast('Error al instalar la actualización.', 'error');
            statusTitle.textContent = 'Error de Instalación';
            statusTitle.style.color = 'var(--color-error)';
            statusDesc.textContent = message(err);
            check.disabled = installBtn.disabled = false;
            installBtn.textContent = 'Reintentar Descarga';
          }
        });

        actionsContainer.appendChild(installBtn);
      } else {
        // Ya está actualizado
        statusTitle.textContent = 'Aplicación al Día';
        statusTitle.style.color = 'var(--color-tertiary)';
        statusDesc.textContent = 'Ya tienes instalada la última versión disponible de Comparetica.';
        actionsContainer.innerHTML = '';
      }
    } catch (error) {
      checkFailed('Manual', error);
      statusTitle.textContent = 'Error de Conexión';
      statusTitle.style.color = 'var(--color-error)';
      statusDesc.textContent = 'No se pudo conectar con el servidor de actualizaciones. ' + message(error);
      actionsContainer.innerHTML = '';
    } finally {
      check.disabled = false;
    }
  });
}

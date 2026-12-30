import { updateClienteEstado } from '../../db.ts';
import { element, input, message } from '../../utils/forms.ts';
import { showToast } from '../../ui.ts';
import type { Cliente } from '../../domain/clients.ts';
import { APP_EVENTS, onAppEvent } from '../../events.ts';

// Vaciar la única ventana antes de recargarla. Las vistas ocultas conservan formularios y selecciones.
export function initBlockProtection() {
  return onAppEvent(APP_EVENTS.CLIENT_BLOCKED, () => {
    document.getElementById('dialog-pdf-preview-close')?.click();
    document.body.replaceChildren('Bloqueo guardado. Actualizando la aplicación…');
    window.location.reload();
  });
}

export function createBlockDialog() {
  let pendingLopdClient: Cliente | null = null;
  function showLegalRetentionWarning(client?: Cliente) {
    return new Promise<void>(resolve => {
      const overlay = document.getElementById('dialog-legal-retention-warn');
      const closeBtn = document.getElementById('dialog-legal-retention-close');
      const blockBtn = document.getElementById('dialog-legal-retention-block-btn');
      if (!overlay || !closeBtn) {
        resolve();
        return;
      }

      const cleanUp = () => {
        overlay.classList.remove('active');
        closeBtn.removeEventListener('click', onClose);
        if (blockBtn) blockBtn.removeEventListener('click', onBlock);
        resolve();
      };

      const onClose = () => {
        cleanUp();
      };

      const onBlock = () => {
        cleanUp();
        if (client) {
          openLopdBlockModal(client);
        }
      };

      closeBtn.addEventListener('click', onClose);
      if (blockBtn) {
        blockBtn.style.display = client ? 'inline-flex' : 'none';
        blockBtn.addEventListener('click', onBlock);
      }
      overlay.classList.add('active');
    });
  }

  function openLopdBlockModal(client: Cliente) {
    if (!client) return;
    pendingLopdClient = client;

    const dialog = document.getElementById('dialog-client-lopd-block');
    const nameEl = document.getElementById('dialog-lopd-client-name');
    const checkbox = input('check-confirm-lopd-block');
    const confirmBtn = element<HTMLButtonElement>('btn-confirm-lopd-block');

    if (!dialog || !nameEl || !checkbox || !confirmBtn) return;

    nameEl.textContent = `"${client.nombre_empresa}" (CIF: ${client.cif})`;
    checkbox.checked = false;
    confirmBtn.disabled = true;

    dialog.classList.add('active');
  }

  function setupLopdBlockDialog() {
    const dialog = document.getElementById('dialog-client-lopd-block');
    const checkbox = input('check-confirm-lopd-block');
    const confirmBtn = element<HTMLButtonElement>('btn-confirm-lopd-block');
    const cancelBtn = document.getElementById('btn-cancel-lopd-block');

    if (!dialog || !checkbox || !confirmBtn || !cancelBtn) return;

    checkbox.addEventListener('change', () => {
      confirmBtn.disabled = !checkbox.checked;
    });

    cancelBtn.addEventListener('click', () => {
      dialog.classList.remove('active');
      pendingLopdClient = null;
    });

    confirmBtn.addEventListener('click', async () => {
      if (!pendingLopdClient || !checkbox.checked || confirmBtn.disabled) return;
      const client = pendingLopdClient;
      try {
        confirmBtn.disabled = true;
        dialog.inert = true;
        confirmBtn.textContent = 'Bloqueando...';
        await updateClienteEstado(client.id, 'bloqueado');
        dialog.classList.remove('active');
        pendingLopdClient = null;
      } catch (err) {
        showToast(`Error al bloquear cliente: ${message(err)}`, 'error');
      } finally {
        dialog.inert = false;
        confirmBtn.textContent = 'Confirmar Bloqueo LOPD';
        confirmBtn.disabled = true;
        checkbox.checked = false;
        if (!dialog.classList.contains('active')) pendingLopdClient = null;
      }
    });
  }

  setupLopdBlockDialog();
  return { warn: showLegalRetentionWarning, open: openLopdBlockModal };
}

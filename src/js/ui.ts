/* src/js/ui.ts */

/**
 * Muestra una notificación emergente Toast con estilo Material 3.
 */
export function showToast(message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `m3-toast ${type}`;
  toast.innerText = message;

  container.appendChild(toast);

  // Auto-eliminar después de 4 segundos
  setTimeout(() => {
    toast.classList.add('m3-toast-fadeout');
    let removed = false;
    const safeRemove = () => {
      if (!removed) {
        removed = true;
        toast.remove();
      }
    };
    toast.addEventListener('animationend', safeRemove, { once: true });
    setTimeout(safeRemove, 350);
  }, 4000);
}

/**
 * Muestra una notificación emergente con acciones interactivas.
 */
export function showActionToast(
  message: string,
  actions: readonly { text: string; class?: string; callback?: () => void }[] = [],
) {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'm3-toast action-toast';

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.innerText = message;
  toast.appendChild(textSpan);

  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'toast-actions';

  actions.forEach(action => {
    const btn = document.createElement('button');
    btn.className = action.class || '';
    btn.innerText = action.text;
    btn.addEventListener('click', () => {
      if (action.callback) action.callback();
      toast.classList.add('m3-toast-fadeout');
      let removed = false;
      const safeRemove = () => {
        if (!removed) {
          removed = true;
          toast.remove();
        }
      };
      toast.addEventListener('animationend', safeRemove, { once: true });
      setTimeout(safeRemove, 350);
    });
    actionsDiv.appendChild(btn);
  });

  toast.appendChild(actionsDiv);
  container.appendChild(toast);
}

// El diálogo nativo mantiene el foco dentro del modal y maneja Escape desde cualquier botón.
function openModal(overlay: HTMLDialogElement, onCancel: () => void) {
  overlay.oncancel = event => {
    event.preventDefault();
    onCancel();
  };
  overlay.classList.add('active');
  overlay.showModal();
}

function closeModal(overlay: HTMLDialogElement) {
  overlay.oncancel = null;
  overlay.classList.remove('active');
  overlay.close();
}

/**
 * Muestra un diálogo modal de confirmación personalizado de Material Design 3.
 */
export function showConfirm(mensaje: string, titulo = 'Confirmación') {
  return new Promise<boolean>(resolve => {
    if (typeof document === 'undefined') {
      resolve(typeof confirm === 'function' && confirm(mensaje));
      return;
    }

    const overlay = document.getElementById('dialog-confirm') as HTMLDialogElement | null;
    const titleEl = document.getElementById('dialog-confirm-title');
    const msgEl = document.getElementById('dialog-confirm-message');
    const btnCancel = document.getElementById('dialog-confirm-cancel');
    const btnAccept = document.getElementById('dialog-confirm-accept');

    if (!overlay || !titleEl || !msgEl || !btnCancel || !btnAccept) {
      resolve(typeof confirm === 'function' && confirm(mensaje));
      return;
    }

    if (overlay.open) return resolve(false);
    titleEl.innerText = titulo;
    msgEl.innerText = mensaje;

    const cancelClone = btnCancel.cloneNode(true);
    const acceptClone = btnAccept.cloneNode(true);
    btnCancel.replaceWith(cancelClone);
    btnAccept.replaceWith(acceptClone);

    const finish = (answer: boolean) => {
      closeModal(overlay);
      resolve(answer);
    };
    cancelClone.addEventListener('click', () => finish(false));
    acceptClone.addEventListener('click', () => finish(true));
    openModal(overlay, () => finish(false));
  });
}

/**
 * Solicita la contraseña de una copia cifrada. Una cadena vacía permite
 * seleccionar copias SQLite antiguas sin cifrar; null indica cancelación.
 */
export function showBackupPasswordPrompt() {
  return new Promise<string | null>(resolve => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const overlay = document.getElementById('dialog-backup-password') as HTMLDialogElement | null;
    const input = document.getElementById('dialog-backup-password-input') as HTMLInputElement | null;
    const cancelButton = document.getElementById('dialog-backup-password-cancel');
    const acceptButton = document.getElementById('dialog-backup-password-accept');
    if (!overlay || !input || !cancelButton || !acceptButton) {
      resolve(null);
      return;
    }

    if (overlay.open) return resolve(null);
    input.value = '';
    const cancelClone = cancelButton.cloneNode(true);
    const acceptClone = acceptButton.cloneNode(true);
    cancelButton.replaceWith(cancelClone);
    acceptButton.replaceWith(acceptClone);

    const finish = (value: string | null) => {
      closeModal(overlay);
      input.value = '';
      input.onkeydown = null;
      resolve(value);
    };
    cancelClone.addEventListener('click', () => finish(null));
    acceptClone.addEventListener('click', () => finish(input.value));
    input.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(input.value);
      }
    };
    openModal(overlay, () => finish(null));
  });
}

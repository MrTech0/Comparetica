/* src/js/ui.js */

/**
 * Muestra una notificación emergente Toast con estilo Material 3.
 *
 * @param {string} message - Mensaje a mostrar.
 * @param {'success'|'error'|'info'|'warning'} [type='success'] - Tipo de notificación.
 */
export function showToast(message, type = 'success') {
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
 *
 * @param {string} message - Texto informativo.
 * @param {Array<{text: string, class?: string, callback: () => void}>} [actions=[]]
 */
export function showActionToast(message, actions = []) {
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
function openModal(overlay, onCancel) {
  overlay.oncancel = event => {
    event.preventDefault();
    onCancel();
  };
  overlay.classList.add('active');
  overlay.showModal();
}

function closeModal(overlay) {
  overlay.oncancel = null;
  overlay.classList.remove('active');
  overlay.close();
}

/**
 * Muestra un diálogo modal de confirmación personalizado de Material Design 3.
 *
 * @param {string} mensaje - Mensaje a mostrar.
 * @param {string} [titulo="Confirmación"] - Título del diálogo.
 * @returns {Promise<boolean>} Resuelve a true si el usuario acepta, o false si cancela.
 */
export function showConfirm(mensaje, titulo = 'Confirmación') {
  return new Promise(resolve => {
    if (typeof document === 'undefined') {
      resolve(typeof confirm === 'function' && confirm(mensaje));
      return;
    }

    const overlay = document.getElementById('dialog-confirm');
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

    const finish = answer => {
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
 * @returns {Promise<string|null>}
 */
export function showBackupPasswordPrompt() {
  return new Promise(resolve => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const overlay = document.getElementById('dialog-backup-password');
    const input = document.getElementById('dialog-backup-password-input');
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

    const finish = value => {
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

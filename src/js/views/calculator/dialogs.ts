export function showNoTariffsAlert(document: Document, mensaje: string) {
  return new Promise<'omit' | 'redirect'>(resolve => {
    const overlay = document.getElementById('dialog-no-tariffs');
    const msgEl = document.getElementById('dialog-no-tariffs-message');
    const btnOmit = document.getElementById('dialog-no-tariffs-omit');
    const btnRedirect = document.getElementById('dialog-no-tariffs-redirect');

    if (!overlay || !msgEl || !btnOmit || !btnRedirect) {
      resolve('omit');
      return;
    }

    msgEl.innerText = mensaje;

    // Clonar botones para limpiar event listeners previos
    const omitClone = btnOmit.cloneNode(true);
    const redirectClone = btnRedirect.cloneNode(true);
    btnOmit.replaceWith(omitClone);
    btnRedirect.replaceWith(redirectClone);

    omitClone.addEventListener('click', () => {
      overlay.classList.remove('active');
      resolve('omit');
    });

    redirectClone.addEventListener('click', () => {
      overlay.classList.remove('active');
      resolve('redirect');
    });

    overlay.classList.add('active');
  });
}

export function showNoClientAlert(document: Document) {
  return new Promise<'omit' | 'redirect'>(resolve => {
    const overlay = document.getElementById('dialog-no-client');
    const btnOmit = document.getElementById('dialog-no-client-omit');
    const btnRedirect = document.getElementById('dialog-no-client-redirect');

    if (!overlay || !btnOmit || !btnRedirect) {
      resolve('omit');
      return;
    }

    // Clonar botones para limpiar event listeners previos
    const omitClone = btnOmit.cloneNode(true);
    const redirectClone = btnRedirect.cloneNode(true);
    btnOmit.replaceWith(omitClone);
    btnRedirect.replaceWith(redirectClone);

    omitClone.addEventListener('click', () => {
      overlay.classList.remove('active');
      resolve('omit');
    });

    redirectClone.addEventListener('click', () => {
      overlay.classList.remove('active');
      resolve('redirect');
    });

    overlay.classList.add('active');
  });
}

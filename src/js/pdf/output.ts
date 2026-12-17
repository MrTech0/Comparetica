import type { jsPDF } from 'jspdf';
import { invoke } from '../ipc.ts';
import { showToast } from '../ui.js';

type PasswordChoice = { cancelled: true } | { cancelled: false; password: string | null };
export function promptPdfPassword() {
  return new Promise<PasswordChoice>(resolve => {
    const overlay = document.getElementById('dialog-pdf-password');
    const input = document.querySelector<HTMLInputElement>('#pdf-password-input');
    const btnCancel = document.getElementById('btn-pdf-password-cancel');
    const btnSubmit = document.getElementById('btn-pdf-password-submit');

    if (!overlay || !input || !btnCancel || !btnSubmit) {
      resolve({ cancelled: false, password: null });
      return;
    }

    input.value = '';

    const cleanListeners = () => {
      btnCancel.removeEventListener('click', onCancel);
      btnSubmit.removeEventListener('click', onSubmit);
      input.removeEventListener('keydown', onKeyDown);
      input.value = '';
      overlay.classList.remove('active');
    };

    const onCancel = () => {
      cleanListeners();
      resolve({ cancelled: true });
    };

    const onSubmit = () => {
      const password = input.value;
      cleanListeners();
      resolve({ cancelled: false, password: password || null });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        onSubmit();
      }
    };

    btnCancel.addEventListener('click', onCancel);
    btnSubmit.addEventListener('click', onSubmit);
    input.addEventListener('keydown', onKeyDown);

    overlay.classList.add('active');

    // Autoenfocar el input para mayor comodidad
    setTimeout(() => {
      if (overlay.classList.contains('active')) input.focus();
    }, 100);
  });
}

export function previewPdf(doc: jsPDF) {
  try {
    const blob = doc.output('blob');
    const blobUrl = URL.createObjectURL(blob);
    const previewDialog = document.getElementById('dialog-pdf-preview');
    const iframe = document.querySelector<HTMLIFrameElement>('#pdf-preview-iframe');
    if (previewDialog && iframe) {
      iframe.src = blobUrl + '#toolbar=0&navpanes=0';
      previewDialog.classList.add('active');
    } else {
      window.open(blobUrl + '#toolbar=0&navpanes=0');
    }
  } catch (e) {
    console.error('Error al previsualizar el PDF:', e);
    showToast('Error al previsualizar el reporte.', 'error');
  }
}
export async function savePdf(doc: jsPDF, filename: string, certificate = false) {
  if (typeof window !== 'undefined' && '__TAURI__' in window && window.__TAURI__) {
    const base64Data = doc.output('datauristring').split(',')[1];
    try {
      const path = await invoke('save_pdf', { filename, base64Data });
      if (certificate) showToast('Certificado LOPD descargado con éxito.', 'success');
      return path;
    } catch (error) {
      if (error !== 'Cancelado por el usuario')
        showToast(
          (certificate ? 'Error al guardar el Certificado LOPD: ' : 'Error al guardar el PDF: ') + error,
          'error',
        );
      return null;
    }
  }
  doc.save(filename);
  if (certificate) showToast('Certificado LOPD descargado.', 'success');
  return true;
}

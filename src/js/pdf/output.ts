import type { jsPDF } from 'jspdf';
import { getTauri, invoke } from '../ipc.ts';
import { showToast } from '../ui.ts';

type PasswordChoice = { cancelled: true } | { cancelled: false; password: string | null };
export function promptPdfPassword() {
  return new Promise<PasswordChoice>(resolve => {
    const overlay = document.getElementById('dialog-pdf-password');
    const input = document.querySelector<HTMLInputElement>('#pdf-password-input');
    const btnCancel = document.getElementById('btn-pdf-password-cancel');
    const btnSubmit = document.getElementById('btn-pdf-password-submit');

    if (!overlay || !input || !btnCancel || !btnSubmit) {
      showToast('No se puede elegir la protección del PDF. Exportación cancelada.', 'error');
      resolve({ cancelled: true });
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
      if (iframe.src?.startsWith('blob:')) URL.revokeObjectURL(iframe.src.split('#')[0]);
      iframe.src = blobUrl + '#toolbar=0&navpanes=0';
      previewDialog.classList.add('active');
    } else {
      URL.revokeObjectURL(blobUrl);
      showToast('Vista previa no disponible.', 'error');
    }
  } catch (e) {
    console.error('Error al previsualizar el PDF:', e);
    showToast('Error al previsualizar el reporte.', 'error');
  }
}
export function pdfBase64(report: jsPDF | string) {
  return typeof report === 'string' ? report : report.output('datauristring').split(',')[1];
}

export async function encryptPdf(doc: jsPDF, password: string) {
  if (!getTauri()?.core) {
    showToast('Para proteger el PDF con contraseña, usa la aplicación de escritorio.', 'error');
    return null;
  }
  try {
    return await invoke('encrypt_pdf', { base64Data: pdfBase64(doc), password });
  } catch (error) {
    showToast(typeof error === 'string' ? error : 'No se ha podido cifrar el PDF. Exportación cancelada.', 'error');
    return null;
  }
}

export async function savePdf(
  doc: jsPDF | string,
  filename: string,
  certificate = false,
  source?: { comparisonId: number; clientId: number },
) {
  if (typeof doc === 'string' || getTauri()) {
    const base64Data = pdfBase64(doc);
    try {
      const path = source
        ? await invoke('save_comparison_pdf', {
            filename,
            base64Data,
            comparisonId: source.comparisonId,
            clientId: source.clientId,
          })
        : await invoke('save_pdf', { filename, base64Data });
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

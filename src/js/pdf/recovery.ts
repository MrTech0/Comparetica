import { pdfConstructor } from './model.ts';
import { getTauri, invoke } from '../ipc.ts';

type Notify = (message: string, type: 'error' | 'success', path?: string) => void;

export function bindRecoveryActions(
  display: HTMLInputElement,
  copy: HTMLElement,
  download: HTMLElement,
  notify: Notify,
  updated = false,
) {
  copy.addEventListener('click', async () => {
    if (!display.value) return;
    try {
      await navigator.clipboard.writeText(display.value);
      notify('Clave de recuperación copiada al portapapeles.', 'success');
    } catch {
      notify('No se pudo copiar la clave. Selecciónala y cópiala manualmente.', 'error');
    }
  });
  download.addEventListener('click', async () => {
    if (!display.value) return;
    try {
      const path = await saveRecoveryPdf(display.value, updated);
      notify(path ? 'PDF de la clave guardado en' : 'PDF descargado con éxito.', 'success', path);
    } catch (error) {
      if (error !== 'Cancelado por el usuario') notify('Error al guardar el PDF: ' + error, 'error');
    }
  });
}

async function saveRecoveryPdf(key: string, updated: boolean) {
  const PDF = pdfConstructor();
  if (!PDF) throw new Error('Librería jsPDF no disponible.');
  const doc = new PDF();
  doc.setFontSize(18);
  doc.setTextColor(26, 115, 232);
  doc.text('Comparetica - Clave de Recuperación de Emergencia', 15, 20);

  doc.setFontSize(11);
  doc.setTextColor(80, 80, 80);
  doc.text('Documento Oficial de Respaldo de Seguridad (RGPD / LOPDGDD)', 15, 28);
  doc.setLineWidth(0.5);
  doc.setDrawColor(200, 200, 200);
  doc.line(15, 32, 195, 32);

  doc.setFontSize(12);
  doc.setTextColor(40, 40, 40);
  doc.text(
    updated
      ? 'Esta nueva clave de recuperación reemplaza e invalida la clave anterior.'
      : 'Usa esta clave si olvidas tu contraseña maestra.',
    15,
    45,
  );
  doc.text('Guarda esta hoja impresa en un lugar seguro o en una carpeta de seguridad.', 15, 52);

  // Box for Recovery Key
  doc.setFillColor(245, 247, 250);
  doc.setDrawColor(26, 115, 232);
  doc.roundedRect(15, 65, 180, 30, 3, 3, 'FD');

  doc.setFontSize(18);
  doc.setFont('courier', 'bold');
  doc.setTextColor(26, 115, 232);
  doc.text(key, 105, 83, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(
    (updated ? 'Fecha de actualización: ' : 'Fecha de generación: ') + new Date().toLocaleString('es-ES'),
    15,
    110,
  );
  doc.text('Comparetica - Sistema de Cifrado de Datos B2B', 15, 116);

  const filename = updated
    ? 'Comparetica_NUEVA_Clave_Recuperacion.pdf'
    : 'Comparetica_Clave_Recuperacion_Emergencia.pdf';
  if (getTauri()?.core) return invoke('save_pdf', { filename, base64Data: doc.output('datauristring').split(',')[1] });
  doc.save(filename);
  return undefined;
}

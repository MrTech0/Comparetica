import type { jsPDFOptions } from 'jspdf';
import { showToast } from './ui.ts';
import { pdfConstructor, type Report } from './pdf/model.ts';
import { resolveBranding } from './pdf/branding.ts';
import { drawReport } from './pdf/report.ts';
import { promptPdfPassword, previewPdf, savePdf } from './pdf/output.ts';
export { generateLopdCertificatePdf } from './pdf/certificate.ts';

export async function generatePDFReport(data: Report, previewMode = false, returnBase64 = false) {
  const jsPDFClass = pdfConstructor();
  if (!jsPDFClass) {
    showToast('Error: No se ha cargado la librería jsPDF. No se puede generar el reporte.', 'error');
    return;
  }
  const options: jsPDFOptions = { orientation: 'portrait', unit: 'mm', format: 'a4' };
  if (!previewMode) {
    const result = await promptPdfPassword();
    if (result.cancelled) return null;
    if (result.password) {
      options.encryption = {
        userPassword: result.password,
        ownerPassword: result.password + '_owner',
        userPermissions: ['print', 'copy'],
      };
    }
  }
  const doc = new jsPDFClass(options);
  await drawReport(doc, data, await resolveBranding(data.companySnapshot));
  if (previewMode) return previewPdf(doc);
  if (returnBase64) return doc.output('datauristring').split(',')[1];
  const safeClientName = data.clientName.toLowerCase().replace(/[^a-z0-9]/g, '_');
  await savePdf(doc, `comparativa_${safeClientName}.pdf`);
}

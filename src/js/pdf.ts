import { showToast } from './ui.ts';
import { pdfConstructor, type Report } from './pdf/model.ts';
import { resolveBranding } from './pdf/branding.ts';
import { drawReport } from './pdf/report.ts';
import { encryptPdf, pdfBase64, promptPdfPassword, previewPdf, savePdf } from './pdf/output.ts';

interface ReportAccess {
  source?: { comparisonId: number; clientId: number };
  verify(): Promise<unknown>;
}

export async function generatePDFReport(
  data: Report,
  previewMode: boolean,
  returnBase64: boolean,
  access: ReportAccess,
) {
  if (!previewMode && !access.source) throw new Error('Para exportar, seleccione una comparativa del historial.');
  const jsPDFClass = pdfConstructor();
  if (!jsPDFClass) {
    showToast('Error: No se ha cargado la librería jsPDF. No se puede generar el reporte.', 'error');
    return;
  }
  const choice = previewMode ? null : await promptPdfPassword();
  if (choice?.cancelled) return null;
  await access.verify();
  const doc = new jsPDFClass({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await drawReport(doc, data, await resolveBranding(data.companySnapshot));
  await access.verify();
  if (previewMode) return previewPdf(doc);

  const report = choice?.password ? await encryptPdf(doc, choice.password) : doc;
  if (!report) return null;
  if (choice?.password) await access.verify();
  if (returnBase64) return pdfBase64(report);
  const safeClientName = data.clientName.toLowerCase().replace(/[^a-z0-9]/g, '_');
  await savePdf(report, `comparativa_${safeClientName}.pdf`, false, access.source);
}

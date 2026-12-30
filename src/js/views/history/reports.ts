import type { Comparativa } from '../../comparison_status.ts';
import type { getComparisonRecipient, requireComparisonAccess } from '../../db.ts';
import { isLightType, isGasType } from '../../domain/tariffs.ts';
import { hasPrices, type Report } from '../../pdf/model.ts';
import type { generatePDFReport } from '../../pdf.ts';
import type { invoke } from '../../ipc.ts';
import type { showToast } from '../../ui.ts';
import { readComparison, type SavedComparison } from '../../domain/comparisons.ts';

// Las claves de catálogo se ponen a NULL al borrar una tarifa. La oferta guardada sigue identificando el suministro.
function isLight(record: Comparativa, data: SavedComparison) {
  if (record.tipo_energia && record.tipo_energia !== 'DUAL') return record.tipo_energia === 'LUZ';
  const tariff = data.proposedTariffSnapshot;
  if (isLightType(tariff?.tipo_tarifa) || tariff?.potencia_p1 != null) return true;
  if (isGasType(tariff?.tipo_tarifa) || tariff?.termino_fijo != null) return false;
  if (record.tarifa_luz_propuesta_id != null) return true;
  if (record.tarifa_gas_propuesta_id != null) return false;
  return Boolean(
    (data.lightInput && !data.gasInput) ||
    (data.currentLightCostDetail && !data.currentGasCostDetail) ||
    (data.currentLightCost != null && data.currentGasCost == null),
  );
}

function reportFor(record: Comparativa): Report {
  const data = readComparison(record.datos_cliente_json);
  const light = isLight(record, data);
  const energyType = light ? 'LUZ' : 'GAS';
  const currentCostDetail = light ? data.currentLightCostDetail : data.currentGasCostDetail;
  const storedCurrent = currentCostDetail?.annual?.total ?? (light ? data.currentLightCost : data.currentGasCost);
  const storedProposal = data.proposedCostDetail?.annual?.total;
  const savedSaving = light ? record.ahorro_luz_anual : record.ahorro_gas_anual;
  const ahorro =
    savedSaving ?? (storedCurrent != null && storedProposal != null ? storedCurrent - storedProposal : undefined);
  if (ahorro == null || !Number.isFinite(ahorro)) throw new Error('Falta el ahorro de la comparativa.');
  // Las versiones antiguas podían registrar solo uno de los totales y el ahorro.
  const currentCost = storedCurrent ?? (storedProposal != null ? storedProposal + ahorro : undefined);
  if (currentCost == null || !Number.isFinite(currentCost)) throw new Error('Faltan importes en la comparativa.');
  const proposedCost = storedProposal ?? currentCost - ahorro;
  if (!Number.isFinite(proposedCost)) throw new Error('Falta el importe de la propuesta.');
  const tariffDetails = { ...data.proposedTariffSnapshot };
  tariffDetails.comercializadora_nombre ||=
    (light ? record.comercializadora_luz_nombre : record.comercializadora_gas_nombre) || 'N/A';
  tariffDetails.nombre ||=
    (light ? record.tarifa_luz_nombre : record.tarifa_gas_nombre) || (light ? 'Tarifa Luz' : 'Tarifa Gas');
  return {
    companySnapshot: data.companySnapshot,
    clientName: record.cliente_nombre,
    clientCups: record.cliente_cups,
    energyType,
    currentCost,
    currentCostDetail,
    proposedCost,
    ahorro,
    inputDetails: light ? data.lightInput : data.gasInput,
    tariffDetails,
    hasTariffPrices: hasPrices(energyType, tariffDetails),
    costDetail: currentCostDetail?.annual ? data.proposedCostDetail : null,
  };
}

type Services = {
  requireComparisonAccess: typeof requireComparisonAccess;
  getComparisonRecipient: typeof getComparisonRecipient;
  generatePDFReport: typeof generatePDFReport;
  invoke: typeof invoke;
  showToast: typeof showToast;
};
export function createReportActions(
  window: Window & { __TAURI__?: unknown },
  { requireComparisonAccess, getComparisonRecipient, generatePDFReport, invoke, showToast }: Services,
) {
  const drafts = new Set<number>();
  async function reprint(record: Comparativa, preview: boolean) {
    try {
      const source = await requireComparisonAccess(record);
      await generatePDFReport(reportFor(record), preview, false, {
        source,
        verify: () => requireComparisonAccess(record),
      });
    } catch (error) {
      showToast('Error al regenerar el reporte PDF.', 'error');
      console.error(error);
    }
  }

  async function draft(c: Comparativa) {
    const recipient = c.cliente_email?.trim();
    if (!recipient) {
      showToast('El cliente no tiene un correo de contacto inequívoco. Revisa su ficha.', 'error');
      return;
    }
    if (drafts.has(c.id)) return;
    drafts.add(c.id);
    try {
      const { comparisonId, clientId } = await requireComparisonAccess(c);
      showToast('Generando reporte y preparando correo electrónico...', 'info');
      const pdfBase64 = await generatePDFReport(reportFor(c), false, true, {
        source: { comparisonId, clientId },
        verify: () => requireComparisonAccess(c),
      });
      if (!pdfBase64) return;
      if ((await getComparisonRecipient(c)) !== recipient) {
        showToast('El destinatario ha cambiado o ya no se puede verificar. Vuelve a abrir el historial.', 'error');
        return;
      }
      const safeClientName = c.cliente_nombre.toLowerCase().replace(/[^a-z0-9]/g, '_');
      const pdfFilename = `comparativa_${safeClientName}.pdf`;
      if (window.__TAURI__) {
        await invoke('open_email_with_attachment', { comparisonId, clientId, recipient, pdfBase64, pdfFilename });
        showToast('✅ Se ha abierto un borrador de correo con el PDF adjunto.', 'success');
      } else {
        const subject = encodeURIComponent(`Estudio Comparativo - ${c.cliente_nombre}`);
        window.open(`mailto:${encodeURIComponent(recipient)}?subject=${subject}`, '_blank');
        showToast('El navegador no adjunta el informe automáticamente. Añade el PDF al borrador.', 'info');
      }
    } catch (error) {
      showToast('Error al preparar el envío por correo: ' + error, 'error');
      console.error(error);
    } finally {
      drafts.delete(c.id);
    }
  }
  return { reprint, draft };
}

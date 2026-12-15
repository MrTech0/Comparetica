function reportFor(record) {
  const data = JSON.parse(record.datos_cliente_json);
  const light =
    record.tipo_energia === 'LUZ' || (record.tipo_energia === 'DUAL' && record.tarifa_luz_propuesta_id != null);
  const ahorro = (light ? record.ahorro_luz_anual : record.ahorro_gas_anual) ?? 0;
  const currentCostDetail = light ? data.currentLightCostDetail : data.currentGasCostDetail;
  const storedCurrent = currentCostDetail?.annual?.total ?? (light ? data.currentLightCost : data.currentGasCost);
  const storedProposal = data.proposedCostDetail?.annual?.total;
  // Algunas comparativas antiguas solo guardaban el coste de partida y el ahorro.
  const currentCost = storedCurrent ?? storedProposal + ahorro;
  const proposedCost = storedProposal ?? currentCost - ahorro;
  if (!Number.isFinite(currentCost) || !Number.isFinite(proposedCost))
    throw new Error('Faltan importes en la comparativa.');
  const tariffDetails = { ...data.proposedTariffSnapshot };
  tariffDetails.comercializadora_nombre ||=
    (light ? record.comercializadora_luz_nombre : record.comercializadora_gas_nombre) || 'N/A';
  tariffDetails.nombre ||=
    (light ? record.tarifa_luz_nombre : record.tarifa_gas_nombre) || (light ? 'Tarifa Luz' : 'Tarifa Gas');
  return {
    companySnapshot: data.companySnapshot,
    clientName: record.cliente_nombre,
    clientCups: record.cliente_cups,
    energyType: light ? 'LUZ' : 'GAS',
    currentCost,
    currentCostDetail,
    proposedCost,
    ahorro,
    inputDetails: light ? data.lightInput : data.gasInput,
    tariffDetails,
    hasTariffPrices: light ? tariffDetails.potencia_p1 != null : tariffDetails.termino_fijo != null,
    costDetail: currentCostDetail?.annual ? data.proposedCostDetail : null,
  };
}

export function createReportActions(window, { generatePDFReport, invoke, showToast }) {
  const drafts = new Set();
  async function reprint(record, preview) {
    try {
      await generatePDFReport(reportFor(record), preview);
    } catch (error) {
      showToast('Error al regenerar el reporte PDF.', 'error');
      console.error(error);
    }
  }

  async function draft(c) {
    const recipient = c.cliente_email?.trim();
    if (!recipient) {
      showToast('El cliente no tiene un correo de contacto inequívoco. Revisa su ficha.', 'error');
      return;
    }
    if (drafts.has(c.id)) return;
    drafts.add(c.id);
    try {
      showToast('Generando reporte y preparando correo electrónico...', 'info');
      const pdfBase64 = await generatePDFReport(reportFor(c), false, true);
      if (!pdfBase64) return;
      const safeClientName = c.cliente_nombre.toLowerCase().replace(/[^a-z0-9]/g, '_');
      const pdfFilename = `comparativa_${safeClientName}.pdf`;
      if (window.__TAURI__) {
        await invoke('open_email_with_attachment', { recipient, pdfBase64, pdfFilename });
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

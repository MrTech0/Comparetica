import type { CalculatorServices } from '../calculator_view.ts';
import type { compareLight, compareGas } from './offers.ts';
import { element, escapeHtml } from '../../utils/forms.ts';
import { formatPriceDecimals } from '../../calculator.ts';

type Compare = typeof compareLight | typeof compareGas;
type Offer = ReturnType<Compare>['results'][number];
type Comparison = {
  clientName: string;
  clientId: number;
  clientCups: string;
  companySnapshot: Awaited<ReturnType<CalculatorServices['getCompanySnapshot']>>;
  current: ReturnType<Compare>['current'];
} & (
  | { energyType: 'LUZ'; input: Parameters<typeof compareLight>[0] }
  | { energyType: 'GAS'; input: Parameters<typeof compareGas>[0] }
);

export function createResults(
  document: Document,
  {
    addComparativa,
    getClienteResumenPorId,
    generatePDFReport,
    showToast,
    notifySaved,
  }: Pick<
    CalculatorServices,
    'addComparativa' | 'getClienteResumenPorId' | 'generatePDFReport' | 'showToast' | 'notifySaved'
  >,
) {
  const get = (id: string) => element(id, document);
  const wrapper = get('calc-results-wrapper');
  const form = get('calc-form-container');
  const modify = get('calc-modify-btn');

  function showForm() {
    form.style.display = 'block';
    modify.style.display = 'none';
  }
  modify.addEventListener('click', () => {
    showForm();
    form.scrollIntoView({ behavior: 'smooth' });
  });

  function clear() {
    wrapper.style.display = 'none';
    for (const energy of ['light', 'gas']) {
      get('results-' + energy + '-list').innerHTML = '';
      get('results-' + energy + '-container').style.display = 'none';
    }
    get('calc-current-annual-cost').innerText = '0,00 €';
    showForm();
  }

  function show(comparison: Comparison, results: Offer[]) {
    clear();
    const { energyType, current } = comparison;
    const prefix = energyType === 'LUZ' ? 'light' : 'gas';
    const list = 'results-' + prefix + '-list';
    get('calc-current-annual-cost').innerText =
      current.annual.total.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    get('results-' + prefix + '-container').style.display = 'block';
    if (results.length) renderResultsList(list, results, comparison);
    else
      get(list).innerHTML =
        energyType === 'LUZ'
          ? '<p class="text-muted">No hay tarifas de luz de este tipo registradas en la base de datos.</p>'
          : '<p class="text-muted">No hay tarifas de gas registradas en la base de datos.</p>';
    wrapper.style.display = 'block';
    form.style.display = 'none';
    modify.style.display = 'flex';
    wrapper.scrollIntoView({ behavior: 'smooth' });
  }

  function renderResultsList(containerId: string, results: Offer[], comparison: Comparison) {
    const type = comparison.energyType;
    const container = get(containerId);
    container.innerHTML = '';

    results.forEach((item, index) => {
      const isBest = index === 0 && item.ahorro > 0;
      const isLoss = item.ahorro < 0;

      const card = document.createElement('div');
      card.className = `m3-card margin-top-md ${isBest ? 'm3-card-elevated' : 'm3-card-outlined'}`;

      if (isBest) {
        card.style.borderLeft = '6px solid var(--color-tertiary)';
      } else if (isLoss) {
        card.style.borderLeft = '6px solid var(--color-error)';
      } else {
        card.style.borderLeft = '6px solid var(--color-outline)';
      }

      const ahorroAnual = item.ahorro;
      const costAnual = item.costDetail.annual.total;
      const costMensual = costAnual / 12;

      const labelText = isLoss ? 'Costo Adicional Anual:' : 'Ahorro Anual Estimado:';
      const labelColor = isLoss ? 'var(--color-error)' : 'var(--color-tertiary)';
      const displayValue = Math.abs(ahorroAnual);
      const displayValueMensual = displayValue / 12;

      let chipHtml = '';
      if (isBest) {
        chipHtml = '<span class="m3-chip m3-chip-success">Opción Más Económica</span>';
      } else if (isLoss) {
        chipHtml =
          '<span class="m3-chip" style="background-color: var(--color-error-container); color: var(--color-on-error-container); border-color: transparent;">Más Cara</span>';
      }

      card.innerHTML = `
      <div class="flex-row-center-between" style="align-items: flex-start; flex-wrap: wrap; gap: 16px;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="logo-icon" style="width:28px;height:28px;font-size:12px;border-radius:var(--radius-xs);">${escapeHtml(item.tariff.comercializadora_nombre?.[0])}</span>
            <strong style="font-size: 16px; color: var(--color-on-surface);">${escapeHtml(item.tariff.comercializadora_nombre)}</strong>
            ${chipHtml}
          </div>
          <h4 style="font-size: 15px; margin-top: 6px; font-weight: 500;">
            Tarifa: ${escapeHtml(item.tariff.nombre)}
            <span class="m3-chip" style="font-size: 9px; height: 18px; padding: 0 6px; vertical-align: middle; margin-left: 6px;">
              ${type === 'LUZ' ? item.tariff.tipo_tarifa || '2.0TD' : item.tariff.tipo_tarifa || 'RL.1'}
            </span>
          </h4>
          <p class="text-muted" style="font-size: 12px; margin-top: 4px;">
            ${
              'potencia_p1' in item.tariff
                ? item.tariff.tipo_tarifa === '3.0TD'
                  ? `Precios Pot: P1 ${formatPriceDecimals(item.tariff.potencia_p1 / 365)}, P2 ${formatPriceDecimals(item.tariff.potencia_p2 / 365)}, P3 ${formatPriceDecimals((item.tariff.potencia_p3 || 0) / 365)}, P4 ${formatPriceDecimals((item.tariff.potencia_p4 || 0) / 365)}, P5 ${formatPriceDecimals((item.tariff.potencia_p5 || 0) / 365)}, P6 ${formatPriceDecimals((item.tariff.potencia_p6 || 0) / 365)} €/kW/día<br>
                   Precios Ene: P1 ${formatPriceDecimals(item.tariff.energia_p1)}, P2 ${formatPriceDecimals(item.tariff.energia_p2)}, P3 ${formatPriceDecimals(item.tariff.energia_p3)}, P4 ${formatPriceDecimals(item.tariff.energia_p4 || 0)}, P5 ${formatPriceDecimals(item.tariff.energia_p5 || 0)}, P6 ${formatPriceDecimals(item.tariff.energia_p6 || 0)} €/kWh${item.tariff.excedente ? `<br><span class="text-success" style="font-weight: 500;">Excedente: ${formatPriceDecimals(item.tariff.excedente)} €/kWh</span>` : ''}`
                  : `Precios Pot: P1 ${formatPriceDecimals(item.tariff.potencia_p1 / 365)} €/kW/día, P2 ${formatPriceDecimals(item.tariff.potencia_p2 / 365)} €/kW/día<br>
                   Precios Ene: P1 ${formatPriceDecimals(item.tariff.energia_p1)}, P2 ${formatPriceDecimals(item.tariff.energia_p2)}, P3 ${formatPriceDecimals(item.tariff.energia_p3)} €/kWh${item.tariff.excedente ? `<br><span class="text-success" style="font-weight: 500;">Excedente: ${formatPriceDecimals(item.tariff.excedente)} €/kWh</span>` : ''}`
                : `Término Fijo: ${formatPriceDecimals(item.tariff.termino_fijo)} €/mes, Término Variable: ${formatPriceDecimals(item.tariff.termino_variable)} €/kWh`
            }
          </p>
        </div>

        <div style="text-align: right; min-width: 180px;">
          <div style="font-size: 13px; font-weight: 600; color: ${labelColor};">${labelText}</div>
          <div style="font-size: 22px; font-weight: 700; color: ${labelColor};">${isLoss ? '+' : ''}${displayValue.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</div>
          <div class="text-muted" style="font-size: 12px; margin-top: 2px;">~ ${isLoss ? '+' : ''}${displayValueMensual.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € / mes</div>

          <div class="margin-top-md" style="display: flex; gap: 6px; justify-content: flex-end; align-items: center;">
            <div style="font-size: 12px;" class="private-value">Comisión: <strong>${item.tariff.resolvedComision.toFixed(2)} €</strong></div>
          </div>
        </div>
      </div>

      <div class="margin-top-lg" style="border-top: 1px solid var(--color-outline-variant); padding-top: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div style="font-size: 13px;" class="text-muted">
          Factura propuesta: <strong>${costAnual.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/año</strong>
          (${costMensual.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/mes)
        </div>
        <div style="display: flex; gap: 8px;">
          <button class="m3-btn m3-btn-outlined btn-preview-report" data-type="${type}" data-idx="${index}">
            <svg viewBox="0 0 24 24" style="width:18px;height:18px;fill:currentColor;"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
            Previsualizar
          </button>
          <button class="m3-btn btn-save-comparison" data-type="${type}" data-idx="${index}">
            <svg viewBox="0 0 24 24" style="width:18px;height:18px;fill:currentColor;"><path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z"/></svg>
            Guardar Comparativa
          </button>
        </div>
      </div>
    `;

      // Enlazar eventos de cada tarjeta
      const previewButton = card.querySelector<HTMLButtonElement>('.btn-preview-report');
      const saveButton = card.querySelector<HTMLButtonElement>('.btn-save-comparison');
      if (!previewButton || !saveButton) throw new Error('Faltan los botones de la oferta.');
      previewButton.addEventListener('click', () => preview(item, comparison));
      saveButton.addEventListener('click', () => saveComparisonToDb(item, comparison, saveButton));
      container.appendChild(card);
    });
  }

  async function saveComparisonToDb(item: Offer, comparison: Comparison, buttonEl: HTMLButtonElement) {
    if (buttonEl.disabled) return;
    const { clientName, clientId, clientCups, energyType, companySnapshot, input, current } = comparison;
    const light = energyType === 'LUZ';
    try {
      buttonEl.disabled = true;
      buttonEl.innerHTML = 'Guardando...';
      const data = {
        companySnapshot,
        clientId,
        lightInput: light ? input : null,
        gasInput: light ? null : input,
        currentLightCost: light ? current.annual.total : 0,
        currentLightCostDetail: light ? current : null,
        currentGasCost: light ? 0 : current.annual.total,
        currentGasCostDetail: light ? null : current,
        proposedTariffSnapshot: item.tariff,
        proposedCostDetail: item.costDetail,
      };
      await addComparativa(
        clientName,
        clientCups,
        energyType,
        data,
        light ? item.tariff.id : null,
        light ? item.ahorro : 0,
        light ? null : item.tariff.id,
        light ? 0 : item.ahorro,
        item.tariff.resolvedComision,
      );
      buttonEl.innerHTML = `
      <svg viewBox="0 0 24 24" style="width:18px;height:18px;fill:currentColor;"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
      Comparativa Guardada
    `;
      buttonEl.classList.add('m3-btn-tertiary');

      showToast('Comparativa guardada correctamente en el historial.', 'success');

      // Disparar evento para que la vista del historial se actualice
      notifySaved();
    } catch (error) {
      buttonEl.disabled = false;
      buttonEl.innerHTML = 'Guardar Comparativa';
      const errMsg =
        error instanceof Error ? error.message : typeof error === 'string' ? error : 'Error al guardar la comparativa';
      showToast(`Error al guardar la comparativa en el historial: ${errMsg}`, 'error');
      console.error('Error al guardar comparativa:', error);
    }
  }

  async function preview(
    item: Offer,
    { clientName, clientId, clientCups, energyType, companySnapshot, current, input }: Comparison,
  ) {
    try {
      const verify = async () => {
        if (!(await getClienteResumenPorId(clientId))) {
          clear();
          throw new Error('La ficha seleccionada ya no está disponible.');
        }
      };
      await verify();
      await generatePDFReport(
        {
          companySnapshot,
          clientName,
          clientCups,
          energyType,
          currentCost: current.annual.total,
          currentCostDetail: current,
          proposedCost: item.costDetail.annual.total,
          ahorro: item.ahorro,
          inputDetails: input,
          tariffDetails: item.tariff,
          costDetail: item.costDetail,
        },
        true,
        false,
        { verify },
      );
    } catch (error) {
      console.error(error);
      showToast('Error al generar el PDF.', 'error');
    }
  }

  return { show, clear };
}

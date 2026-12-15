import {
  getClientes,
  getPuntosSuministroByCliente,
  getTarifasLuz,
  getTarifasGas,
  addComparativa,
  getComparativas,
  getCompanySnapshot,
} from '../db.js';
import { generatePDFReport } from '../pdf.js';
import { showToast } from '../ui.js';
import { emitAppEvent, APP_EVENTS } from '../events.js';
import { normalizeCups } from '../utils/validators.ts';
import { createSupplySelection } from './calculator/supplies.js';
import { createBillForm } from './calculator/form.js';
import { createResults } from './calculator/results.js';
import { compareLight, compareGas } from './calculator/offers.ts';
import { showNoTariffsAlert, showNoClientAlert } from './calculator/dialogs.js';

export { setEnergySelectLocked } from './calculator/supplies.js';

let calculator;
export function initCalculatorView() {
  calculator ??= createCalculatorView(document, {
    getClientes,
    getPuntosSuministroByCliente,
    getTarifasLuz,
    getTarifasGas,
    addComparativa,
    getComparativas,
    getCompanySnapshot,
    generatePDFReport,
    showToast,
    notifySaved: () => emitAppEvent(APP_EVENTS.COMPARISON_SAVED),
  });
}

export function prefillCalculatorForRenewal(renewal) {
  return calculator.prefill(renewal);
}

export function relaunchComparisonForScoring(record) {
  return calculator.relaunch(record);
}

function savedData(record) {
  const value = record?.datos_cliente_json;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function createCalculatorView(document, services) {
  const get = id => document.getElementById(id);
  const { showToast, getTarifasLuz, getTarifasGas, getCompanySnapshot, getComparativas } = services;
  const bill = createBillForm(document);
  const results = createResults(document, services);
  const supplies = createSupplySelection(document, services, results.clear);
  const consent = get('calc-client-consent');
  let revision = 0;

  // Descartar respuestas anteriores si se edita la factura o se envía de nuevo.
  bill.form.addEventListener('input', () => {
    revision++;
    results.clear();
  });
  bill.form.addEventListener('reset', () => {
    revision++;
    supplies.reset();
    // El navegador aplica los valores iniciales al terminar el evento reset.
    queueMicrotask(() => bill.syncFields());
  });
  bill.form.addEventListener('submit', event => {
    event.preventDefault();
    return calculate();
  });

  async function calculate() {
    const request = ++revision;
    const selection = supplies.current();
    const current = () => request === revision && selection.isCurrent() && consent.checked;
    if (!consent.checked) {
      showToast('Debe confirmar que dispone del consentimiento explícito del cliente para poder continuar.', 'warning');
      consent.focus();
      return false;
    }
    const { energyType, clientName, clientCups } = selection;
    try {
      if (!(await supplies.validate(selection, () => showNoClientAlert(document))) || !current()) return false;
      const light = energyType === 'LUZ';
      const input = bill.read(energyType);
      const tariffs = await (light ? getTarifasLuz() : getTarifasGas());
      if (!current()) return false;
      if (!tariffs.length) {
        const label = light ? 'Luz' : 'Gas';
        const choice = await showNoTariffsAlert(
          document,
          `No hay tarifas de ${label} registradas. ¿Desea calcular solo el gasto actual o ir a registrar tarifas?`,
        );
        if (!current()) return false;
        if (choice === 'redirect') {
          get('nav-tariffs')?.click();
          get(light ? 'tab-btn-luz' : 'tab-btn-gas')?.click();
          return false;
        }
        if (choice !== 'omit') return false;
      }
      const companySnapshot = await getCompanySnapshot();
      if (!current()) return false;
      const { current: cost, results: offers } = light ? compareLight(input, tariffs) : compareGas(input, tariffs);
      results.show(
        { clientId: selection.client.id, clientName, clientCups, energyType, companySnapshot, input, current: cost },
        offers,
      );
      return true;
    } catch (error) {
      if (current()) {
        console.error('Error al calcular la comparativa:', error);
        showToast('No se pudo completar la comparativa. Revisa los datos y vuelve a intentarlo.', 'error');
      }
      return false;
    }
  }

  async function loadOrigin(origin, record) {
    const request = ++revision;
    results.clear();
    bill.clearBills();
    try {
      const source = await supplies.selectOrigin(origin);
      if (!source || request !== revision) return false;
      const selected = supplies.current();
      if (!selected.clientCups) {
        showToast('Selecciona el punto de suministro que quieres comparar.', 'warning');
        return false;
      }
      let data = record;
      if (!data) {
        // Una renovación busca consumos previos. Un rechazo siempre trae su propio registro.
        const history = await getComparativas();
        if (!selected.isCurrent() || request !== revision) return false;
        data = history.find(c => {
          if (normalizeCups(c.cliente_cups) !== selected.clientCups) return false;
          if (c.tipo_energia && c.tipo_energia !== selected.energyType && c.tipo_energia !== 'DUAL') return false;
          const saved = savedData(c);
          if (!saved) return false;
          if (Object.hasOwn(saved, 'clientId')) return saved.clientId === selected.client.id;
          return source.uniqueName && c.cliente_nombre === selected.clientName;
        });
      }
      const complete = bill.restore(selected.energyType, savedData(data));
      if (record && (!complete || !origin.cups)) {
        showToast(
          'Faltan datos de la factura original. Revisa el suministro, el consumo y los precios antes de calcular.',
          'warning',
        );
        return false;
      }
      return true;
    } catch (error) {
      if (request === revision) {
        console.error('Error al recuperar la factura del comparador:', error);
        showToast('No se pudieron cargar los datos de la comparativa. Revisa la ficha y la factura.', 'error');
      }
      return false;
    }
  }

  async function prefill(renewal) {
    if (!renewal || !(await loadOrigin(renewal))) return false;
    get('calc-client-name').scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast(`Datos de ${renewal.cliente_nombre} cargados en el comparador.`, 'success');
    return true;
  }

  async function relaunch(record) {
    if (!record) return false;
    get('nav-calculator')?.click();
    const origin = {
      cliente_id: savedData(record)?.clientId,
      cliente_nombre: record.cliente_nombre,
      cups: record.cliente_cups,
      tipo_energia: record.tipo_energia,
    };
    if (!(await loadOrigin(origin, record))) return false;
    if (!consent.checked) {
      showToast('Confirma el consentimiento del cliente y pulsa Calcular Comparativa para ver las ofertas.', 'info');
      consent.focus();
      return false;
    }
    if (!bill.form.reportValidity()) return false;
    return calculate();
  }

  return { prefill, relaunch };
}

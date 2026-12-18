import type { Comparativa } from '../comparison_status.ts';
import { readComparison } from '../domain/comparisons.ts';
import { isSupplyEnergy } from '../domain/supplies.ts';
import { element } from '../utils/forms.ts';
import {
  getClientes,
  getPuntosSuministroByCliente,
  getTarifasLuz,
  getTarifasGas,
  addComparativa,
  getComparativas,
  getCompanySnapshot,
} from '../db.ts';
import { generatePDFReport } from '../pdf.ts';
import { showToast } from '../ui.ts';
import { emitAppEvent, APP_EVENTS } from '../events.ts';
import { normalizeCups } from '../utils/validators.ts';
import { createSupplySelection, type SupplyOrigin } from './calculator/supplies.ts';
import { createBillForm } from './calculator/form.ts';
import { createResults } from './calculator/results.ts';
import { compareLight, compareGas } from './calculator/offers.ts';
import { showNoTariffsAlert, showNoClientAlert } from './calculator/dialogs.ts';

export { setEnergySelectLocked } from './calculator/supplies.ts';

function services() {
  return {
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
  };
}
export type CalculatorServices = ReturnType<typeof services>;
let calculator: ReturnType<typeof createCalculatorView> | undefined;
function currentView() {
  return (calculator ??= createCalculatorView(document, services()));
}
export function initCalculatorView() {
  currentView();
}

export function prefillCalculatorForRenewal(renewal: SupplyOrigin) {
  return currentView().prefill(renewal);
}

export function relaunchComparisonForScoring(record: Comparativa) {
  return currentView().relaunch(record);
}

function savedData(record?: Comparativa) {
  if (!record) return null;
  try {
    return readComparison(record.datos_cliente_json);
  } catch {
    return null;
  }
}

export function createCalculatorView(document: Document, services: CalculatorServices) {
  const get = (id: string) => document.getElementById(id);
  const { showToast, getTarifasLuz, getTarifasGas, getCompanySnapshot, getComparativas } = services;
  const bill = createBillForm(document);
  const results = createResults(document, services);
  const supplies = createSupplySelection(document, services, results.clear);
  const consent = element<HTMLInputElement>('calc-client-consent', document);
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
    const { clientName, clientCups } = selection;
    try {
      const validated = await supplies.validate(selection, () => showNoClientAlert(document));
      if (!validated || !current()) return false;
      const { client, energyType } = validated;
      const light = energyType === 'LUZ';
      const proposal = light
        ? ({ energyType, input: bill.readLight(), tariffs: await getTarifasLuz() } as const)
        : ({ energyType, input: bill.readGas(), tariffs: await getTarifasGas() } as const);
      if (!current()) return false;
      if (!proposal.tariffs.length) {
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
      const { current: cost, results: offers } =
        proposal.energyType === 'LUZ'
          ? compareLight(proposal.input, proposal.tariffs)
          : compareGas(proposal.input, proposal.tariffs);
      results.show(
        {
          clientId: client.id,
          clientName,
          clientCups,
          energyType,
          companySnapshot,
          input: proposal.input,
          current: cost,
        },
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

  async function loadOrigin(origin: SupplyOrigin, record?: Comparativa) {
    const request = ++revision;
    results.clear();
    bill.clearBills();
    try {
      const source = await supplies.selectOrigin(origin);
      if (!source || request !== revision) return false;
      const selected = supplies.current();
      if (!selected.client || !isSupplyEnergy(selected.energyType) || !selected.clientCups) {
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
          if (Object.hasOwn(saved, 'clientId')) return saved.clientId === selected.client?.id;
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

  async function prefill(renewal: SupplyOrigin) {
    if (!renewal || !(await loadOrigin(renewal))) return false;
    get('calc-client-name')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast(`Datos de ${renewal.cliente_nombre} cargados en el comparador.`, 'success');
    return true;
  }

  async function relaunch(record: Comparativa) {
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

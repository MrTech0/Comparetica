import {
  getComparativas,
  deleteComparativa,
  updateComparativaEstado,
  updateComparativaCobro,
  updateComparativaContrato,
  cancelarFirmaPorRenovacion,
} from '../db.js';
import { generatePDFReport } from '../pdf.js';
import { loadClientsTable } from './clients.ts';
import { openNewRenewalDialogFromHistory } from './renewals.js';
import { relaunchComparisonForScoring } from './calculator_view.js';
import { invoke } from '../ipc.ts';
import { showToast, showConfirm } from '../ui.js';
import { onAppEvent, APP_EVENTS } from '../events.js';
import { createHistoryFilters } from './history/filters.js';
import { createHistoryActions } from './history/actions.js';
import { createHistoryTable } from './history/table.js';

let historyView;
export async function initHistoryView() {
  if (!historyView) {
    historyView = createHistoryView(document, window, {
      getComparativas,
      deleteComparativa,
      updateComparativaEstado,
      updateComparativaCobro,
      updateComparativaContrato,
      cancelarFirmaPorRenovacion,
      generatePDFReport,
      loadClientsTable,
      openNewRenewalDialogFromHistory,
      relaunchComparisonForScoring,
      invoke,
      showToast,
      showConfirm,
    });
    onAppEvent(APP_EVENTS.COMPARISON_SAVED, historyView.reload);
  }
  await historyView.init();
}

export function createHistoryView(document, window, services) {
  /** @type {import('../comparison_status.ts').Comparativa[]} */
  let records = [];
  const pending = new Set();
  let revision = 0;
  let ready = false;
  const filters = createHistoryFilters(document, window, render);
  const actions = createHistoryActions(document, window, services, {
    pending,
    find: id => records.find(row => row.id === id),
    reload,
    refreshContract,
  });
  const table = createHistoryTable(document, actions, pending, services.showToast);

  function render() {
    if (ready) table.render(filters.select(records));
  }

  function refreshContract(id) {
    // Si la lectura en curso comenzó antes de la escritura, su respuesta ya no es fiable.
    if (!ready) return pending.has(id) ? undefined : reload();
    table.updateTotals(records);
    if (filters.hasContractFilter() || table.refreshContract(id) === false) render();
  }

  async function reload() {
    const request = ++revision;
    ready = false;
    table.showMessage();
    try {
      const rows = await services.getComparativas();
      if (request !== revision) return;
      records = rows;
      ready = true;
      table.updateTotals(records);
      render();
    } catch (error) {
      if (request !== revision) return;
      records = [];
      ready = false;
      table.updateTotals(records);
      table.showMessage(true);
      console.error(error);
    }
  }

  function init() {
    filters.resetSearches();
    return reload();
  }
  return { init, reload };
}

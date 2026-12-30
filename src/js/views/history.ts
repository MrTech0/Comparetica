import type { Comparativa } from '../comparison_status.ts';
import {
  getComparativas,
  getComparisonRecipient,
  requireComparisonAccess,
  hasUnverifiedComparisons,
  deleteComparativa,
  updateComparativaEstado,
  updateComparativaCobro,
  updateComparativaContrato,
  cancelarFirmaPorRenovacion,
} from '../db.ts';
import { generatePDFReport } from '../pdf.ts';
import { loadClientsTable } from './clients.ts';
import { openNewRenewalDialogFromHistory } from './renewals.ts';
import { relaunchComparisonForScoring } from './calculator_view.ts';
import { invoke } from '../ipc.ts';
import { showToast, showConfirm } from '../ui.ts';
import { onAppEvent, APP_EVENTS } from '../events.ts';
import { createHistoryFilters } from './history/filters.ts';
import { createHistoryActions } from './history/actions.ts';
import { createHistoryTable } from './history/table.ts';

function historyServices() {
  return {
    getComparativas,
    getComparisonRecipient,
    requireComparisonAccess,
    hasUnverifiedComparisons,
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
  };
}
export type HistoryServices = ReturnType<typeof historyServices>;
let historyView: ReturnType<typeof createHistoryView> | undefined;
export async function initHistoryView() {
  if (!historyView) {
    historyView = createHistoryView(document, window, historyServices());
    onAppEvent(APP_EVENTS.COMPARISON_SAVED, historyView.reload);
  }
  await historyView.init();
}

export function createHistoryView(document: Document, window: Window, services: HistoryServices) {
  /** @type {import('../comparison_status.ts').Comparativa[]} */
  let records: Comparativa[] = [];
  const pending = new Set<number>();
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

  function refreshContract(id: number): void | Promise<void> {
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
      const [rows, unverified] = await Promise.all([services.getComparativas(), services.hasUnverifiedComparisons()]);
      if (request !== revision) return;
      const notice = document.getElementById('history-owner-review');
      if (notice) notice.hidden = !unverified;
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

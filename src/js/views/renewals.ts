import { getRenovaciones, marcarRenovacionCompletada, getRenewalThresholds } from '../db.ts';
import { showToast, showConfirm } from '../ui.ts';
import { prefillCalculatorForRenewal } from './calculator_view.ts';
import { classifyRenewals } from '../domain/renewals.ts';
import { createRenewalTable } from './renewals/table.ts';
import { createRenewalCalendar } from './renewals/calendar.ts';
import { createRenewalForm } from './renewals/form.ts';

type Thresholds = Awaited<ReturnType<typeof getRenewalThresholds>>;
let view: ReturnType<typeof createRenewalsView> | undefined;
function currentView() {
  view ??= createRenewalsView(document);
  return view;
}

export function loadRenewals() {
  return currentView().load();
}
export { loadRenewals as initRenewalsView, loadRenewals as refreshRenewals };
export { getRenewalThresholds };
export function updateRenewalsBadge(thresholds?: Thresholds) {
  currentView().updateBadge(thresholds);
}
export function openManualAddModal() {
  return currentView().form.open();
}
export function openNewRenewalDialogFromHistory(
  ...args: Parameters<ReturnType<typeof createRenewalForm>['openFromHistory']>
) {
  return currentView().form.openFromHistory(...args);
}
export function handleRenewalModalCancel() {
  return currentView().form.cancel();
}

function createRenewalsView(document: Document) {
  const get = (id: string) => document.getElementById(id);
  type Mode = 'list' | 'calendar';
  let mode: Mode = 'list';
  let records: Awaited<ReturnType<typeof getRenovaciones>> = [];
  let limits = { critical: 30, warning: 60, radar: 90 };
  let revision = 0;
  const actions = { complete, compare };
  const table = createRenewalTable(document, actions, render);
  const calendar = createRenewalCalendar(document, actions, render);
  const form = createRenewalForm(document, load);

  function setView(next: Mode) {
    mode = next;
    for (const name of ['list', 'calendar']) {
      const button = get('btn-renewals-view-' + name);
      const container = get('renewals-container-' + name);
      if (button) button.className = mode === name ? 'm3-btn m3-btn-sm' : 'm3-btn m3-btn-text m3-btn-sm';
      if (mode === name) container?.classList.remove('hidden');
      else container?.classList.add('hidden');
    }
    render();
  }
  get('btn-renewals-view-list')?.addEventListener('click', () => setView('list'));
  get('btn-renewals-view-calendar')?.addEventListener('click', () => setView('calendar'));

  function showBadge(count: number) {
    const badge = get('renewals-badge');
    if (!badge) return;
    badge.textContent = String(count);
    if (count) badge.classList.remove('hidden');
    else badge.classList.add('hidden');
  }
  function updateBadge(thresholds = limits) {
    showBadge(classifyRenewals(records, thresholds).counts.CRITICAL);
  }

  function render() {
    const { rows, counts } = classifyRenewals(records, limits);
    showBadge(counts.CRITICAL);
    for (const [key, value] of Object.entries({ total: rows.length, ...counts })) {
      const el = get('renewals-kpi-' + key.toLowerCase());
      if (el) el.textContent = String(value);
    }
    if (mode === 'list') table.render(rows);
    else calendar.render(rows);
  }

  async function load() {
    const request = ++revision;
    try {
      const [thresholds, rows] = await Promise.all([getRenewalThresholds(), getRenovaciones()]);
      if (request !== revision) return;
      limits = thresholds;
      records = rows;
    } catch (error) {
      if (request !== revision) return;
      console.error('Error al cargar las renovaciones:', error);
      showToast('No se pudieron cargar las renovaciones. Vuelve a abrir la sección.', 'error');
      records = [];
    }
    render();
  }
  const pending = new Set<number>();
  async function complete(id: number) {
    if (pending.has(id)) return;
    pending.add(id);
    try {
      const confirmed = await showConfirm(
        '¿Deseas marcar esta renovación como completada?\n\nEl contrato pasará al estado «Renovado».',
        'Marcar Renovado',
      );
      if (!confirmed) return;
      await marcarRenovacionCompletada(id);
      showToast('Contrato marcado como renovado.', 'success');
    } catch (error) {
      console.error('Error al completar la renovación:', error);
      showToast('No se pudo completar la renovación. Revisa su estado.', 'error');
    } finally {
      pending.delete(id);
    }
    await load();
  }

  async function compare(id: number) {
    const record = records.find(r => r.id === id);
    if (!record) return;
    get('nav-calculator')?.click();
    try {
      await prefillCalculatorForRenewal(record);
    } catch (error) {
      console.error('Error al precargar la renovación en el comparador:', error);
      showToast('No se pudo recuperar el suministro para comparar.', 'error');
    }
  }

  return { load, form, updateBadge };
}

import {
  UNKNOWN_COMPARISON_STATUS,
  isComparisonStatus,
  isContractStatus,
  type Comparativa,
} from '../../comparison_status.ts';
import { selectHistory, type HistoryFilters, type HistorySort } from './selection.ts';

const searches = ['client', 'cups'] as const;
const sorts = [
  ['date', 'fecha', 'Más reciente a más antigua', 'Más antigua a más reciente'],
  ['savings', 'ahorro anual', 'Mayor a menor ahorro', 'Menor a mayor ahorro'],
  ['commission', 'comisión', 'Mayor a menor comisión', 'Menor a mayor comisión'],
] as const;
const menuKeys = ['estado', 'contract', 'cobro'] as const;
type Menu = (typeof menuKeys)[number];
const labels: Record<Menu, Record<string, string>> = {
  estado: {
    ALL: 'Estado',
    Aceptada: 'Estado: Aceptadas',
    Rechazada: 'Estado: Rechazadas',
    'Pendiente de aceptación': 'Estado: Pendientes',
    [UNKNOWN_COMPARISON_STATUS]: 'Por revisar',
  },
  contract: { ALL: 'Contrato' },
  cobro: { ALL: 'Cobro Comisión', PENDIENTE: 'Cobro: 🟡 Pendientes', COBRADO: 'Cobro: ✅ Cobrados' },
};

export function createHistoryFilters(document: Document, window: Window, render: () => void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const container = document.querySelector('#section-history .table-container');
  const filters: HistoryFilters = { client: '', cups: '', type: 'ALL', estado: 'ALL', contract: 'ALL', cobro: 'ALL' };
  const sort: HistorySort = { column: 'date', direction: 'desc' };
  const headers = menuKeys
    .map(key => ({
      key,
      th: get(`th-history-${key}`),
      dropdown: get(`dropdown-history-${key}-filter`),
      arrow: get(`th-history-${key}-arrow`),
      caption: get(`th-history-${key}-label`),
    }))
    .filter((header): header is typeof header & { th: HTMLElement; dropdown: HTMLElement } =>
      Boolean(header.th && header.dropdown),
    );

  function closeMenus() {
    container?.classList.remove('has-open-dropdown');
    for (const { th, dropdown, arrow } of headers) {
      dropdown.style.display = 'none';
      th.classList.remove('open');
      if (arrow) arrow.style.transform = 'rotate(0deg)';
    }
  }
  function closeOnScroll() {
    document
      .querySelectorAll('.m3-custom-status-select, .m3-custom-contract-select')
      .forEach(cs => cs.classList.remove('open'));
    closeMenus();
  }
  for (const { key, th, dropdown, arrow, caption } of headers) {
    th.addEventListener('click', event => {
      if (dropdown.contains(event.target as Node | null)) return;
      const wasOpen = dropdown.style.display === 'block';
      closeMenus();
      if (wasOpen) return;
      dropdown.style.display = 'block';
      th.classList.add('open');
      container?.classList.add('has-open-dropdown');
      if (arrow) arrow.style.transform = 'rotate(180deg)';
    });
    const items = dropdown.querySelectorAll<HTMLElement>(`.history-${key}-filter-item`);
    items.forEach(item => {
      item.addEventListener('mouseenter', () => {
        item.style.backgroundColor = 'var(--color-surface-variant)';
      });
      item.addEventListener('mouseleave', () => {
        item.style.backgroundColor = 'transparent';
      });
      item.addEventListener('click', e => {
        e.stopPropagation();
        const value = item.getAttribute(`data-${key}`) || 'ALL';
        if (key === 'estado' && (value === 'ALL' || value === UNKNOWN_COMPARISON_STATUS || isComparisonStatus(value)))
          filters.estado = value;
        else if (key === 'contract' && (value === 'ALL' || isContractStatus(value))) filters.contract = value;
        else if (key === 'cobro' && (value === 'ALL' || value === 'PENDIENTE' || value === 'COBRADO'))
          filters.cobro = value;
        else return;
        items.forEach(el => {
          const check = el.querySelector<HTMLElement>(`.history-${key}-check`);
          if (check) check.style.display = el === item ? 'inline' : 'none';
          el.classList.toggle('active', el === item);
        });
        if (caption) caption.textContent = labels[key][value] ?? `Contrato: ${value}`;
        closeMenus();
        render();
      });
    });
  }
  document.addEventListener('click', e => {
    if (!headers.some(({ th }) => th.contains(e.target as Node | null))) closeMenus();
  });
  container?.addEventListener('scroll', closeOnScroll);
  window.addEventListener('scroll', closeOnScroll, true);

  for (const column of searches) {
    const input = get<HTMLInputElement>(`search-history-${column}`);
    const details = get<HTMLDetailsElement>(`history-${column}-search`);
    const clearButton = get<HTMLButtonElement>(`btn-clear-history-${column}`);
    if (!input || !details) continue;

    input.addEventListener('input', render);
    details.addEventListener('toggle', () => {
      if (details.open) input.focus();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        details.open = false;
        details.querySelector('summary')?.focus();
      }
    });
    clearButton?.addEventListener('click', () => {
      input.value = '';
      render();
      input.focus();
    });
  }
  const type = get<HTMLSelectElement>('filter-history-type');
  if (type) {
    type.value = filters.type;
    type.addEventListener('change', () => {
      const value = type.value;
      if (value !== 'LUZ' && value !== 'GAS' && value !== 'DUAL' && value !== 'ALL') return;
      filters.type = value;
      render();
    });
  }

  function updateSort() {
    for (const [column, label, descending, ascending] of sorts) {
      const direction = sort.column === column ? sort.direction : null;
      const th = document.getElementById(`th-history-${column}`);
      th?.setAttribute('aria-sort', direction ? (direction === 'desc' ? 'descending' : 'ascending') : 'none');
      const icon = document.getElementById(`th-history-${column}-sort-icon`);
      if (!icon) continue;
      icon.textContent = direction ? (direction === 'desc' ? '↓' : '↑') : '↕';
      icon.style.color = direction ? 'var(--color-primary)' : 'var(--color-on-surface-variant)';
      icon.style.fontWeight = direction ? 'bold' : 'normal';
      icon.title = direction
        ? `Orden: ${direction === 'desc' ? descending : ascending}`
        : `Haga clic para ordenar por ${label}`;
    }
  }
  for (const [column] of sorts) {
    const trigger = get(column === 'commission' ? 'btn-history-commission-sort' : `th-history-${column}`);
    trigger?.addEventListener('click', () => {
      sort.direction = sort.column === column && sort.direction === 'desc' ? 'asc' : 'desc';
      sort.column = column;
      updateSort();
      render();
    });
  }
  updateSort();

  function resetSearches() {
    closeMenus();
    for (const column of searches) {
      const input = get<HTMLInputElement>(`search-history-${column}`);
      const details = get<HTMLDetailsElement>(`history-${column}-search`);
      if (input) input.value = '';
      if (details) details.open = false;
    }
  }
  function select(rows: readonly Comparativa[]) {
    for (const column of searches) {
      const query = get<HTMLInputElement>(`search-history-${column}`)?.value.trim() || '';
      filters[column] = query;
      const details = get<HTMLDetailsElement>(`history-${column}-search`);
      const clearButton = get<HTMLButtonElement>(`btn-clear-history-${column}`);
      details?.classList.toggle('is-filtered', Boolean(query));
      const label = column === 'client' ? 'Cliente' : 'CUPS';
      details
        ?.querySelector('summary')
        ?.setAttribute('aria-label', query ? `${label}, búsqueda activa: ${query}` : `${label}, abrir búsqueda`);
      if (clearButton) clearButton.disabled = !query;
    }
    const active = Boolean(
      filters.client || filters.cups || filters.type !== 'ALL' || headers.some(({ key }) => filters[key] !== 'ALL'),
    );
    return { rows: selectHistory(rows, filters, sort), active };
  }
  return { resetSearches, select, hasContractFilter: () => filters.contract !== 'ALL' };
}

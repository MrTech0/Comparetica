import { renderRows, type RenewalRow, type RenewalActions } from './rows.ts';

const RENEWALS_PER_PAGE = 25;
export function createRenewalTable(document: Document, actions: RenewalActions, refresh: () => void) {
  let currentRenewalPage = 1;
  const get = (id: string) => document.getElementById(id);
  const search = get('search-renewals-input') as HTMLInputElement | null;
  const filter = get('filter-renewals-status') as HTMLSelectElement | null;

  function resetPage() {
    currentRenewalPage = 1;
    refresh();
  }
  search?.addEventListener('input', resetPage);
  filter?.addEventListener('change', resetPage);
  get('btn-prev-page-renewals')?.addEventListener('click', () => {
    currentRenewalPage--;
    refresh();
  });
  get('btn-next-page-renewals')?.addEventListener('click', () => {
    currentRenewalPage++;
    refresh();
  });

  function updateRenewalsPaginationUI(totalCount: number, totalPages: number, startIdx: number, endIdx: number) {
    const infoEl = document.getElementById('renewals-pagination-info');
    const indicatorEl = document.getElementById('renewals-page-indicator');
    const btnPrev = document.getElementById('btn-prev-page-renewals') as HTMLButtonElement | null;
    const btnNext = document.getElementById('btn-next-page-renewals') as HTMLButtonElement | null;

    if (infoEl) {
      if (totalCount === 0) {
        infoEl.textContent = 'Mostrando 0 - 0 de 0 renovaciones';
      } else {
        const displayStart = startIdx + 1;
        const displayEnd = Math.min(endIdx, totalCount);
        infoEl.textContent = `Mostrando ${displayStart.toLocaleString('es-ES')} - ${displayEnd.toLocaleString('es-ES')} de ${totalCount.toLocaleString('es-ES')} renovaciones`;
      }
    }

    if (indicatorEl) {
      indicatorEl.textContent = `Página ${currentRenewalPage} de ${totalPages}`;
    }

    if (btnPrev) {
      btnPrev.disabled = currentRenewalPage <= 1;
    }

    if (btnNext) {
      btnNext.disabled = currentRenewalPage >= totalPages;
    }
  }
  function render(rows: RenewalRow[]) {
    const tbody = get('renewals-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    const term = search?.value?.trim().toLowerCase() || '';
    const selected = filter?.value || 'ALL';
    const filtered = rows.filter(({ record, status }) => {
      if (selected !== 'ALL' && status !== selected) return false;
      return (
        !term ||
        [record.cliente_nombre, record.cliente_cif, record.cups].some(value => value?.toLowerCase().includes(term))
      );
    });
    const totalPages = Math.ceil(filtered.length / RENEWALS_PER_PAGE) || 1;
    currentRenewalPage = Math.max(1, Math.min(currentRenewalPage, totalPages));
    const start = (currentRenewalPage - 1) * RENEWALS_PER_PAGE;
    const end = start + RENEWALS_PER_PAGE;
    updateRenewalsPaginationUI(filtered.length, totalPages, start, end);
    if (!filtered.length) {
      tbody.innerHTML =
        '<tr><td colspan="8" style="text-align: center; padding: 24px;">No se encontraron renovaciones de contratos.</td></tr>';
      return;
    }
    renderRows(document, tbody, filtered.slice(start, end), actions);
  }
  return { render };
}

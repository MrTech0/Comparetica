import { calendarDay, type classifyRenewals } from './dates.ts';
import type { Renovacion } from '../../data/renewals.ts';

export type RenewalRow = ReturnType<typeof classifyRenewals<Renovacion>>['rows'][number];
export interface RenewalActions {
  complete(id: number): Promise<void>;
  compare(id: number): Promise<void>;
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(value: string | null) {
  const day = calendarDay(value);
  return day ? new Date(day).toLocaleDateString('es-ES', { timeZone: 'UTC' }) : '—';
}

const labels = {
  DONE: '✅ Renovado',
  CRITICAL: '🔴 Crítico',
  WARNING: '🟡 Próximo',
  RADAR: '🔵 En Radar',
  PENDING: 'Pendiente',
  CANCELLED: 'Cancelado',
  INVALID: 'Fecha inválida',
};

function statusBadge({ status, days }: RenewalRow) {
  const remaining = ['CRITICAL', 'WARNING', 'RADAR', 'PENDING'].includes(status) ? ` (${days}d)` : '';
  return `<span class="m3-badge renewal-status ${status.toLowerCase()}">${labels[status]}${remaining}</span>`;
}

function rowHtml(row: RenewalRow, compact: boolean) {
  const { record: ren, date, days, status } = row;
  const prefix = compact ? 'btn-day' : 'btn-action';
  const closed = status === 'DONE' || status === 'CANCELLED';
  const details = compact
    ? ''
    : `
      <td>
        <span style="display: block; font-size: 13px;">${escapeHtml(ren.comercializadora_actual || 'No especificada')}</span>
        <span style="font-size: 11px; color: var(--color-on-surface-variant);">${escapeHtml(ren.tarifa_actual || '')}</span>
      </td>
      <td style="font-size:12.5px;">${formatDate(ren.fecha_firma)}</td>
      <td style="font-size:12.5px;font-weight:600;">${formatDate(date)}</td>
      <td style="font-size:13px;font-weight:700;">${days === null ? '—' : days + ' días'}</td>`;
  const retailer = compact ? ' - ' + escapeHtml(ren.comercializadora_actual || 'No esp.') : '';
  const mark = closed
    ? ''
    : `
          <button type="button" class="m3-btn m3-btn-tonal m3-btn-sm ${prefix}-mark-done" data-ren-id="${ren.id}" title="Marcar como Renovado">
            <span>✅</span>
          </button>`;
  return `
      <td>
        <strong style="color: var(--color-on-surface); display: block;">${escapeHtml(ren.cliente_nombre || 'Cliente sin nombre')}</strong>
        <span style="font-size: 11px; color: var(--color-on-surface-variant);">${escapeHtml(ren.cliente_cif || '')}</span>
      </td>
      <td>
        <span style="font-weight: 600; font-size: 12px; display: block;">${escapeHtml(ren.tipo_energia || 'Luz')}${retailer}</span>
        <span style="font-size: 11px; color: var(--color-on-surface-variant); font-family: monospace;">${escapeHtml(ren.cups || '-')}</span>
      </td>
      ${details}
      <td>${statusBadge(row)}</td>
      <td style="text-align: right;">
        <div style="display: inline-flex; gap: 4px; align-items: center;">
          <button type="button" class="m3-btn m3-btn-sm ${prefix}-compare" data-ren-id="${ren.id}" title="Lanzar Comparativa de Renovación">
            <span>⚡ Comparar</span>
          </button>
          ${mark}
        </div>
      </td>
    `;
}

export function renderRows(
  document: Document,
  tbody: HTMLElement,
  rows: RenewalRow[],
  actions: RenewalActions,
  dialog: HTMLElement | null = null,
) {
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = rowHtml(row, Boolean(dialog));
    tbody.appendChild(tr);
  }
  const prefix = dialog ? '.btn-day' : '.btn-action';
  for (const [suffix, action] of [
    ['compare', actions.compare],
    ['mark-done', actions.complete],
  ] as const) {
    tbody.querySelectorAll(prefix + '-' + suffix).forEach(button => {
      button.addEventListener('click', () => {
        dialog?.classList.remove('active');
        return action(Number(button.getAttribute('data-ren-id')));
      });
    });
  }
}

import { escapeHtml } from '../../utils/forms.ts';
import type { HistoryActions } from './actions.ts';
import { type Comparativa, getComparisonStatusLock, canManageCommissionCollection } from '../../comparison_status.ts';
import { annualSavings, summarizeHistory } from './selection.ts';
import { createRowControls, contractClassFor, getStatusLockTitle, getCommissionControlTitle } from './controls.ts';

export function createHistoryTable(
  document: Document,
  actions: HistoryActions,
  pendingHistoryChanges: ReadonlySet<number>,
  showToast: typeof import('../../ui.ts').showToast,
) {
  const controls = createRowControls(document, actions, pendingHistoryChanges, showToast);
  const tbody = document.querySelector('#table-history tbody');
  const money = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function updateTotals(records: readonly Comparativa[]) {
    const notice = document.getElementById('history-retention-review');
    if (notice) {
      const needsReview = records.some(row => row.revisar_conservacion);
      if (notice.hidden && needsReview)
        showToast('Hay comparativas cuya conservación debe revisarse en Historial.', 'warning');
      notice.hidden = !needsReview;
    }
    const { total, accepted, pending, collected } = summarizeHistory(records);
    const fields = {
      total,
      aceptadas: accepted,
      pendientes: money.format(pending) + ' €',
      cobradas: money.format(collected) + ' €',
    };
    for (const [key, value] of Object.entries(fields)) {
      const el = document.getElementById('history-kpi-' + key);
      if (el) el.textContent = String(value);
    }
  }
  function showMessage(failed = false) {
    if (!tbody) return;
    controls.clear();
    tbody.innerHTML = failed
      ? '<tr><td colspan="10" class="text-error">Error al cargar el historial.</td></tr>'
      : '<tr><td colspan="10" class="text-muted">Cargando historial...</td></tr>';
  }
  function render({ rows, active }: { rows: Comparativa[]; active: boolean }) {
    if (!tbody) return;
    controls.clear();
    tbody.innerHTML = '';
    if (!rows.length) {
      tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-muted" style="text-align: center; padding: 32px 16px;">
          ${active ? 'No se encontraron comparativas con los filtros aplicados.' : 'No se han registrado comparativas aún.'}
        </td>
      </tr>
    `;
      return;
    }
    for (const c of rows) {
      const tr = createRow(c);
      controls.bind(tr, c);
      tbody.appendChild(tr);
    }
  }

  function createRow(c: Comparativa) {
    const dateStr =
      !c.fecha || !Number.isFinite(Date.parse(c.fecha))
        ? '—'
        : new Date(c.fecha).toLocaleString('es-ES', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });
    const totalAhorro = annualSavings(c);
    const currentEstado = c.estado;
    const statusLock = getComparisonStatusLock(c);

    let estadoClass = 'estado-pendiente';
    if (currentEstado === 'Aceptada') estadoClass = 'estado-aceptada';
    else if (currentEstado === 'Rechazada') estadoClass = 'estado-rechazada';
    else if (statusLock.reason === 'unknown') estadoClass = 'estado-revision';

    const isLocked = statusLock.locked || pendingHistoryChanges.has(c.id);
    const lockTitle = getStatusLockTitle(statusLock.reason || 'pending');

    const isAceptada = currentEstado === 'Aceptada';
    const deleteAttr =
      statusLock.reason === 'unknown'
        ? `disabled title="${lockTitle}"`
        : isAceptada
          ? 'style="opacity: 0.5;" title="Ver motivo de conservación"'
          : c.revisar_conservacion
            ? 'disabled title="Revise la conservación de esta comparativa antes de eliminarla"'
            : 'title="Eliminar del historial"';

    const isCobrado = c.estado_cobro === 'Cobrado';
    let cobroCellHtml;
    if (isAceptada) {
      const collectionDisabled = !canManageCommissionCollection(c) || pendingHistoryChanges.has(c.id);
      cobroCellHtml = `<td>
        <button type="button" class="status-select-trigger ${isCobrado ? 'estado-aceptada' : 'estado-pendiente'} btn-manage-cobro"
          data-id="${c.id}" title="${getCommissionControlTitle(c, pendingHistoryChanges)}" ${collectionDisabled ? 'disabled' : ''}>
          <span>${isCobrado ? '✅ Cobrado' : '🟡 Pendiente'}</span>
          <svg class="status-select-arrow" viewBox="0 0 24 24" ${collectionDisabled ? 'style="display: none;"' : ''} aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg>
        </button>
      </td>`;
    } else {
      cobroCellHtml = `<td><span class="text-muted" style="font-size: 12px; display: block; text-align: center;">—</span></td>`;
    }

    const currentContract = c.estado_contrato || 'Pendiente';
    const isContractSignedAndActive = currentContract === 'Firmado y Activado';
    const contractClass = contractClassFor(currentContract);
    let contractCellHtml;
    if (!isAceptada) {
      // 1. Si la comparativa no está aceptada, el contrato no debe ser clicable
      contractCellHtml = `
        <td>
          <div class="status-select-trigger ${contractClass}" style="cursor: not-allowed; opacity: 0.65;" title="El contrato solo es editable cuando la comparativa está aceptada.">
            <span>${escapeHtml(currentContract)}</span>
          </div>
        </td>
      `;
    } else if (isContractSignedAndActive) {
      // 2. Si el contrato ya está firmado y activado, no se permite cambiar a otro estado
      contractCellHtml = `
        <td>
          <div class="status-select-trigger ${contractClass}" style="cursor: default;" title="Contrato firmado y activado (bloqueado)">
            <span>✅ Firmado y Activado</span>
          </div>
        </td>
      `;
    } else {
      // 3. Comparativa aceptada y contrato pendiente / en trámite / scoring: editable
      contractCellHtml = `
        <td>
          <div class="m3-custom-contract-select" data-id="${c.id}">
            <div class="status-select-trigger ${contractClass}" style="cursor: pointer;">
              <span>${escapeHtml(currentContract)}</span>
              <svg class="status-select-arrow" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg>
            </div>
            <div class="status-select-options">
              <div class="status-select-option contrato-pendiente" data-value="Pendiente">Pendiente</div>
              <div class="status-select-option contrato-tramite" data-value="En trámite">En trámite</div>
              <div class="status-select-option contrato-firmado" data-value="Firmado y Activado">✅ Firmado y Activado</div>
              <div class="status-select-option contrato-scoring" data-value="Rechazado por Scoring">🚫 Rechazado por Scoring</div>
            </div>
          </div>
        </td>
      `;
    }

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${dateStr}${c.revisar_conservacion ? '<br><small>Revisar conservación</small>' : ''}</td>
      <td><strong>${escapeHtml(c.cliente_nombre)}</strong></td>
      <td><small class="text-muted">${escapeHtml(c.cliente_cups || '-')}</small></td>
      <td>
        <span class="m3-chip" style="font-size:11px; height:24px; padding:0 8px;">
          ${escapeHtml(c.tipo_energia ?? '—')}
        </span>
      </td>
      <td class="text-success">${money.format(totalAhorro)} €/año</td>
      <td>
        <div class="m3-custom-status-select ${isLocked ? 'disabled' : ''}" data-id="${c.id}" aria-disabled="${isLocked}" ${isLocked ? `title="${lockTitle}"` : ''}>
          <div class="status-select-trigger ${estadoClass}" style="${isLocked ? 'cursor: not-allowed; opacity: 0.75;' : ''}">
            <span>${escapeHtml(currentEstado)}</span>
            <svg class="status-select-arrow" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg>
          </div>
          <div class="status-select-options">
            <div class="status-select-option estado-pendiente" data-value="Pendiente de aceptación">Pendiente de aceptación</div>
            <div class="status-select-option estado-aceptada" data-value="Aceptada">Aceptada</div>
            <div class="status-select-option estado-rechazada" data-value="Rechazada">Rechazada</div>
          </div>
        </div>
      </td>
      ${contractCellHtml}
      <td class="private-value" style="font-weight: 600;">${(c.comision_total ?? 0).toFixed(2)} €</td>
      ${cobroCellHtml}
      <td style="text-align: right; white-space: nowrap;">
        <button class="m3-btn-icon btn-preview-history" data-id="${c.id}" title="Previsualizar Reporte PDF">
          <svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
        </button>
        <button class="m3-btn-icon btn-print-history" data-id="${c.id}" title="Guardar Reporte PDF">
          <svg viewBox="0 0 24 24"><path d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z"/></svg>
        </button>
        <button class="m3-btn-icon btn-email-history" data-id="${c.id}" title="Preparar borrador de correo" style="${!c.cliente_email ? 'opacity: 0.38; color: var(--color-outline);' : ''}">
          <svg viewBox="0 0 24 24"><path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
        </button>
        <button class="m3-btn-icon btn-delete-history" data-id="${c.id}" ${deleteAttr}>
          <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </button>
      </td>
    `;
    return tr;
  }
  return { showMessage, updateTotals, render, refreshContract: controls.refresh };
}

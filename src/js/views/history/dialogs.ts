import type { HistoryState } from './actions.ts';
import type { HistoryServices } from '../history.ts';
import { element } from '../../utils/forms.ts';
import { canManageCommissionCollection, type Comparativa } from '../../comparison_status.ts';

type DialogActions = Pick<HistoryState, 'pending' | 'find'> & {
  savePayment(c: Comparativa, date: string): Promise<boolean>;
  saveContract(c: Comparativa, value: 'Rechazado por Scoring', options: { reason: string }): Promise<boolean>;
  recompare: HistoryServices['relaunchComparisonForScoring'];
  showToast: HistoryServices['showToast'];
};
export function createHistoryDialogs(
  document: Document,
  { pending, find, savePayment, saveContract, recompare, showToast }: DialogActions,
) {
  function showLegalRetentionCompWarning() {
    return new Promise<void>(resolve => {
      const overlay = document.getElementById('dialog-legal-retention-comp-warn');
      const closeBtn = document.getElementById('dialog-legal-retention-comp-close');
      if (!overlay || !closeBtn) {
        resolve();
        return;
      }

      const closeHandler = () => {
        overlay.classList.remove('active');
        closeBtn.removeEventListener('click', closeHandler);
        resolve();
      };

      closeBtn.addEventListener('click', closeHandler);
      overlay.classList.add('active');
    });
  }
  function openScoring(c: Comparativa) {
    const dialog = document.getElementById('dialog-scoring-rejection');
    if (!dialog) return;

    const clientEl = document.getElementById('dialog-scoring-client');
    const idEl = document.getElementById('dialog-scoring-id') as HTMLInputElement | null;
    const reasonEl = document.getElementById('dialog-scoring-reason') as HTMLTextAreaElement | null;
    const closeX = document.getElementById('btn-close-scoring-dialog-x');
    const btnSaveOnly = document.getElementById('btn-scoring-save-only') as HTMLButtonElement | null;
    const btnRecompare = document.getElementById('btn-scoring-recompare') as HTMLButtonElement | null;

    if (clientEl) clientEl.textContent = c.cliente_nombre || 'Cliente';
    if (idEl) idEl.value = String(c.id);
    if (reasonEl) reasonEl.value = c.motivo_rechazo_scoring || '';

    const closeDialog = () => dialog.classList.remove('active');
    if (closeX) closeX.onclick = closeDialog;
    dialog.onclick = e => {
      if (e.target === dialog) closeDialog();
    };

    const submit = (recalculate: boolean) => async (e: Event) => {
      e.preventDefault();
      if (pending.has(c.id)) return;
      if (btnSaveOnly) btnSaveOnly.disabled = true;
      if (btnRecompare) btnRecompare.disabled = true;
      try {
        const saved = await saveContract(c, 'Rechazado por Scoring', { reason: reasonEl?.value.trim() || '' });
        if (!saved) {
          const row = find(c.id);
          if (row?.estado !== 'Aceptada' || row.estado_contrato === 'Firmado y Activado') closeDialog();
          return;
        }
        closeDialog();
        if (recalculate) await recompare(c);
        else showToast('Contrato marcado como Rechazado por Scoring.', 'info');
      } finally {
        if (btnSaveOnly) btnSaveOnly.disabled = false;
        if (btnRecompare) btnRecompare.disabled = false;
      }
    };
    if (btnSaveOnly) btnSaveOnly.onclick = submit(false);
    if (btnRecompare) btnRecompare.onclick = submit(true);
    dialog.classList.add('active');
  }

  function openPayment(c: Comparativa) {
    if (!canManageCommissionCollection(c) || pending.has(c.id) || !paymentDialog) return;
    const inputId = document.getElementById('dialog-cobro-id') as HTMLInputElement | null;
    const clientEl = document.getElementById('dialog-cobro-client');
    const amountEl = document.getElementById('dialog-cobro-amount');
    const badgeEl = document.getElementById('dialog-cobro-status-badge');
    const dateInput = document.getElementById('dialog-cobro-date') as HTMLInputElement | null;

    if (inputId) inputId.value = String(c.id);
    if (clientEl) clientEl.textContent = c.cliente_nombre || 'Cliente';
    if (amountEl)
      amountEl.textContent = `${(c.comision_total || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    if (badgeEl) {
      badgeEl.className = 'status-select-trigger estado-pendiente';
      badgeEl.innerHTML = '<span>🟡 Pendiente</span>';
    }
    if (dateInput) {
      if (c.fecha_cobro) {
        dateInput.value = c.fecha_cobro.substring(0, 10);
      } else {
        const now = new Date();
        dateInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      }
    }
    paymentDialog.classList.add('active');
  }
  const paymentDialog = document.getElementById('dialog-mark-cobro');
  const close = document.getElementById('btn-close-cobro-dialog-x');
  const form = document.getElementById('form-mark-cobro');
  if (paymentDialog && form) {
    const dismiss = () => paymentDialog.classList.remove('active');
    paymentDialog.onclick = e => {
      if (e.target === paymentDialog) dismiss();
    };
    if (close) close.onclick = dismiss;
    form.onsubmit = async e => {
      e.preventDefault();
      const id = Number(element<HTMLInputElement>('dialog-cobro-id', document).value);
      const date = element<HTMLInputElement>('dialog-cobro-date', document).value;
      const comparison = find(id);
      if (!comparison || !canManageCommissionCollection(comparison) || pending.has(id)) return;
      if (await savePayment(comparison, date)) dismiss();
    };
  }
  return { openScoring, openPayment, showLegalRetentionCompWarning };
}

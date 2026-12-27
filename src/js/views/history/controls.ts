import { child } from '../../utils/forms.ts';
import type { HistoryActions } from './actions.ts';
import {
  type BloqueoComparativa,
  type Comparativa,
  type EstadoContrato,
  isComparisonStatus,
  isContractStatus,
  getComparisonStatusLock,
  canManageCommissionCollection,
} from '../../comparison_status.ts';

type LockReason = NonNullable<BloqueoComparativa['reason']> | 'pending';

export function getStatusLockTitle(reason: LockReason) {
  if (reason === 'unknown')
    return 'Estado desconocido. La comparativa se conserva y no se puede modificar ni eliminar.';
  if (reason === 'contract') return 'El estado está bloqueado por el estado del contrato.';
  if (reason === 'pending') return 'Guardando el cambio. Espera un momento.';
  return 'El estado ya no se puede modificar al haber transcurrido los 5 segundos de margen.';
}

export function getCommissionControlTitle(c: Comparativa, pendingHistoryChanges: ReadonlySet<number>) {
  if (c.estado_cobro === 'Cobrado') {
    const date = c.fecha_cobro ? new Date(c.fecha_cobro).toLocaleDateString('es-ES') : '';
    return `${date ? `Cobrado el ${date}.` : 'Cobrado.'} El cobro es definitivo y no se puede modificar.`;
  }
  if (!canManageCommissionCollection(c))
    return 'El cobro solo se puede gestionar cuando el contrato está firmado y activado.';
  if (pendingHistoryChanges.has(c.id)) return getStatusLockTitle('pending');
  return 'Pendiente de cobro. Haz clic para registrar cobro.';
}

const contractClasses = {
  Pendiente: 'contrato-pendiente',
  'En trámite': 'contrato-tramite',
  'Firmado y Activado': 'contrato-firmado',
  'Rechazado por Scoring': 'contrato-scoring',
};

export function contractClassFor(value: EstadoContrato) {
  return contractClasses[value] ?? contractClasses.Pendiente;
}

export function createRowControls(
  document: Document,
  actions: HistoryActions,
  pendingHistoryChanges: ReadonlySet<number>,
  showToast: typeof import('../../ui.ts').showToast,
) {
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const refreshers = new Map<number, () => boolean>();

  function clear() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    refreshers.clear();
  }
  function stopTimer(id: number) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function syncCommissionControl(control: HTMLButtonElement | null, c: Comparativa) {
    if (!control) return;
    control.disabled = !canManageCommissionCollection(c) || pendingHistoryChanges.has(c.id);
    control.setAttribute('title', getCommissionControlTitle(c, pendingHistoryChanges));
    const arrow = control.querySelector<HTMLElement>('.status-select-arrow');
    if (arrow) arrow.style.display = control.disabled ? 'none' : '';
  }

  function bindMenu(select: HTMLElement, unavailable: () => boolean, choose: (value: string | null) => void) {
    child(select, '.status-select-trigger').addEventListener('click', e => {
      e.stopPropagation();
      if (unavailable()) return;
      document.querySelectorAll('.m3-custom-status-select, .m3-custom-contract-select').forEach(cs => {
        if (cs !== select) cs.classList.remove('open');
      });
      select.classList.toggle('open');
    });
    select.querySelectorAll('.status-select-option').forEach(option => {
      option.addEventListener('click', e => {
        e.stopPropagation();
        if (unavailable()) return;
        select.classList.remove('open');
        return choose(option.getAttribute('data-value'));
      });
    });
  }

  function bind(tr: HTMLTableRowElement, c: Comparativa) {
    const btnCobro = tr.querySelector<HTMLButtonElement>('.btn-manage-cobro');
    btnCobro?.addEventListener('click', () => actions.openPayment(c));
    child(tr, '.btn-preview-history').addEventListener('click', () => actions.reprint(c, true));
    child(tr, '.btn-print-history').addEventListener('click', () => actions.reprint(c, false));
    child(tr, '.btn-email-history').addEventListener('click', () => actions.draft(c));
    child(tr, '.btn-delete-history').addEventListener('click', () => actions.remove(c));
    const customSelect = child(tr, '.m3-custom-status-select');
    const trigger = child(customSelect, '.status-select-trigger');
    const lockStatus = (reason: LockReason) => {
      stopTimer(c.id);
      customSelect.classList.add('disabled');
      customSelect.classList.remove('open');
      customSelect.setAttribute('aria-disabled', 'true');
      customSelect.setAttribute('title', getStatusLockTitle(reason));
      trigger.style.cursor = 'not-allowed';
      trigger.style.opacity = '0.75';
    };
    const isStatusUnavailable = () => {
      const lock = getComparisonStatusLock(c);
      if (lock.locked || pendingHistoryChanges.has(c.id)) {
        lockStatus(lock.reason || 'pending');
        return true;
      }
      return false;
    };

    // Mantener el plazo original incluso si se recarga, filtra o actualiza la fila.
    const syncStatusLock = () => {
      const lock = getComparisonStatusLock(c);
      if (lock.locked || pendingHistoryChanges.has(c.id)) {
        lockStatus(lock.reason || 'pending');
        return;
      }
      stopTimer(c.id);
      customSelect.classList.remove('disabled');
      customSelect.setAttribute('aria-disabled', 'false');
      customSelect.setAttribute('title', '');
      trigger.style.cursor = '';
      trigger.style.opacity = '';
      if (lock.remainingMs === null) return;
      const timer = setTimeout(() => {
        lockStatus('elapsed');
        showToast(`El estado de la comparativa de ${c.cliente_nombre} ha quedado fijado de forma definitiva.`, 'info');
      }, lock.remainingMs);
      timers.set(c.id, timer);
    };
    syncStatusLock();
    bindMenu(customSelect, isStatusUnavailable, value => {
      if (!isComparisonStatus(value) || value === c.estado) return;
      lockStatus('pending');
      return actions.changeStatus(c, value);
    });
    const contractSelect = tr.querySelector<HTMLElement>('.m3-custom-contract-select');
    if (contractSelect) {
      bindMenu(
        contractSelect,
        () => pendingHistoryChanges.has(c.id) || c.estado_contrato === 'Firmado y Activado',
        (value): void | Promise<void> => {
          if (isContractStatus(value)) return actions.changeContract(c, value);
        },
      );
    }

    refreshers.set(c.id, () => {
      syncStatusLock();
      syncCommissionControl(btnCobro, c);
      // Si la vista se ha reconstruido durante el diálogo, restaurar el selector al cancelar.
      if (!contractSelect) return false;
      const value = c.estado_contrato || 'Pendiente';
      const signed = value === 'Firmado y Activado';
      const pending = pendingHistoryChanges.has(c.id);
      const contractTrigger = child(contractSelect, '.status-select-trigger');
      contractTrigger.classList.remove(...Object.values(contractClasses));
      contractTrigger.classList.add(contractClassFor(value));
      child(contractTrigger, 'span').textContent = signed ? '✅ Firmado y Activado' : value;
      contractTrigger.style.cursor = signed ? 'default' : pending ? 'wait' : 'pointer';
      contractSelect.classList.remove('open');
      contractSelect.setAttribute('aria-disabled', String(signed || pending));
      contractSelect.setAttribute(
        'title',
        signed ? 'Contrato firmado y activado (bloqueado)' : pending ? getStatusLockTitle('pending') : '',
      );
      const arrow = contractTrigger.querySelector<HTMLElement>('.status-select-arrow');
      if (arrow) arrow.style.display = signed ? 'none' : '';
      return true;
    });
  }
  return { bind, clear, refresh: (id: number) => refreshers.get(id)?.() };
}

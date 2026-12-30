import { tryReadComparison } from '../../domain/comparisons.ts';
import {
  isComparisonStatus,
  type Comparativa,
  type EstadoComparativa,
  type EstadoContrato,
} from '../../comparison_status.ts';
import type { HistoryServices } from '../history.ts';
import { message } from '../../utils/forms.ts';
import { createHistoryDialogs } from './dialogs.ts';
import { createReportActions } from './reports.ts';

export interface HistoryState {
  pending: Set<number>;
  find(id: number): Comparativa | undefined;
  reload(): Promise<void>;
  refreshContract(id: number): void | Promise<void>;
}
export type HistoryActions = ReturnType<typeof createHistoryActions>;

export function createHistoryActions(
  document: Document,
  window: Window,
  services: HistoryServices,
  { pending, find, reload, refreshContract }: HistoryState,
) {
  const { showToast } = services;
  async function available(c: Comparativa) {
    if (pending.has(c.id) || find(c.id) !== c) return false;
    try {
      await services.requireComparisonAccess(c);
      return find(c.id) === c && !pending.has(c.id);
    } catch {
      showToast('La comparativa ya no está disponible. Se actualizará el historial.', 'warning');
      await reload();
      return false;
    }
  }
  const dialogs = createHistoryDialogs(document, {
    pending,
    find,
    savePayment,
    saveContract,
    recompare: async c => (await available(c)) && services.relaunchComparisonForScoring(c),
    showToast,
  });

  async function remove(c: Comparativa) {
    if (pending.has(c.id) || !isComparisonStatus(c.estado)) return;
    if (c.estado === 'Aceptada') return dialogs.showLegalRetentionCompWarning();
    if (c.revisar_conservacion || !(await available(c))) return;
    if (
      !(await services.showConfirm(
        `¿Desea eliminar del historial la comparativa de ${c.cliente_nombre}?\nConfirme solo si ha comprobado que no hay obligaciones de conservación ni de bloqueo pendientes. Si tiene dudas, cancele.`,
        'Eliminar Comparativa',
      ))
    )
      return;
    if (pending.has(c.id)) return;
    pending.add(c.id);
    try {
      await services.deleteComparativa(c.id, c);
    } catch (error) {
      if (message(error) === 'COMPARISON_DELETE_LOCKED')
        showToast('La comparativa ya no se puede eliminar. Revisa el historial.', 'error');
      else showToast('No se pudo eliminar la comparativa.', 'error');
      console.error(error);
    } finally {
      pending.delete(c.id);
    }
    await reload();
  }

  async function changeStatus(c: Comparativa, value: EstadoComparativa) {
    if (pending.has(c.id)) return;
    pending.add(c.id);
    let updated = false;
    try {
      await services.updateComparativaEstado(c.id, value);
      showToast('Estado de la comparativa actualizado correctamente.', 'success');
      updated = true;
    } catch (error) {
      showToast(
        message(error) === 'COMPARISON_STATUS_LOCKED'
          ? 'El estado ya está bloqueado y no se puede modificar.'
          : 'Error al actualizar el estado.',
        'error',
      );
      console.error(error);
    } finally {
      pending.delete(c.id);
    }
    await reload();
    if (updated && document.getElementById('section-clients')?.classList.contains('active'))
      await services.loadClientsTable();
  }

  // Al cerrar un diálogo, la tabla puede haber recibido una copia más reciente del mismo registro.
  function setContract(c: Comparativa, value: EstadoContrato, reason: string) {
    const patch = { estado_contrato: value, motivo_rechazo_scoring: reason };
    Object.assign(c, patch);
    const current = find(c.id);
    if (current && current !== c) Object.assign(current, patch);
  }

  async function saveContract(c: Comparativa, value: EstadoContrato, { reason = '', cancelSignature = false } = {}) {
    if (pending.has(c.id)) return false;
    pending.add(c.id);
    refreshContract(c.id);
    let stale = false;
    try {
      if (cancelSignature) await services.cancelarFirmaPorRenovacion(c.id);
      else await services.updateComparativaContrato(c.id, value, reason);
      setContract(c, value, reason);
      return true;
    } catch (error) {
      console.error(error);
      stale = cancelSignature || message(error) === 'CONTRACT_STATUS_LOCKED';
      showToast(
        cancelSignature
          ? 'No se pudo devolver el contrato a «En trámite». Revisa su estado en el historial.'
          : stale
            ? 'El contrato ya no se puede modificar. Revisa el historial.'
            : 'Error al actualizar el estado del contrato.',
        'error',
      );
      return false;
    } finally {
      pending.delete(c.id);
      if (stale) await reload();
      else await refreshContract(c.id);
    }
  }

  async function changeContract(c: Comparativa, value: EstadoContrato) {
    if (value === 'Rechazado por Scoring') {
      if (await available(c)) dialogs.openScoring(c);
      return;
    }
    // La firma habilita el cobro antes de abrir la renovación.
    if (value === 'Firmado y Activado' && !tryReadComparison(c.datos_cliente_json)?.clientId) {
      showToast('No se puede firmar el contrato. Revisa el titular y los datos de la comparativa.', 'error');
      return;
    }
    if (!(await saveContract(c, value))) return;
    if (value === 'Firmado y Activado') {
      services.openNewRenewalDialogFromHistory(c, {
        onSaved: () => {
          showToast('Contrato firmado y activado. Renovación registrada.', 'success');
          refreshContract(c.id);
        },
        onCancelled: async () => {
          if (await saveContract(c, 'En trámite', { cancelSignature: true }))
            showToast("Renovación no guardada: el contrato ha vuelto a 'En trámite'.", 'info');
        },
      });
    } else showToast(`Estado de contrato actualizado a: ${value}`, 'success');
  }

  async function savePayment(c: Comparativa, date: string) {
    pending.add(c.id);
    try {
      await services.updateComparativaCobro(c.id, 'Cobrado', date);
      showToast('✅ Comisión marcada como COBRADA.', 'success');
    } catch (error) {
      const stale = message(error) === 'COMMISSION_COLLECTION_LOCKED';
      showToast(
        stale
          ? 'Solo se puede registrar un cobro pendiente con el contrato firmado y activado.'
          : 'Error al registrar el cobro.',
        'error',
      );
      console.error(error);
      if (!stale) return false;
    } finally {
      pending.delete(c.id);
    }
    await reload();
    return true;
  }

  return {
    remove,
    changeStatus,
    changeContract,
    openPayment: async (c: Comparativa) => {
      if (await available(c)) dialogs.openPayment(c);
    },
    ...createReportActions(window, services),
  };
}

import { element } from '../../utils/forms.ts';
import type { Comparativa } from '../../comparison_status.ts';
import type { RenovacionManual } from '../../data/renewals.ts';
import { addRenovacion, getPuntosSuministroByCliente, getRenewalThresholds } from '../../db.ts';
import { showToast } from '../../ui.ts';
import { normalizeCups, isValidSpanishCups } from '../../utils/validators.ts';
import { hasRegisteredSupply } from '../../domain/supplies.ts';
import { calendarDay, localDay, contractEnd, noticeDay } from './dates.ts';
import { createSupplySelection, type SupplyContext } from './supplies.ts';
import { createSuggestions } from './suggestions.ts';

interface Callbacks {
  onSaved?: () => void;
  onCancelled?: () => void;
}

export function createRenewalForm(document: Document, refreshRenewals: () => Promise<void>) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => element<T>(id, document);
  const dialog = get('dialog-renewal-form');
  const form = get<HTMLFormElement>('form-renewal-manual');
  const add = get<HTMLButtonElement>('btn-open-add-renewal');
  const close = get<HTMLButtonElement>('btn-cancel-renewal-manual');
  const submit = get<HTMLButtonElement>('btn-save-renewal-manual');
  const field = <T extends HTMLElement = HTMLInputElement>(key: string) => get<T>('manual-ren-' + key);
  const company = field('comercializadora');
  const tariff = field('tarifa');
  const start = field('date-start');
  const duration = field('duration');
  const end = field('date-end');
  const supplies = createSupplySelection(document, () => suggestions.hideTariffs());
  const suggestions = createSuggestions(document, supplies);
  let callbacks: Callbacks | null = null;
  let writing = false;

  function updateEnd() {
    end.value = contractEnd(start.value, Number(duration.value));
  }
  start.oninput = start.onchange = duration.oninput = duration.onchange = updateEnd;

  function open(history = false) {
    if (writing || !dialog) return false;
    form.reset();
    callbacks = null;
    suggestions.clear();
    supplies.reset();
    field('client-id').value = '';
    for (const input of [company, tariff]) {
      input.value = '';
      input.readOnly = history;
      input.disabled = history;
      input.title = history ? 'Dato fijado según la comparativa firmada y activada.' : '';
    }
    start.value = localDay();
    duration.value = '12';
    updateEnd();
    dialog.classList.add('active');
    return true;
  }

  async function openFromHistory(record: Comparativa, handlers: Callbacks | null = null) {
    if (!record || !open(true)) return;
    callbacks = handlers;
    try {
      const offer = await supplies.fromHistory(record);
      if (!offer) return;
      company.value = offer.retailer;
      tariff.value = offer.tariff;
      duration.focus();
      duration.select();
    } catch (error) {
      console.error('Error al precargar la comparativa en la renovación:', error);
      showToast('No se pudieron cargar los datos de la comparativa. Revisa la ficha del cliente.', 'error');
    }
  }

  function dismiss() {
    dialog.classList.remove('active');
    supplies.clear();
    suggestions.clear();
    const handlers = callbacks;
    callbacks = null;
    return handlers;
  }

  function cancel() {
    if (writing) return;
    return dismiss()?.onCancelled?.();
  }
  function read(context: SupplyContext): Omit<RenovacionManual, 'fecha_aviso_personalizada'> | undefined {
    const cliente_id = Number(field('client-id').value);
    if (!cliente_id) {
      showToast('Selecciona un cliente existente en las sugerencias.', 'error');
      return;
    }
    const tipo_energia = field<HTMLSelectElement>('tipo').value;
    const cups = normalizeCups(field<HTMLSelectElement>('cups').value);
    if (
      (tipo_energia !== 'Luz' && tipo_energia !== 'Gas') ||
      !context.ready ||
      context.clientId !== cliente_id ||
      !isValidSpanishCups(cups) ||
      (context.locked && (cups !== context.fixedCups || tipo_energia !== context.fixedEnergy))
    ) {
      showToast('Selecciona un suministro registrado del cliente y comprueba su CUPS.', 'error');
      return;
    }
    const duracion_meses = Number(duration.value);
    if (!Number.isInteger(duracion_meses) || duracion_meses < 1 || duracion_meses > 99) {
      showToast('La duración debe ser un número entero entre 1 y 99 meses.', 'error');
      return;
    }
    const fecha_firma = calendarDay(start.value);
    const fecha_vencimiento = calendarDay(end.value);
    if (!fecha_firma || !fecha_vencimiento || fecha_vencimiento < fecha_firma) {
      showToast('Revisa las fechas. El vencimiento no puede ser anterior a la firma.', 'error');
      return;
    }
    return {
      cliente_id,
      tipo_energia,
      cups,
      comercializadora_actual: company.value.trim(),
      tarifa_actual: tariff.value.trim(),
      fecha_firma,
      duracion_meses,
      fecha_vencimiento,
      notas: field<HTMLTextAreaElement>('notes').value.trim(),
    };
  }
  function setWriting(active: boolean) {
    writing = active;
    submit.disabled = active;
    close.disabled = active;
    form.inert = active;
  }
  async function save() {
    const context = supplies.current();
    if (!context || context.saving || writing) return;
    const data = read(context);
    if (!data) return;
    context.saving = true;
    try {
      const points = await getPuntosSuministroByCliente(data.cliente_id);
      if (context !== supplies.current()) return;
      if (!hasRegisteredSupply(points, data.cups, data.tipo_energia)) {
        showToast(
          'El CUPS seleccionado no corresponde a este cliente y tipo de suministro. Revisa sus puntos registrados.',
          'error',
        );
        return;
      }
      const thresholds = await getRenewalThresholds();
      if (context !== supplies.current()) return;
      // Tras iniciar la escritura ya no se puede cancelar la firma ni enviar otra alta.
      setWriting(true);
      try {
        await addRenovacion({
          ...data,
          fecha_aviso_personalizada: noticeDay(data.fecha_vencimiento, thresholds.warning),
        });
      } finally {
        setWriting(false);
      }
    } catch (error) {
      console.error('Error al guardar renovación manual:', error);
      showToast('Error al guardar la renovación de contrato.', 'error');
      return;
    } finally {
      context.saving = false;
    }
    const handlers = dismiss();
    showToast('Renovación de contrato registrada con éxito.', 'success');
    await refreshRenewals();
    await handlers?.onSaved?.();
  }

  add.onclick = e => {
    e.preventDefault();
    open();
  };
  close.onclick = e => {
    e.preventDefault();
    return cancel();
  };
  dialog.onclick = e => {
    if (e.target === dialog) return cancel();
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dialog.classList.contains('active')) cancel();
  });
  form.onsubmit = e => {
    e.preventDefault();
    return save();
  };
  return { open, openFromHistory, cancel };
}

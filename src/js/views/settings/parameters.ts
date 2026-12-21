import { saveRenewalThresholds, saveClientInactivityParams } from '../../db.ts';
import { readInactivitySettings, readRenewalSettings } from '../../data/settings.ts';
import { renewalThresholds } from '../../domain/settings.ts';
import { showToast } from '../../ui.ts';
import { refreshRenewals } from '../renewals.ts';
import { optionalInput } from './contact.ts';

const ids = {
  critical: 'settings-renewal-critical-days',
  warning: 'settings-renewal-warning-days',
  radar: 'settings-renewal-radar-days',
  mesesNuevo: 'settings-client-inactive-new-months',
  diasVencimiento: 'settings-client-inactive-expiry-days',
};
type Field = keyof typeof ids;

function parameterGroup<K extends Field>(
  name: string,
  keys: K[],
  read: () => Promise<Record<K, number> | null>,
  save: (values: Record<K, number>) => Promise<unknown>,
  options: { success: string; valid?: (values: Record<K, number>) => boolean; afterSave?: () => Promise<void> },
) {
  const button = document.getElementById('btn-save-' + name + '-params') as HTMLButtonElement | null;
  const errorPanel = document.getElementById(name + '-params-error');
  const fields = keys.map(key => ({ key, input: optionalInput(ids[key]) }));
  const edited = new Set<K>();
  let request = 0;
  let loaded = false;
  let saving = false;
  if (button) button.disabled = true;
  for (const { key, input } of fields) input?.addEventListener('input', () => edited.add(key));

  async function load() {
    // Al volver a la pestaña durante una escritura, SQLite aún puede devolver el valor anterior.
    if (saving) return;
    const current = ++request;
    loaded = false;
    if (button) button.disabled = true;
    if (errorPanel) errorPanel.hidden = true;
    try {
      const values = await read();
      if (current !== request) return;
      if (!values) throw new Error('Configuración ilegible.');
      for (const { key, input } of fields) {
        if (input && !edited.has(key)) input.value = String(values[key]);
      }
      loaded = true;
      if (button) button.disabled = false;
      return values;
    } catch (error) {
      if (current !== request) return;
      console.error('Error al leer los parámetros de ' + name, error);
      if (errorPanel) errorPanel.hidden = false;
      return undefined;
    }
  }

  document.getElementById('btn-retry-' + name + '-params')?.addEventListener('click', load);
  button?.addEventListener('click', async () => {
    if (!loaded || saving) return;
    const values = {} as Record<K, number>;
    for (const { key, input } of fields) {
      if (!input?.value || !input.reportValidity() || !Number.isInteger(input.valueAsNumber)) {
        showToast('Revisa los plazos. Todos los campos requieren números enteros válidos.', 'error');
        return;
      }
      values[key] = input.valueAsNumber;
    }
    if (options.valid && !options.valid(values)) {
      showToast('Revisa los plazos de renovación. Deben ir de menor a mayor.', 'error');
      return;
    }
    saving = true;
    button.disabled = true;
    try {
      await save(values);
      for (const { key, input } of fields) {
        if (input?.valueAsNumber === values[key]) edited.delete(key);
      }
      showToast(
        edited.size ? 'Se guardaron los valores enviados. Tienes cambios posteriores sin guardar.' : options.success,
        'success',
      );
    } catch (error) {
      console.error('Error al guardar los parámetros.', error);
      showToast('No se pudieron guardar los parámetros. Vuelve a intentarlo.', 'error');
      return;
    } finally {
      saving = false;
      button.disabled = false;
    }
    await options.afterSave?.();
  });
  return load;
}

function createGroups() {
  const renewals = parameterGroup(
    'renewal',
    ['critical', 'warning', 'radar'],
    readRenewalSettings,
    saveRenewalThresholds,
    {
      valid: values => renewalThresholds.validate(values),
      success: 'Parámetros y umbrales de renovación guardados con éxito.',
      afterSave: refreshRenewals,
    },
  );
  const inactivity = parameterGroup(
    'client-inactivity',
    ['mesesNuevo', 'diasVencimiento'],
    async () => (await readInactivitySettings()).params,
    saveClientInactivityParams,
    {
      success: 'Parámetros de inactividad de clientes guardados con éxito.',
    },
  );
  return { renewals, inactivity };
}

const editors = new WeakMap<Document, ReturnType<typeof createGroups>>();
export function setupParameters() {
  let editor = editors.get(document);
  if (!editor) {
    editor = createGroups();
    editors.set(document, editor);
  }
  return editor;
}

export async function loadParameters() {
  const { renewals, inactivity } = setupParameters();
  const [thresholds, inactivityParams] = await Promise.all([renewals(), inactivity()]);
  return { thresholds, inactivityParams };
}

import {
  getClientInactivityParams,
  getRenewalThresholds,
  saveRenewalThresholds,
  saveClientInactivityParams,
} from '../../db.ts';
import { defaultThresholds } from '../../data/settings.ts';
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
export async function loadParameters() {
  const thresholds = await getRenewalThresholds().catch((error: unknown) => {
    console.error('Error al leer los umbrales de renovación.', error);
    return defaultThresholds;
  });
  const inactivityParams = await getClientInactivityParams().catch((error: unknown) => {
    console.error('Error al leer los plazos de inactividad.', error);
    return { mesesNuevo: 3, diasVencimiento: 30 };
  });
  const values = { ...thresholds, ...inactivityParams };
  for (const key of Object.keys(ids) as Field[]) {
    const field = optionalInput(ids[key]);
    if (field) field.value = String(values[key]);
  }
  return { thresholds, inactivityParams };
}
function daysOrMonths(key: Field) {
  const field = optionalInput(ids[key]);
  if (!field || !field.value || !field.reportValidity() || !Number.isInteger(field.valueAsNumber)) return null;
  return field.valueAsNumber;
}
function bind(id: string, save: () => Promise<void>) {
  const button = document.getElementById(id) as HTMLButtonElement | null;
  button?.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      await save();
    } catch (error) {
      console.error('Error al guardar los parámetros.', error);
      showToast('No se pudieron guardar los parámetros.', 'error');
    } finally {
      button.disabled = false;
    }
  });
}
export function setupParameters() {
  bind('btn-save-renewal-params', async () => {
    const critical = daysOrMonths('critical'),
      warning = daysOrMonths('warning'),
      radar = daysOrMonths('radar');
    if (critical == null || warning == null || radar == null || critical > warning || warning > radar) {
      showToast('Revisa los plazos de renovación. Deben ir de menor a mayor.', 'error');
      return;
    }
    await saveRenewalThresholds({ critical, warning, radar });
    showToast('Parámetros y umbrales de renovación guardados con éxito.', 'success');
    await refreshRenewals();
  });
  bind('btn-save-client-inactivity-params', async () => {
    const mesesNuevo = daysOrMonths('mesesNuevo'),
      diasVencimiento = daysOrMonths('diasVencimiento');
    if (mesesNuevo == null || diasVencimiento == null) {
      showToast('Revisa los plazos de inactividad de los clientes.', 'error');
      return;
    }
    await saveClientInactivityParams({ mesesNuevo, diasVencimiento });
    showToast('Parámetros de inactividad de clientes guardados con éxito.', 'success');
  });
}

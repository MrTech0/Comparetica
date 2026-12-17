import { addTarifaGas, addTarifaLuz, updateTarifaGas, updateTarifaLuz } from '../../db.js';
import { formatPriceDecimals } from '../../calculator.ts';
import {
  powerKeys,
  energyKeys,
  isLightType,
  isGasType,
  type TarifaGas,
  type TarifaLuz,
  type EntradaLuz,
  type EntradaGas,
} from '../../domain/tariffs.ts';
import { element, input, onSave, message } from '../../utils/forms.ts';
import { showToast } from '../../ui.js';
import { readTiers, showTiers, setupTiers } from './tiers.ts';

type Kind = 'light' | 'gas';
const label = { light: 'Luz', gas: 'Gas' };
const dialog = (kind: Kind) => element('dialog-' + kind);
const form = (kind: Kind) => element<HTMLFormElement>('dialog-' + kind + '-form');
const field = (kind: Kind, key: string) =>
  element<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('dialog-' + kind + '-' + key);
const price = (key: string) => input('dialog-light-' + key);

function togglePeriods() {
  const six = field('light', 'tariff-type').value === '3.0TD';
  for (const kind of ['pot', 'ene']) {
    element('dialog-light-30td-' + kind + '-row').style.display = six ? 'grid' : 'none';
    for (let i = kind === 'pot' ? 3 : 4; i <= 6; i++) {
      const target = price('p' + i + '-' + kind);
      target.required = six;
      if (!six) target.value = '';
    }
  }
}

export function openTariff(kind: Kind, t?: TarifaLuz | TarifaGas) {
  if (form(kind).inert) return;
  form(kind).reset();
  if (!field(kind, 'com').value) {
    showToast('Cree una comercializadora antes de registrar una tarifa.', 'warning');
    return;
  }
  element('dialog-' + kind + '-title').innerText = (t ? 'Editar' : 'Registrar') + ' Tarifa ' + label[kind];
  field(kind, 'id').value = t ? String(t.id) : '';
  if (t) field(kind, 'com').value = String(t.comercializadora_id);
  field(kind, 'name').value = t?.nombre ?? '';
  field(kind, 'notes').value = t?.notas ?? '';
  field(kind, 'tariff-type').value = t?.tipo_tarifa ?? (kind === 'light' ? '2.0TD' : 'RL.1');
  if (t && 'potencia_p1' in t) {
    powerKeys.forEach((key, i) => {
      price('p' + (i + 1) + '-pot').value = formatPriceDecimals((t[key] ?? 0) / 365);
    });
    energyKeys.forEach((key, i) => {
      price('p' + (i + 1) + '-ene').value = formatPriceDecimals(t[key]);
    });
    price('excedente').value = formatPriceDecimals(t.excedente);
  } else if (t) {
    field('gas', 'fixed').value = formatPriceDecimals(t.termino_fijo);
    field('gas', 'var').value = formatPriceDecimals(t.termino_variable);
  }
  if (kind === 'light') togglePeriods();
  try {
    showTiers(kind === 'light' ? 'light-tramos-consumo' : 'gas-tramos-consumo', t?.comision_tramos_consumo ?? null);
    if (kind === 'light')
      showTiers('light-tramos-potencia', t && 'potencia_p1' in t ? t.comision_tramos_potencia : null);
  } catch (error) {
    showToast('No se pueden editar los tramos guardados. ' + message(error), 'error');
    return;
  }
  dialog(kind).classList.add('active');
}

function common(kind: Kind) {
  const comercializadora_id = Number(field(kind, 'com').value);
  if (!Number.isSafeInteger(comercializadora_id) || comercializadora_id <= 0)
    throw new Error('Selecciona una comercializadora.');
  const nombre = field(kind, 'name').value.trim();
  if (!nombre) throw new Error('El nombre de la tarifa es obligatorio.');
  return {
    comercializadora_id,
    nombre,
    notas: field(kind, 'notes').value.trim(),
    comision_tramos_consumo: readTiers(kind === 'light' ? 'light-tramos-consumo' : 'gas-tramos-consumo'),
  };
}
function amount(value: string) {
  const n = Number(value);
  if (!value.trim() || !Number.isFinite(n) || n < 0) throw new Error('Revisa los precios de la tarifa.');
  return n;
}
function lightData(): EntradaLuz {
  const tipo_tarifa = field('light', 'tariff-type').value;
  if (!isLightType(tipo_tarifa)) throw new Error('Tipo de tarifa de luz desconocido.');
  // El formulario trabaja en €/kW/día y el catálogo en €/kW/año.
  const power = (i: number) => (tipo_tarifa === '2.0TD' && i > 2 ? 0 : amount(price('p' + i + '-pot').value) * 365);
  const energy = (i: number) => (tipo_tarifa === '2.0TD' && i > 3 ? 0 : amount(price('p' + i + '-ene').value));
  return {
    ...common('light'),
    tipo_tarifa,
    potencia_p1: power(1),
    potencia_p2: power(2),
    potencia_p3: power(3),
    potencia_p4: power(4),
    potencia_p5: power(5),
    potencia_p6: power(6),
    energia_p1: energy(1),
    energia_p2: energy(2),
    energia_p3: energy(3),
    energia_p4: energy(4),
    energia_p5: energy(5),
    energia_p6: energy(6),
    excedente: amount(price('excedente').value || '0'),
    comision_tramos_potencia: readTiers('light-tramos-potencia'),
  };
}
function gasData(): EntradaGas {
  const tipo_tarifa = field('gas', 'tariff-type').value;
  if (!isGasType(tipo_tarifa)) throw new Error('Tipo de tarifa de gas desconocido.');
  return {
    ...common('gas'),
    tipo_tarifa,
    termino_fijo: amount(field('gas', 'fixed').value),
    termino_variable: amount(field('gas', 'var').value),
  };
}

export function setupForms(reload: Record<Kind, () => Promise<void>>) {
  setupTiers();
  field('light', 'tariff-type').addEventListener('change', togglePeriods);
  for (const kind of ['light', 'gas'] as const) {
    element('open-' + kind + '-dialog-btn').addEventListener('click', () => openTariff(kind));
    element('dialog-' + kind + '-close').addEventListener('click', () => dialog(kind).classList.remove('active'));
    onSave(form(kind), async () => {
      try {
        const id = field(kind, 'id').value;
        if (kind === 'light') {
          const data = lightData();
          if (id) await updateTarifaLuz(Number(id), data);
          else await addTarifaLuz(data);
        } else {
          const data = gasData();
          if (id) await updateTarifaGas(Number(id), data);
          else await addTarifaGas(data);
        }
        dialog(kind).classList.remove('active');
        await reload[kind]();
      } catch (error) {
        const reason = message(error);
        showToast(
          /unique/i.test(reason)
            ? 'Ya existe una tarifa con ese nombre para la comercializadora.'
            : 'No se pudo guardar la tarifa. ' + reason,
          'error',
        );
      }
    });
  }
}

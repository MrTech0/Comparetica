import { element } from '../../utils/forms.ts';
import { isLightType, isGasType } from '../../domain/tariffs.ts';
import type { TipoEnergia } from '../../domain/supplies.ts';
import type { SavedComparison } from '../../domain/comparisons.ts';

type Control = HTMLInputElement | HTMLSelectElement;
// Las mismas claves se usan al leer la factura, guardarla en el historial y volver a abrirla.
const common = { dias: 'days', alquiler: 'meter', iva: 'vat', otherConcepts: 'other-concepts' };
const gasFields = {
  ...common,
  consumo: 'consumption',
  impuestoHidrocarburos: 'tax',
  fixedPrice: 'fixed-price',
  variablePrice: 'var-price',
};
const lightFields = {
  ...common,
  impuestoElectrico: 'tax',
  bonoSocialFinanciacion: 'bono-social-financiacion',
  reactivePenalties: 'reactive-penalties',
  p1Pot: 'p1-pot',
  p1PotPrice: 'p1-pot-price',
  p1Cons: 'p1-cons',
  p1EnePrice: 'p1-ene-price',
  p2Pot: 'p2-pot',
  p2PotPrice: 'p2-pot-price',
  p2Cons: 'p2-cons',
  p2EnePrice: 'p2-ene-price',
  p3Cons: 'p3-cons',
  p3EnePrice: 'p3-ene-price',
};
const extraFields = {
  p3Pot: 'p3-pot',
  p3PotPrice: 'p3-pot-price',
  p4Pot: 'p4-pot',
  p4PotPrice: 'p4-pot-price',
  p4Cons: 'p4-cons',
  p4EnePrice: 'p4-ene-price',
  p5Pot: 'p5-pot',
  p5PotPrice: 'p5-pot-price',
  p5Cons: 'p5-cons',
  p5EnePrice: 'p5-ene-price',
  p6Pot: 'p6-pot',
  p6PotPrice: 'p6-pot-price',
  p6Cons: 'p6-cons',
  p6EnePrice: 'p6-ene-price',
};

const surplusFields = { excedenteCons: 'excedente-cons', excedentePrice: 'excedente-price' };
const fieldsFor = (energy: TipoEnergia, tariffType: unknown) =>
  energy === 'GAS' ? gasFields : tariffType === '3.0TD' ? { ...lightFields, ...extraFields } : lightFields;
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function createBillForm(document: Document) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => element<T>(id, document);
  const control = (energy: TipoEnergia, suffix: string) =>
    get<Control>('calc-' + (energy === 'LUZ' ? 'light' : 'gas') + '-' + suffix);
  const form = get<HTMLFormElement>('calc-form');
  const energySelect = get<HTMLSelectElement>('calc-energy-type');
  const lightTariff = get<HTMLSelectElement>('calc-light-tariff-type');
  const surplus = get<HTMLInputElement>('calc-light-has-excedente');
  const light = get('calc-light-block');
  const gas = get('calc-gas-block');
  const controls = (block: HTMLElement) =>
    Array.from(block.querySelectorAll<Control>('input, select'), input => ({
      input,
      mandatory: input.hasAttribute('required'),
    }));
  const lightControls = controls(light);
  const gasControls = controls(gas);

  function syncControl(input: Control, active: boolean, mandatory: boolean) {
    // Ocultar un campo no impide que el navegador valide su mínimo o sus decimales.
    input.disabled = !active;
    if (active && mandatory) input.setAttribute('required', 'required');
    else input.removeAttribute('required');
  }

  function syncFields() {
    const isLight = energySelect.value === 'LUZ';
    const isGas = energySelect.value === 'GAS';
    const six = lightTariff.value === '3.0TD';
    light.style.display = isLight ? 'block' : 'none';
    gas.style.display = isGas ? 'block' : 'none';
    for (const { input, mandatory } of lightControls) syncControl(input, isLight, mandatory);
    for (const { input, mandatory } of gasControls) syncControl(input, isGas, mandatory);
    for (const suffix of ['pot-row', 'cons-row', 'pot-price-row', 'ene-price-row']) {
      get('calc-light-30td-' + suffix).style.display = six ? 'grid' : 'none';
    }
    for (const suffix of Object.values(extraFields)) {
      syncControl(control('LUZ', suffix), isLight && six, !suffix.endsWith('-price'));
    }
    get('calc-light-excedente-group').style.display = surplus.checked ? 'grid' : 'none';
    for (const suffix of Object.values(surplusFields)) {
      syncControl(control('LUZ', suffix), isLight && surplus.checked, true);
    }
  }

  function readFields<K extends string>(energy: TipoEnergia, fields: Record<K, string>) {
    // Cada clave del mapa de controles aporta exactamente un valor numérico.
    const values = {} as Record<K, number>;
    for (const key in fields) values[key] = Number.parseFloat(control(energy, fields[key]).value || '0');
    return values;
  }
  function readGas() {
    const tariffType = control('GAS', 'tariff-type').value;
    if (!isGasType(tariffType)) throw new Error('Tarifa de gas desconocida.');
    return { tariffType, ...readFields('GAS', gasFields) };
  }
  function readLight() {
    const tariffType = lightTariff.value;
    if (!isLightType(tariffType)) throw new Error('Tarifa de luz desconocida.');
    const input = {
      ...readFields('LUZ', lightFields),
      bonoSocialPct: 0,
      hasExcedente: surplus.checked,
      ...(surplus.checked ? readFields('LUZ', surplusFields) : { excedenteCons: 0, excedentePrice: 0 }),
    };
    return tariffType === '3.0TD'
      ? { tariffType, ...input, ...readFields('LUZ', extraFields) }
      : { tariffType, ...input };
  }

  function clearBills() {
    for (const energy of ['LUZ', 'GAS'] as const) {
      const fields = energy === 'LUZ' ? { ...lightFields, ...extraFields, ...surplusFields } : gasFields;
      for (const suffix of Object.values(fields)) {
        const field = control(energy, suffix);
        field.value = 'defaultValue' in field ? field.defaultValue : '';
      }
      control(energy, 'tariff-type').value = energy === 'LUZ' ? '2.0TD' : 'RL.1';
      control(energy, 'vat').value = '21';
    }
    surplus.checked = false;
    syncFields();
  }

  function restore(energy: TipoEnergia, data: SavedComparison | null) {
    if (!data) return false;
    const isLight = energy === 'LUZ';
    const saved = isLight ? data?.lightInput : data?.gasInput;
    if (!saved || typeof saved !== 'object') return false;
    const input: Record<string, unknown> = { ...saved };
    const tariffType =
      input.tariffType ??
      data.proposedTariffSnapshot?.tipo_tarifa ??
      (isLight ? (input.p3Pot != null ? '3.0TD' : '2.0TD') : null);
    const validType = isLight ? isLightType(tariffType) : isGasType(tariffType);
    if (validType && typeof tariffType === 'string') control(energy, 'tariff-type').value = tariffType;
    const fields = fieldsFor(energy, tariffType);
    const detail = isLight ? data.currentLightCostDetail : data.currentGasCostDetail;
    recoverUnitPrices(energy, input, detail?.period);
    let complete = validType && isAmount(input.dias) && input.dias > 0;
    for (const [key, suffix] of Object.entries(fields)) {
      const value = input[key];
      if (isAmount(value)) control(energy, suffix).value = String(value);
      else if (key !== 'otherConcepts' && key !== 'reactivePenalties') complete = false;
    }
    if (isLight) {
      surplus.checked = Boolean(input.hasExcedente || input.excedenteCons || input.excedentePrice);
      if (surplus.checked) {
        for (const [key, suffix] of Object.entries(surplusFields)) {
          if (isAmount(input[key])) control(energy, suffix).value = String(input[key]);
          else complete = false;
        }
      }
    }
    syncFields();
    return complete;
  }

  energySelect.addEventListener('change', syncFields);
  lightTariff.addEventListener('change', () => {
    if (lightTariff.value !== '3.0TD') {
      for (const suffix of Object.values(extraFields)) control('LUZ', suffix).value = '';
    }
    syncFields();
  });
  surplus.addEventListener('change', () => {
    if (!surplus.checked) for (const suffix of Object.values(surplusFields)) control('LUZ', suffix).value = '';
    syncFields();
  });

  return { form, readLight, readGas, clearBills, restore, syncFields };
}

// Antes de 7.1 solo se guardaban los importes del periodo. No usar aquí los precios de la oferta propuesta.
function recoverUnitPrices(energy: TipoEnergia, input: Record<string, unknown>, period?: Record<string, unknown>) {
  if (!period) return;
  function recover(field: string, amount: unknown, quantity: unknown) {
    if (input[field] != null || !isAmount(amount) || !isAmount(quantity)) return;
    if (quantity > 0) input[field] = Number((amount / quantity).toFixed(10));
  }
  if (energy === 'GAS') {
    recover('fixedPrice', period.fijo, (Number(input.dias) * 12) / 365);
    recover('variablePrice', period.variable, input.consumo);
  } else {
    for (let p = 1; p <= 6; p++) {
      recover('p' + p + 'PotPrice', period['potenciaP' + p], Number(input['p' + p + 'Pot']) * Number(input.dias));
      recover('p' + p + 'EnePrice', period['energiaP' + p], input['p' + p + 'Cons']);
    }
  }
}

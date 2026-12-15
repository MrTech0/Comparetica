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
};
const extraFields = {};
for (let p = 1; p <= 6; p++) {
  const power = p <= 2 ? lightFields : extraFields;
  const energy = p <= 3 ? lightFields : extraFields;
  power['p' + p + 'Pot'] = 'p' + p + '-pot';
  power['p' + p + 'PotPrice'] = 'p' + p + '-pot-price';
  energy['p' + p + 'Cons'] = 'p' + p + '-cons';
  energy['p' + p + 'EnePrice'] = 'p' + p + '-ene-price';
}

const surplusFields = { excedenteCons: 'excedente-cons', excedentePrice: 'excedente-price' };
const fieldsFor = (energy, tariffType) =>
  energy === 'GAS' ? gasFields : tariffType === '3.0TD' ? { ...lightFields, ...extraFields } : lightFields;
const isAmount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function createBillForm(document) {
  const get = id => document.getElementById(id);
  const control = (energy, suffix) => get('calc-' + (energy === 'LUZ' ? 'light' : 'gas') + '-' + suffix);
  const form = get('calc-form');
  const energySelect = get('calc-energy-type');
  const lightTariff = get('calc-light-tariff-type');
  const surplus = get('calc-light-has-excedente');
  const light = get('calc-light-block');
  const gas = get('calc-gas-block');
  const controls = block =>
    Array.from(block.querySelectorAll('input, select'), input => ({
      input,
      mandatory: input.hasAttribute('required'),
    }));
  const lightControls = controls(light);
  const gasControls = controls(gas);

  function syncControl(input, active, mandatory) {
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

  function read(energy) {
    const tariffType = control(energy, 'tariff-type').value;
    const input = { tariffType };
    for (const [key, suffix] of Object.entries(fieldsFor(energy, tariffType))) {
      const field = control(energy, suffix);
      input[key] = Number.parseFloat(field.value || '0');
    }
    if (energy === 'LUZ') {
      input.bonoSocialPct = 0;
      input.hasExcedente = surplus.checked;
      for (const [key, suffix] of Object.entries(surplusFields)) {
        input[key] = surplus.checked ? Number.parseFloat(control(energy, suffix).value || '0') : 0;
      }
    }
    return input;
  }

  function clearBills() {
    for (const energy of ['LUZ', 'GAS']) {
      const fields = energy === 'LUZ' ? { ...lightFields, ...extraFields, ...surplusFields } : gasFields;
      for (const suffix of Object.values(fields)) {
        const field = control(energy, suffix);
        field.value = field.defaultValue ?? '';
      }
      control(energy, 'tariff-type').value = energy === 'LUZ' ? '2.0TD' : 'RL.1';
      control(energy, 'vat').value = '21';
    }
    surplus.checked = false;
    syncFields();
  }

  function restore(energy, data) {
    const isLight = energy === 'LUZ';
    const saved = isLight ? data?.lightInput : data?.gasInput;
    if (!saved || typeof saved !== 'object') return false;
    const input = { ...saved };
    const tariffType =
      input.tariffType ??
      data.proposedTariffSnapshot?.tipo_tarifa ??
      (isLight ? (input.p3Pot != null ? '3.0TD' : '2.0TD') : null);
    const validType = isLight ? ['2.0TD', '3.0TD'].includes(tariffType) : /^RL\.[1-6]$/.test(tariffType);
    if (validType) control(energy, 'tariff-type').value = tariffType;
    const fields = fieldsFor(energy, tariffType);
    const detail = isLight ? data.currentLightCostDetail : data.currentGasCostDetail;
    recoverUnitPrices(energy, input, detail?.period);
    let complete = validType && isAmount(input.dias) && input.dias > 0;
    for (const [key, suffix] of Object.entries(fields)) {
      const value = input[key];
      if (isAmount(value)) control(energy, suffix).value = value;
      else if (key !== 'otherConcepts' && key !== 'reactivePenalties') complete = false;
    }
    if (isLight) {
      surplus.checked = Boolean(input.hasExcedente || input.excedenteCons || input.excedentePrice);
      if (surplus.checked) {
        for (const [key, suffix] of Object.entries(surplusFields)) {
          if (isAmount(input[key])) control(energy, suffix).value = input[key];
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

  return { form, read, clearBills, restore, syncFields };
}

// Antes de 7.1 solo se guardaban los importes del periodo. No usar aquí los precios de la oferta propuesta.
function recoverUnitPrices(energy, input, period) {
  if (!period) return;
  function recover(field, amount, quantity) {
    if (input[field] != null || !isAmount(amount) || !isAmount(quantity)) return;
    if (quantity > 0) input[field] = Number((amount / quantity).toFixed(10));
  }
  if (energy === 'GAS') {
    recover('fixedPrice', period.fijo, (input.dias * 12) / 365);
    recover('variablePrice', period.variable, input.consumo);
  } else {
    for (let p = 1; p <= 6; p++) {
      recover('p' + p + 'PotPrice', period['potenciaP' + p], input['p' + p + 'Pot'] * input.dias);
      recover('p' + p + 'EnePrice', period['energiaP' + p], input['p' + p + 'Cons']);
    }
  }
}

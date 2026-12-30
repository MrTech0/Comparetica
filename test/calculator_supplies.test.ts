import { connectSqlite } from '../test-support/sqlite.ts';
import { getClienteResumenPorId, getClientesForSelect } from '../src/js/db.ts';
import { elementsById } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import { createCalculatorView, type CalculatorServices } from '../src/js/views/calculator_view.ts';
import type { Comparativa } from '../src/js/comparison_status.ts';
import { readComparison, type SavedComparison } from '../src/js/domain/comparisons.ts';
import type { TarifaGas, TarifaLuz } from '../src/js/domain/tariffs.ts';
import type { Branding } from '../src/js/pdf/model.ts';
const customers: Awaited<ReturnType<CalculatorServices['getClientesForSelect']>> = [
  { id: 1, nombre_empresa: 'Veeam', cif: 'B12345678', estado: 'activo', cups: null },
  { id: 2, nombre_empresa: 'Solo Luz', cif: 'B22222222', estado: 'activo', cups: null },
  { id: 3, nombre_empresa: 'Solo Gas', cif: 'B33333333', estado: 'activo', cups: null },
  { id: 4, nombre_empresa: 'Sin puntos', cif: 'B44444444', estado: 'activo', cups: null },
];
const points = [
  { id: 1, cliente_id: 1, tipo_energia: 'LUZ', cups: 'ES0021000000000000AB', direccion_alias: 'Central' },
  { id: 2, cliente_id: 1, tipo_energia: 'LUZ', cups: 'ES0021000000000001CD', direccion_alias: 'Almacén' },
  { id: 3, cliente_id: 1, tipo_energia: 'GAS', cups: 'ES0031000000000000AB', direccion_alias: 'Central' },
  { id: 4, cliente_id: 1, tipo_energia: 'GAS', cups: 'ES0031000000000001CD', direccion_alias: 'Almacén' },
  { id: 5, cliente_id: 2, tipo_energia: 'LUZ', cups: 'ES0021000000000002EF', direccion_alias: 'Oficina' },
  { id: 6, cliente_id: 3, tipo_energia: 'GAS', cups: 'ES0031000000000002EF', direccion_alias: 'Oficina' },
];

type Listener = (event: { target: Control; preventDefault(): void; key?: string }) => void | Promise<void>;
class Control {
  private listeners = new Map<string, Listener[]>();
  private queries = elementsById(() => new Control());
  tagName: string;
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
  }
  children: Control[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  id = '';
  private _html = '';
  declare reportValidity: () => boolean;
  value = '';
  checked = false;
  disabled = false;
  className = '';
  title = '';
  _text = '';
  attributes: Record<string, string> = {};
  private classes = new Set<string>();
  classList = {
    add: (...values: string[]) => values.forEach(v => this.classes.add(v)),
    remove: (...values: string[]) => values.forEach(v => this.classes.delete(v)),
    contains: (value: string) => this.classes.has(value),
    toggle: (value: string, force?: boolean) => {
      if (force ?? !this.classes.has(value)) this.classes.add(value);
      else this.classes.delete(value);
    },
  };
  get textContent(): string {
    return this._text + this.children.map(child => child.textContent).join('');
  }
  set textContent(value: string) {
    this._text = String(value);
    this.children = [];
  }
  get innerHTML() {
    return this._html || '';
  }
  set innerHTML(value: string) {
    this._html = value;
    this._text = '';
    this.children = [];
  }
  get options() {
    return this.children;
  }
  appendChild(child: Control) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...children: Control[]) {
    this.children = children;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = String(value);
  }
  hasAttribute(name: string) {
    return Object.hasOwn(this.attributes, name);
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  async fire(type: string, extra: { key?: string } | Event = {}) {
    await Promise.all((this.listeners.get(type) || []).map(fn => fn({ ...extra, target: this, preventDefault() {} })));
  }
  dispatchEvent(event: Event) {
    void this.fire(event.type, event);
    return true;
  }
  click() {
    return this.fire('click');
  }
  focus() {}
  scrollIntoView() {}
  contains(target: Control): boolean {
    return target === this || this.children.some(child => child.contains(target));
  }
  querySelectorAll(selector: string) {
    return selector === '.m3-autocomplete-item' ? this.children : [];
  }
  querySelector(selector: string): Control {
    return this.queries(selector);
  }
}
const element = (tag?: string) => new Control(tag);
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
type SaveArgs = Parameters<CalculatorServices['addComparativa']>;
type Toast = { message: string; type: Parameters<CalculatorServices['showToast']>[1] };
type HistoryRecord = Omit<Partial<Comparativa>, 'datos_cliente_json'> & {
  datos_cliente_json?: string | SavedComparison;
};
type Services = {
  addComparativa: (...args: SaveArgs) => Promise<unknown>;
  generatePDFReport?: CalculatorServices['generatePDFReport'];
  getCompanySnapshot: () => Promise<Branding>;
  getClientesForSelect: CalculatorServices['getClientesForSelect'];
  getClienteResumenPorId: CalculatorServices['getClienteResumenPorId'];
  getPuntosSuministroByCliente: (id: number) => Promise<typeof points>;
  getComparativas: () => Promise<HistoryRecord[]>;
  getTarifasLuz: () => Promise<Partial<TarifaLuz>[]>;
  getTarifasGas: () => Promise<Partial<TarifaGas>[]>;
  showToast: CalculatorServices['showToast'];
  notifySaved: () => void;
};
function mount(overrides: Partial<Services> = {}) {
  const byId = elementsById(element);
  const toasts: Toast[] = [],
    saved: SaveArgs[] = [];
  const get = (id: string) => {
    const node = byId(id);
    node.id = id;
    return node;
  };
  const consumptionTiers = JSON.stringify([
    { tipo: 'hasta', hasta: 3650, comision: 15 },
    { tipo: 'desde', desde: 3650, comision: 25 },
  ]);
  const light: Partial<TarifaLuz> = {
    id: 10,
    tipo_tarifa: '2.0TD',
    nombre: 'Plan Luz',
    comercializadora_nombre: 'Demo',
    potencia_p1: 30,
    potencia_p2: 10,
    energia_p1: 0.1,
    energia_p2: 0.1,
    energia_p3: 0.1,
    comision_tramos_consumo: consumptionTiers,
    comision_tramos_potencia: JSON.stringify([{ tipo: 'desde', desde: 4.6, comision: 40 }]),
  };
  const gas: Partial<TarifaGas> = {
    id: 11,
    tipo_tarifa: 'RL.1',
    nombre: 'Plan Gas',
    comercializadora_nombre: 'Demo',
    termino_fijo: 9,
    termino_variable: 0.05,
    comision_tramos_consumo: consumptionTiers,
  };
  const document = {
    getElementById: (id: string) => (id.startsWith('custom-select-for-') ? null : get(id)),
    createElement: element,
    addEventListener() {},
  };
  const services: Services = {
    addComparativa: async (...args) => saved.push(args),
    notifySaved() {},
    getClientesForSelect: async () => customers,
    getClienteResumenPorId: async id =>
      (await services.getClientesForSelect('all', false)).find(c => c.id === id) ?? null,
    getPuntosSuministroByCliente: async id => points.filter(point => point.cliente_id === id),
    getComparativas: async () => [],
    getTarifasLuz: async () => [light],
    getTarifasGas: async () => [gas],
    getCompanySnapshot: async () => ({ config: {}, logo: null }),
    showToast: (message, type) => toasts.push({ message, type }),
    ...overrides,
  };
  for (const type of ['light', 'gas']) {
    const block = html
      .slice(html.indexOf(`id="calc-${type}-block"`))
      .split(type === 'light' ? '<!-- Bloque de Gas -->' : '<!-- Consentimiento')[0];
    const fields = [...block.matchAll(/<(input|select)\b[^>]*id="(calc-(?:light|gas)-[^"]+)"[^>]*>/g)]
      .filter(match => match[2].startsWith(`calc-${type}-`))
      .map(match => {
        const node = get(match[2]);
        node.tagName = match[1].toUpperCase();
        if (/\brequired\b/.test(match[0])) node.setAttribute('required', '');
        return node;
      });
    get(`calc-${type}-block`).querySelectorAll = selector =>
      selector === 'input, select' ? fields : fields.filter(node => node.hasAttribute('required'));
  }
  get('calc-light-tariff-type').value = '2.0TD';
  get('calc-energy-type').value = 'LUZ';
  get('calc-form').reportValidity = () => true;
  const calculator = createCalculatorView(document as unknown as Document, services as CalculatorServices);
  const type = async (value: string) => {
    get('calc-client-name').value = value;
    await get('calc-client-name').fire('input');
    await settle();
  };
  const choose = async (name: string) => {
    await type(name);
    await get('clients-autocomplete-list').children[0].click();
    await settle();
  };
  const changeEnergy = async (value: string) => {
    get('calc-energy-type').value = value;
    await get('calc-energy-type').fire('change');
  };
  const options = (id: string) =>
    get(id)
      .children.filter(option => option.value)
      .map(option => option.value);
  const fillBill = () => {
    get('calc-client-consent').checked = true;
    const values = {
      'calc-light-days': 30,
      'calc-light-p1-pot': 4.6,
      'calc-light-p2-pot': 4.6,
      'calc-light-p1-cons': 100,
      'calc-light-p2-cons': 100,
      'calc-light-p3-cons': 100,
      'calc-light-meter': 0.8,
      'calc-light-tax': 5.11269632,
      'calc-light-vat': 21,
      'calc-light-p1-pot-price': 0.1,
      'calc-light-p2-pot-price': 0.04,
      'calc-light-p1-ene-price': 0.2,
      'calc-light-p2-ene-price': 0.18,
      'calc-light-p3-ene-price': 0.15,
      'calc-gas-days': 30,
      'calc-gas-consumption': 300,
      'calc-gas-meter': 0.6,
      'calc-gas-tax': 0.00234,
      'calc-gas-vat': 21,
      'calc-gas-fixed-price': 10,
      'calc-gas-var-price': 0.08,
      'calc-gas-tariff-type': 'RL.1',
    };
    for (const [id, value] of Object.entries(values)) get(id).value = String(value);
  };
  return {
    get,
    prefill: calculator.prefill,
    type,
    choose,
    changeEnergy,
    options,
    toasts,
    saved,
    fillBill,
    relaunch: (record: HistoryRecord) => calculator.relaunch(record as Comparativa),
    submit: () => get('calc-form').fire('submit'),
  };
}

test('customer autocomplete has one suggestion per client and searches only name or CIF', async () => {
  const f = mount();
  await f.type('Veeam');
  assert.equal(f.get('clients-autocomplete-list').children.length, 1);
  assert.doesNotMatch(f.get('clients-autocomplete-list').textContent, /ES00|Central|Almacén/);
  await f.type('B12345678');
  assert.equal(f.get('clients-autocomplete-list').children.length, 1);
  await f.type('ES0021');
  assert.equal(f.get('clients-autocomplete-list').children.length, 0);
});

test('mixed customers can change energy and choose only its registered CUPS', async () => {
  const f = mount();
  await f.choose('Veeam');
  assert.equal(f.get('calc-energy-type').disabled, false);
  await f.changeEnergy('LUZ');
  assert.deepEqual(
    f.options('calc-client-cups'),
    points.slice(0, 2).map(point => point.cups),
  );
  f.get('calc-client-cups').value = points[1].cups;
  await f.changeEnergy('GAS');
  assert.deepEqual(
    f.options('calc-client-cups'),
    points.slice(2, 4).map(point => point.cups),
  );
  assert.equal(f.get('calc-client-cups').value, '');
  assert.equal(f.get('calc-client-cups').disabled, false);
  assert.equal(f.get('calc-light-block').style.display, 'none');
  assert.equal(f.get('calc-gas-block').style.display, 'block');
});

test('los campos ocultos quedan fuera de la validación y se recuperan al cambiar de suministro', async () => {
  const f = mount();
  await f.choose('Veeam');
  const meter = f.get('calc-gas-meter');
  const power = f.get('calc-light-p1-pot');
  const sixth = f.get('calc-light-p6-ene-price');
  const surplus = f.get('calc-light-has-excedente');
  assert.equal(meter.disabled, true);
  assert.equal(power.disabled, false);
  assert.equal(sixth.disabled, true);
  assert.equal(f.get('calc-light-excedente-price').disabled, true);
  const tariff = f.get('calc-light-tariff-type');
  tariff.value = '3.0TD';
  await tariff.fire('change');
  surplus.checked = true;
  await surplus.fire('change');
  assert.equal(sixth.disabled, false);
  assert.equal(f.get('calc-light-excedente-price').disabled, false);
  await f.changeEnergy('GAS');
  assert.equal(power.disabled, true);
  assert.equal(sixth.disabled, true);
  assert.equal(f.get('calc-light-excedente-price').disabled, true);
  assert.equal(meter.disabled, false);
  meter.value = '-1';
  await f.changeEnergy('LUZ');
  assert.equal(meter.disabled, true);
  assert.equal(sixth.disabled, false);
  assert.equal(f.get('calc-light-excedente-price').disabled, false);
  await f.changeEnergy('GAS');
  assert.equal(meter.disabled, false);
  assert.equal(meter.value, '-1');
});

test('changing the supply preserves required field validation for the visible bill', async () => {
  const f = mount();
  await f.choose('Veeam');
  assert.ok(Object.hasOwn(f.get('calc-light-tariff-type').attributes, 'required'));
  await f.changeEnergy('GAS');
  assert.equal(Object.hasOwn(f.get('calc-light-tariff-type').attributes, 'required'), false);
  assert.ok(Object.hasOwn(f.get('calc-gas-tariff-type').attributes, 'required'));
  await f.changeEnergy('LUZ');
  assert.ok(Object.hasOwn(f.get('calc-light-tariff-type').attributes, 'required'));
  assert.equal(Object.hasOwn(f.get('calc-gas-tariff-type').attributes, 'required'), false);
});

for (const [name, index] of [
  ['Solo Luz', 4],
  ['Solo Gas', 5],
] as const) {
  test(`${name}: the only energy and CUPS are selected automatically and locked`, async () => {
    const f = mount();
    await f.choose(name);
    assert.equal(f.get('calc-energy-type').value, points[index].tipo_energia);
    assert.equal(f.get('calc-energy-type').disabled, true);
    assert.equal(f.get('calc-client-cups').value, points[index].cups);
    assert.equal(f.get('calc-client-cups').disabled, true);
  });
}

test('one energy with multiple points locks the energy but keeps the CUPS selectable', async () => {
  const f = mount({ getPuntosSuministroByCliente: async () => points.slice(0, 2) });
  await f.choose('Veeam');
  assert.equal(f.get('calc-energy-type').value, 'LUZ');
  assert.equal(f.get('calc-energy-type').disabled, true);
  assert.equal(f.get('calc-client-cups').disabled, false);
  assert.deepEqual(
    f.options('calc-client-cups'),
    points.slice(0, 2).map(point => point.cups),
  );
});

test('editing the customer immediately clears its energy and CUPS; no points directs to the client record', async () => {
  const f = mount();
  await f.choose('Solo Gas');
  await f.type('Vee');
  assert.equal(f.get('calc-client-cups').value, '');
  assert.equal(f.get('calc-energy-type').disabled, true);
  await f.choose('Sin puntos');
  assert.deepEqual(f.options('calc-client-cups'), []);
  assert.equal(f.get('calc-client-cups').disabled, true);
  assert.match(f.get('calc-supply-help').textContent, /ficha/i);
});

test('late customer and supply responses cannot repopulate a cleared or different selection', async () => {
  const request = Promise.withResolvers<typeof points>();
  const f = mount({
    getPuntosSuministroByCliente: id =>
      id === 1 ? request.promise : Promise.resolve(points.filter(p => p.cliente_id === id)),
  });
  await f.type('Veeam');
  const selecting = f.get('clients-autocomplete-list').children[0].click();
  await settle();
  await f.choose('Solo Gas');
  request.resolve(points.slice(0, 4));
  await selecting;
  assert.equal(f.get('calc-client-name').value, 'Solo Gas');
  assert.equal(f.get('calc-client-cups').value, points[5].cups);

  const clientsRequest = Promise.withResolvers<typeof customers>();
  const late = mount({ getClientesForSelect: () => clientsRequest.promise });
  const typing = late.type('Veeam');
  await settle();
  await late.get('calc-form').fire('reset');
  clientsRequest.resolve(customers);
  await typing;
  assert.equal(late.get('clients-autocomplete-list').children.length, 0);
  assert.equal(late.get('calc-client-cups').value, '');
});

test('reset clears the selected registered point and closes customer suggestions', async () => {
  const f = mount();
  await f.choose('Solo Gas');
  await f.get('calc-client-name').fire('focus');
  await settle();
  await f.get('calc-form').fire('reset');
  assert.equal(f.get('calc-client-cups').value, '');
  assert.equal(f.get('calc-client-cups').disabled, true);
  assert.equal(f.get('calc-energy-type').value, '');
  assert.equal(f.get('clients-autocomplete-list').children.length, 0);
});

test('renewal prefill selects the exact registered point and its matching history', async () => {
  const f = mount({
    getComparativas: async () => [
      {
        cliente_nombre: 'Veeam',
        cliente_cups: points[0].cups,
        datos_cliente_json: { clientId: 1, lightInput: { p1Cons: 999 } },
      },
      {
        cliente_nombre: 'Veeam',
        cliente_cups: points[1].cups,
        datos_cliente_json: { clientId: 1, lightInput: { p1Cons: 123 } },
      },
    ],
  });
  await f.prefill({
    cliente_id: 1,
    cliente_nombre: 'Veeam',
    cups: points[1].cups,
    tipo_energia: 'Luz',
  });
  assert.deepEqual(
    f.options('calc-client-cups'),
    points.slice(0, 2).map(point => point.cups),
  );
  assert.equal(f.get('calc-client-cups').value, points[1].cups);
  assert.equal(f.get('calc-energy-type').disabled, false);
  assert.equal(f.get('calc-light-p1-cons').value, '123');
});

test('prefill cannot inject an unregistered CUPS or automatically relaunch a missing supply', async () => {
  const f = mount();
  f.get('calc-form-container').style.display = 'none';
  const missing: HistoryRecord = {
    cliente_nombre: 'Solo Gas',
    datos_cliente_json: '{"clientId":3}',
    cliente_cups: 'ES0031000000000009ZZ',
    tipo_energia: 'GAS',
  };
  await f.relaunch(missing);
  assert.equal(f.get('calc-client-cups').value, '');
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  assert.match(f.toasts.at(-1)?.message ?? '', /registrado/i);
  assert.equal(f.get('calc-form-container').style.display, 'block');
});

test('customer suggestions retain keyboard selection and Escape closes them', async () => {
  const f = mount();
  await f.type('Solo');
  await f.get('calc-client-name').fire('keydown', { key: 'ArrowDown' });
  assert.equal(f.get('calc-client-name').attributes['aria-activedescendant'], 'calc-client-option-0');
  await f.get('calc-client-name').fire('keydown', { key: 'Enter' });
  await settle();
  assert.equal(f.get('calc-client-name').value, 'Solo Luz');
  assert.equal(f.get('calc-client-cups').value, points[4].cups);
  await f.get('calc-client-name').fire('focus');
  await f.get('calc-client-name').fire('keydown', { key: 'Escape' });
  assert.equal(f.get('clients-autocomplete-list').children.length, 0);
});

test('a late renewal history response cannot overwrite a newly selected customer', async () => {
  const history = Promise.withResolvers<HistoryRecord[]>();
  const f = mount({ getComparativas: () => history.promise });
  const prefill = f.prefill({
    cliente_id: 1,
    cliente_nombre: 'Veeam',
    cups: points[1].cups,
    tipo_energia: 'LUZ',
  });
  await settle();
  await f.choose('Solo Gas');
  history.resolve([{ cliente_cups: points[1].cups, datos_cliente_json: { lightInput: { p1Cons: 999 } } }]);
  await prefill;
  assert.equal(f.get('calc-client-cups').value, points[5].cups);
  assert.equal(f.get('calc-light-p1-cons').value, '');
  assert.equal(
    f.toasts.some(toast => toast.type === 'success'),
    false,
  );
});

test('changing customer during submission cannot finish a comparison for the previous point', async () => {
  const check = Promise.withResolvers<typeof points>();
  let readCount = 0;
  const f = mount({
    getPuntosSuministroByCliente: async id =>
      ++readCount === 2 ? check.promise : points.filter(point => point.cliente_id === id),
  });
  await f.choose('Solo Luz');
  f.fillBill();
  const submitting = f.submit();
  await settle();
  await f.choose('Solo Gas');
  check.resolve([points[4]]);
  await submitting;
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  assert.equal(f.get('calc-client-cups').value, points[5].cups);
});

test('submission rejects a CUPS of another energy or a point removed from the client record', async () => {
  let removed = false;
  const f = mount({
    getPuntosSuministroByCliente: async id => (removed ? [] : points.filter(p => p.cliente_id === id)),
  });
  await f.choose('Solo Gas');
  f.fillBill();
  f.get('calc-client-cups').value = points[0].cups;
  await f.submit();
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  assert.match(f.toasts.at(-1)?.message ?? '', /registrado|suministro/i);
  f.get('calc-client-cups').value = points[5].cups;
  removed = true;
  await f.submit();
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
});

// Con 300 kWh en 30 días el consumo anual coincide con el límite de 3.650 kWh.
for (const [name, energy, index, current, proposed, savings, commission] of [
  ['Solo Luz', 'LUZ', 4, 1130.8816582953095, 710.0304637174612, 420.85119457784833, 40],
  ['Solo Gas', 'GAS', 5, 517.6876100000001, 370.67261, 147.01500000000004, 25],
] as const) {
  test(`registered ${energy} selection still calculates current costs and proposals`, async () => {
    const f = mount();
    await f.choose(name);
    f.fillBill();
    await f.submit();
    const light = energy === 'LUZ';
    const list = f.get(light ? 'results-light-list' : 'results-gas-list');
    await list.children[0].querySelector('.btn-save-comparison').click();
    const [client, cups, type, snapshot, lightId, lightSavings, gasId, gasSavings, resolved] = f.saved[0];
    const serialized = JSON.stringify(snapshot);
    assert.deepEqual(readComparison(serialized), JSON.parse(serialized));
    assert.equal(client, name);
    assert.equal(cups, points[index].cups);
    assert.equal(type, energy);
    assert.equal(light ? lightId : gasId, light ? 10 : 11);
    assert.equal(light ? snapshot.currentLightCost : snapshot.currentGasCost, current);
    assert.equal(snapshot.proposedCostDetail?.annual?.total, proposed);
    assert.equal(light ? lightSavings : gasSavings, savings);
    assert.equal(resolved, commission);
    const proposal = snapshot.proposedTariffSnapshot;
    assert.ok(proposal && 'resolvedComision' in proposal);
    assert.equal(proposal.resolvedComision, commission);
    assert.equal(f.get('calc-results-wrapper').style.display, 'block');
  });
}

test('una unidad de potencia incorrecta conserva la comisión válida de consumo al guardar la comparativa', async t => {
  t.mock.method(console, 'error', () => {});
  const f = mount({
    getTarifasLuz: async () => [
      {
        id: 8,
        tipo_tarifa: '2.0TD',
        nombre: 'Plan',
        comercializadora_nombre: 'Demo',
        potencia_p1: 30,
        potencia_p2: 10,
        energia_p1: 0.1,
        energia_p2: 0.1,
        energia_p3: 0.1,
        comision_tramos_consumo: '[{"tipo":"desde","desde":3650,"comision":12.5,"unidad":"kWh"}]',
        comision_tramos_potencia: '[{"tipo":"desde","desde":4.6,"comision":90,"unidad":"kWh"}]',
      },
    ],
  });
  await f.choose('Solo Luz');
  f.fillBill();
  await f.submit();
  await f.get('results-light-list').children[0].querySelector('.btn-save-comparison').click();
  const [, , , snapshot, , , , , commission] = f.saved[0];
  assert.equal(commission, 12.5);
  assert.equal(readComparison(JSON.stringify(snapshot)).proposedTariffSnapshot?.resolvedComision, 12.5);
});

test('previewing and saving a calculated comparison keeps the branding captured when calculating', async () => {
  const captured = { config: { consultora_nombre: 'Consultora original' }, logo: 'data:image/png;base64,bG9nbyBB' };
  let current: Branding = captured;
  const saved: SavedComparison[] = [],
    reports: Parameters<CalculatorServices['generatePDFReport']>[0][] = [];
  const f = mount({
    getCompanySnapshot: async () => JSON.parse(JSON.stringify(current)),
    addComparativa: async (...args) => {
      saved.push(JSON.parse(JSON.stringify(args[3])));
    },
    generatePDFReport: async data => {
      reports.push(JSON.parse(JSON.stringify(data)));
      return undefined;
    },
  });
  await f.choose('Solo Gas');
  f.fillBill();
  await f.submit();
  current = { config: { consultora_nombre: 'Consultora cambiada' }, logo: null };
  const card = f.get('results-gas-list').children[0];
  assert.ok(card, 'calculation must produce a proposal');
  await card.querySelector('.btn-preview-report').click();
  await settle();
  await card.querySelector('.btn-save-comparison').click();
  assert.deepEqual(reports[0]?.companySnapshot, captured);
  assert.deepEqual(saved[0]?.companySnapshot, captured);
});

// El rechazo debe usar la factura del registro elegido aunque exista otra más reciente en ese CUPS.
function gasRejection(changes: HistoryRecord = {}) {
  return {
    id: 21,
    cliente_nombre: 'Solo Gas',
    cliente_cups: points[5].cups,
    tipo_energia: 'GAS' as const,
    datos_cliente_json: JSON.stringify({
      clientId: 3,
      gasInput: { dias: 30, consumo: 300, alquiler: 0.6, impuestoHidrocarburos: 0.00234, iva: 21, otherConcepts: 0 },
      proposedTariffSnapshot: { tipo_tarifa: 'RL.1', termino_fijo: 9, termino_variable: 0.05 },
      currentGasCostDetail: { period: { fijo: 9.863013698630137, variable: 24 } },
    }),
    ...changes,
  };
}

test('el rechazo de gas vuelve al comparador y recupera la factura elegida con sus precios originales', async () => {
  const saved: SaveArgs[] = [];
  const f = mount({
    getComparativas: async () => [
      gasRejection({ datos_cliente_json: JSON.stringify({ gasInput: { consumo: 999, monthlyCons: 999 } }) }),
    ],
    addComparativa: async (...args) => saved.push(args),
  });
  await f.choose('Solo Gas');
  f.fillBill();
  f.get('calc-gas-days').value = '15';
  f.get('calc-gas-consumption').value = '27';
  f.get('calc-gas-fixed-price').value = '50';
  f.get('calc-gas-var-price').value = '0.8';
  f.get('calc-gas-other-concepts').value = '100';
  let navigated = false;
  f.get('nav-calculator').addEventListener('click', () => {
    navigated = true;
  });
  await f.relaunch(gasRejection());
  assert.equal(navigated, true);
  assert.equal(Number(f.get('calc-gas-consumption').value), 300);
  assert.equal(Number(f.get('calc-gas-days').value), 30);
  assert.equal(Number(f.get('calc-gas-fixed-price').value), 10);
  assert.equal(Number(f.get('calc-gas-var-price').value), 0.08);
  assert.equal(f.get('calc-results-wrapper').style.display, 'block');
  assert.equal(saved.length, 0);
  await f.get('results-gas-list').children[0].querySelector('.btn-save-comparison').click();
  assert.equal(saved[0][3].currentGasCost, 517.6876100000001);
  assert.equal(saved[0][7], 147.01500000000004);
  assert.equal(saved[0][3].proposedTariffSnapshot?.nombre, 'Plan Gas');
});

test('el rechazo de otro cliente requiere su propia confirmación antes de recalcular', async () => {
  const f = mount();
  await f.choose('Solo Luz');
  f.fillBill();
  await f.submit();
  await f.relaunch(gasRejection());
  assert.equal(f.get('calc-client-consent').checked, false);
  assert.equal(f.get('calc-client-cups').value, points[5].cups);
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  assert.equal(f.get('results-light-list').children.length, 0);
  assert.match(f.toasts.at(-1)?.message ?? '', /consentimiento/i);
  f.get('calc-client-consent').checked = true;
  await f.submit();
  assert.equal(f.get('results-gas-list').children.length, 1);
});

test('guardar y relanzar luz 3.0TD conserva los seis periodos, los excedentes y los importes', async () => {
  const saved: SaveArgs[] = [];
  const f = mount({
    getTarifasLuz: async () => [
      {
        id: 28,
        comercializadora_nombre: 'Luz',
        nombre: 'Seis periodos',
        tipo_tarifa: '3.0TD',
        potencia_p1: 20,
        potencia_p2: 12,
        potencia_p3: 8,
        potencia_p4: 7,
        potencia_p5: 4,
        potencia_p6: 1,
        energia_p1: 0.14,
        energia_p2: 0.13,
        energia_p3: 0.12,
        energia_p4: 0.11,
        energia_p5: 0.1,
        energia_p6: 0.09,
      },
    ],
    addComparativa: async (...args) => saved.push(JSON.parse(JSON.stringify(args))),
  });
  await f.choose('Solo Luz');
  f.fillBill();
  const values = {
    'tariff-type': '3.0TD',
    days: 33,
    meter: 1.04,
    'bono-social-financiacion': 0.038455,
    'other-concepts': 7.45,
    'reactive-penalties': 1.32,
    'excedente-cons': 12.5,
    'excedente-price': 0.08,
    'p3-pot': 5,
    'p4-pot': 6,
    'p5-pot': 7,
    'p6-pot': 8,
    'p4-cons': 38,
    'p5-cons': 42,
    'p6-cons': 52,
    'p3-pot-price': 0.012,
    'p4-pot-price': 0.013,
    'p5-pot-price': 0.014,
    'p6-pot-price': 0.015,
    'p4-ene-price': 0.18,
    'p5-ene-price': 0.14,
    'p6-ene-price': 0.12,
  };
  f.get('calc-light-has-excedente').checked = true;
  await f.get('calc-light-has-excedente').fire('change');
  for (const [field, value] of Object.entries(values)) f.get('calc-light-' + field).value = String(value);
  await f.get('calc-light-tariff-type').fire('change');
  await f.submit();
  const save = () => f.get('results-light-list').children[0].querySelector('.btn-save-comparison').click();
  await save();
  for (const field of Object.keys(values)) f.get('calc-light-' + field).value = '';
  f.get('calc-light-has-excedente').checked = false;
  await f.relaunch({
    cliente_nombre: 'Solo Luz',
    cliente_cups: points[4].cups,
    tipo_energia: 'LUZ',
    datos_cliente_json: JSON.stringify(saved[0][3]),
  });
  for (const [field, value] of Object.entries(values))
    assert.equal(String(f.get('calc-light-' + field).value), String(value), field);
  assert.equal(f.get('calc-light-has-excedente').checked, true);
  await save();
  assert.equal(saved.length, 2);
  assert.deepEqual(saved[1], saved[0]);
});

test('un rechazo con un identificador inválido no reutiliza la ficha anterior ni lanza un cálculo', async () => {
  const f = mount();
  await f.choose('Solo Gas');
  f.fillBill();
  await f.submit();
  const raw = gasRejection().datos_cliente_json;
  assert.ok(typeof raw === 'string');
  const data = readComparison(raw);
  const loaded = await f.relaunch(gasRejection({ datos_cliente_json: JSON.stringify({ ...data, clientId: null }) }));
  assert.equal(loaded, false);
  assert.equal(f.get('calc-client-cups').value, '');
  assert.equal(f.get('calc-client-consent').checked, false);
  assert.equal(f.get('calc-gas-var-price').value, '');
  assert.equal(f.get('results-gas-list').children.length, 0);
  assert.match(f.toasts.at(-1)?.message ?? '', /comparativa|factura/i);
});

test('una factura incompleta o corrupta no permite recalcular con datos de la pantalla anterior', async () => {
  for (const datos_cliente_json of ['{', '{}', '{"gasInput":{"dias":30,"consumo":230}}']) {
    const f = mount();
    await f.choose('Solo Gas');
    f.fillBill();
    await f.submit();
    await f.relaunch(gasRejection({ datos_cliente_json }));
    assert.equal(f.get('results-gas-list').children.length, 0);
    assert.equal(f.get('calc-form-container').style.display, 'block');
    assert.equal(f.get('calc-gas-var-price').value, '');
    assert.match(f.toasts.at(-1)?.message ?? '', /datos|factura|revisa/i);
  }
});

test('la retirada del consentimiento mientras se cargan ofertas cancela la presentación', async () => {
  const tariffs = Promise.withResolvers<Partial<TarifaGas>[]>();
  const f = mount({ getTarifasGas: () => tariffs.promise });
  await f.choose('Solo Gas');
  f.fillBill();
  const pending = f.submit();
  await settle();
  f.get('calc-client-consent').checked = false;
  tariffs.resolve([
    {
      id: 1,
      nombre: 'Gas',
      comercializadora_nombre: 'Gas',
      tipo_tarifa: 'RL.1',
      termino_fijo: 6,
      termino_variable: 0.03,
    },
  ]);
  await pending;
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
});

test('al volver a luz sin excedentes los campos ocultos dejan de ser obligatorios', async () => {
  const f = mount();
  await f.choose('Veeam');
  const box = f.get('calc-light-has-excedente');
  box.checked = true;
  await box.fire('change');
  await f.changeEnergy('GAS');
  await f.changeEnergy('LUZ');
  box.checked = false;
  await box.fire('change');
  await f.changeEnergy('GAS');
  await f.changeEnergy('LUZ');
  for (const id of ['calc-light-excedente-cons', 'calc-light-excedente-price'])
    assert.equal(Object.hasOwn(f.get(id).attributes, 'required'), false);
});

test('solo son obligatorios los días, el consumo y los impuestos de gas mientras se compara gas', async () => {
  const f = mount();
  await f.choose('Veeam');
  const required = (suffix: string) => Object.hasOwn(f.get('calc-gas-' + suffix).attributes, 'required');
  const fields = ['days', 'consumption', 'tax', 'vat'];
  assert.equal(fields.some(required), false);
  await f.changeEnergy('GAS');
  assert.equal(fields.every(required), true);
  await f.changeEnergy('LUZ');
  assert.equal(fields.some(required), false);
});

test('una factura antigua sin consumo en un periodo no inventa su precio unitario', async () => {
  const f = mount();
  await f.choose('Solo Gas');
  f.fillBill();
  const json = gasRejection().datos_cliente_json;
  assert.ok(typeof json === 'string');
  const data: SavedComparison = JSON.parse(json);
  assert.ok(data.gasInput && data.currentGasCostDetail?.period);
  data.gasInput.consumo = 0;
  data.currentGasCostDetail.period.variable = 0;
  await f.relaunch(gasRejection({ datos_cliente_json: data }));
  assert.equal(f.get('calc-gas-var-price').value, '');
  assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  assert.match(f.toasts.at(-1)?.message ?? '', /revisa/i);
});

test('el rechazo de luz 2.0TD recupera precios de los importes anteriores y ordena las ofertas actuales', async () => {
  const base: Partial<TarifaLuz> = {
    comercializadora_nombre: 'Compañía',
    tipo_tarifa: '2.0TD',
    potencia_p1: 30,
    potencia_p2: 10,
    energia_p2: 0.1,
    energia_p3: 0.1,
  };
  const f = mount({
    getTarifasLuz: async () => [
      Object.freeze({ ...base, id: 21, nombre: 'Segunda', energia_p1: 0.3 }),
      Object.freeze({ ...base, id: 22, nombre: 'Otra modalidad', tipo_tarifa: '3.0TD', energia_p1: 0.01 }),
      Object.freeze({ ...base, id: 23, nombre: 'Primera', energia_p1: 0.1 }),
    ],
  });
  await f.choose('Solo Luz');
  f.fillBill();
  const data: SavedComparison = {
    clientId: 2,
    lightInput: {
      dias: 30,
      p1Pot: 4.6,
      p2Pot: 4.6,
      p1Cons: 100,
      p2Cons: 100,
      p3Cons: 100,
      alquiler: 0.8,
      iva: 21,
      impuestoElectrico: 5.11269632,
      bonoSocialFinanciacion: 0,
      excedenteCons: 0,
      excedentePrice: 0,
    },
    currentLightCostDetail: {
      period: { potenciaP1: 13.8, potenciaP2: 5.52, energiaP1: 20, energiaP2: 18, energiaP3: 15 },
    },
    proposedTariffSnapshot: { tipo_tarifa: '2.0TD', nombre: 'Anterior' },
  };
  await f.relaunch({
    cliente_nombre: 'Solo Luz',
    cliente_cups: points[4].cups,
    tipo_energia: 'LUZ',
    datos_cliente_json: data,
  });
  const cards = f.get('results-light-list').children;
  assert.equal(cards.length, 2);
  assert.match(cards[0].innerHTML, /Primera/);
  assert.match(cards[1].innerHTML, /Segunda/);
  await cards[0].querySelector('.btn-save-comparison').click();
  assert.equal(f.saved[0][3].currentLightCost, 1130.8816582953095);
  assert.equal(f.saved[0][4], 23);
  assert.equal(f.saved[0][5], 420.85119457784833);
});

test('una comparativa histórica DUAL se relanza solo con la energía del punto registrado', async () => {
  const f = mount();
  await f.choose('Solo Gas');
  f.fillBill();
  await f.relaunch(gasRejection({ tipo_energia: 'DUAL' }));
  assert.equal(f.get('calc-energy-type').value, 'GAS');
  assert.equal(f.get('results-gas-list').children.length, 1);
  assert.equal(f.get('results-light-list').children.length, 0);
});

test('la precarga de una renovación salta la fila dañada y usa la siguiente factura compatible', async () => {
  const base = { cliente_nombre: 'Veeam', cliente_cups: points[1].cups, tipo_energia: 'LUZ' } as const;
  const f = mount({
    getComparativas: async () => [
      { ...base, datos_cliente_json: '{"clientId":1,"lightInput":{"p1Cons":"900"}}' },
      { ...base, datos_cliente_json: '{"clientId":1,"lightInput":{"p1Cons":105}}' },
    ],
  });
  await f.prefill({ cliente_id: 1, cliente_nombre: 'Veeam', cups: points[1].cups, tipo_energia: 'Luz' });
  assert.equal(f.get('calc-light-p1-cons').value, '105');
});

test('la renovación recupera la factura por cliente y CUPS aunque haya cambiado el nombre', async () => {
  const f = mount({
    getComparativas: async () => [
      {
        cliente_nombre: 'Veeam',
        cliente_cups: points[1].cups,
        datos_cliente_json: '{"clientId":2,"lightInput":{"p1Cons":999}}',
      },
      {
        cliente_nombre: 'Nombre anterior',
        cliente_cups: points[1].cups,
        datos_cliente_json: '{"clientId":1,"lightInput":{"p1Cons":115}}',
      },
    ],
  });
  await f.prefill({ cliente_id: 1, cliente_nombre: 'Veeam', cups: points[1].cups, tipo_energia: 'Luz' });
  assert.equal(f.get('calc-light-p1-cons').value, '115');
});

test('la renovación no atribuye consumos históricos sin id cuando el nombre es ambiguo', async () => {
  const f = mount({
    getClientesForSelect: async () => [
      ...customers,
      { id: 5, nombre_empresa: 'Veeam', cif: 'B99999999', estado: 'activo', cups: null },
    ],
    getComparativas: async () => [
      { cliente_nombre: 'Veeam', cliente_cups: points[1].cups, datos_cliente_json: { lightInput: { p1Cons: 999 } } },
    ],
  });
  await f.prefill({ cliente_id: 1, cliente_nombre: 'Veeam', cups: points[1].cups, tipo_energia: 'Luz' });
  assert.equal(f.get('calc-client-cups').value, points[1].cups);
  assert.equal(f.get('calc-light-p1-cons').value, '');
});

test('un nombre y CUPS actuales no bastan para recuperar consumos sin titular confirmado', async () => {
  const f = mount({
    getComparativas: async () => [
      { cliente_nombre: 'Veeam', cliente_cups: points[1].cups, datos_cliente_json: { lightInput: { p1Cons: 999 } } },
    ],
  });
  await f.prefill({ cliente_id: 1, cliente_nombre: 'Veeam', cups: points[1].cups, tipo_energia: 'Luz' });
  assert.equal(f.get('calc-light-p1-cons').value, '');
});

test('un rechazo sin titular confirmado no se relanza con otra ficha del mismo nombre', async () => {
  const f = mount();
  const data = JSON.parse(String(gasRejection().datos_cliente_json));
  delete data.clientId;
  await f.relaunch(gasRejection({ datos_cliente_json: JSON.stringify(data) }));
  assert.equal(f.get('calc-client-cups').value, '');
  assert.equal(f.get('calc-gas-var-price').value, '');
});

test('la calculadora encuentra la última ficha sin leer comparativas y comprueba de nuevo su estado al enviar', async t => {
  const sql = connectSqlite(t);
  sql.exec(`
    CREATE TABLE clientes(id INTEGER PRIMARY KEY, nombre_empresa TEXT, cif TEXT, cups TEXT, estado TEXT,bloqueado_en TEXT,bloqueado_hasta TEXT);
    WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i+1 FROM n WHERE i<119)
    INSERT INTO clientes(id,nombre_empresa,cif,cups,estado) SELECT i,'Anterior'||i,'C'||i,NULL,'activo' FROM n;
    INSERT INTO clientes(id,nombre_empresa,cif,cups,estado) VALUES(2,'Águila','C2',NULL,'activo'),(3,'Águila','C3',NULL,NULL),
      (4,'Águila','C4',NULL,'inactivo'), (5,'Águila','C5',NULL,'bloqueado');
  `);
  const f = mount({ getClientesForSelect, getClienteResumenPorId });
  await f.type('águila');
  const suggestions = f.get('clients-autocomplete-list');
  assert.equal(suggestions.children.length, 2);
  assert.match(suggestions.children[1].textContent, /C3/);
  await suggestions.children[1].click();
  await settle();
  assert.equal(f.get('calc-client-cups').value, points[5].cups);
  f.fillBill();
  for (const status of ['inactivo', 'bloqueado']) {
    sql.prepare('UPDATE clientes SET estado=? WHERE id=3').run(status);
    await f.submit();
    assert.match(f.toasts.at(-1)?.message ?? '', new RegExp(status === 'bloqueado' ? 'disponible' : status));
    assert.notEqual(f.get('calc-results-wrapper').style.display, 'block');
  }
  sql.exec("UPDATE clientes SET estado='activo' WHERE id=3");
  await f.submit();
  assert.equal(f.get('results-gas-list').children.length, 1);
});

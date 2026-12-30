import { connectSqlite } from '../test-support/sqlite.ts';
import type { Comparativa } from '../src/js/comparison_status.ts';
import { elementsById, mockGlobals, testCore, type Invocation } from '../test-support/environment.ts';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';

const luzCentral = 'ES0021000000000001AB';
const luzAlmacen = 'ES0021000000000002AB';
const gasCentral = 'ES0031000000000001CD';
const gasAlmacen = 'ES0031000000000002CD';
const otroGas = 'ES0031000000000003CD';
const clients = [
  { id: 1, nombre_empresa: 'Veeam' },
  { id: 2, nombre_empresa: 'Otro cliente' },
];
type Point = { cups: string; direccion_alias: string; tipo_energia: string };
type Client = (typeof clients)[number];
type Offer = { nombre: string; comercializadora_nombre?: string };
type Result<T> = T | Promise<T>;
const points: Record<number, Point[]> = {
  1: [
    { cups: luzCentral, direccion_alias: 'Oficina central', tipo_energia: 'LUZ' },
    { cups: gasCentral, direccion_alias: 'Oficina central', tipo_energia: 'GAS' },
    { cups: luzAlmacen, direccion_alias: 'Almacén', tipo_energia: 'LUZ' },
    { cups: gasAlmacen, direccion_alias: 'Almacén', tipo_energia: 'GAS' },
  ],
  2: [{ cups: otroGas, direccion_alias: 'Principal', tipo_energia: 'GAS' }],
};
let caseId = 0;

class Control {
  private listeners = new Map<string, EventListener[]>();
  private classes = new Set<string>();
  tagName: string;
  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  children: Control[] = [];
  style: { display?: string } = {};
  dataset = {};
  declare onclick: () => Promise<void>;
  declare oninput: () => void | Promise<void>;
  declare onsubmit: (event: Pick<Event, 'preventDefault'>) => Promise<void>;
  declare onchange?: (event: Event) => void;
  value = '';
  textContent = '';
  disabled = false;
  readOnly = false;
  classList = {
    add: (x: string) => this.classes.add(x),
    remove: (x: string) => this.classes.delete(x),
    contains: (x: string) => this.classes.has(x),
  };
  addEventListener(type: string, callback: EventListener) {
    const list = this.listeners.get(type) ?? [];
    list.push(callback);
    this.listeners.set(type, list);
  }
  dispatchEvent(event: Event) {
    if (event.type === 'change') this.onchange?.(event);
    for (const fn of this.listeners.get(event.type) ?? []) fn(event);
  }
  appendChild(child: Control) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...children: Control[]) {
    this.children = children;
  }
  get options() {
    return this.children;
  }
  get innerHTML() {
    return '';
  }
  set innerHTML(_value: string) {
    this.children = [];
  }
  setAttribute(name: string, value: string) {
    Object.assign(this, { [name]: value });
  }
  removeAttribute(name: string) {
    Reflect.deleteProperty(this, name);
  }
  querySelectorAll() {
    return [];
  }
  contains(target: Control) {
    return target === this || this.children.includes(target);
  }
  reset() {}
  focus() {}
  select() {}
  remove() {}
}
const element = (tag = 'div') => new Control(tag);
async function mount(
  t: TestContext,
  getPoints: (id: number) => Result<Point[]> = id => points[id] ?? [],
  getClients: () => Result<Client[]> = () => clients,
  offers: Record<string, Result<Offer[]>> = {},
) {
  const get = elementsById(element);
  const inserts: unknown[][] = [];
  get('manual-ren-tipo').value = 'Luz';
  mockGlobals(t, {
    document: { readyState: 'complete', getElementById: get, createElement: element, addEventListener() {} },
    localStorage: { getItem: () => null },
    window: {
      __TAURI__: {
        core: {
          invoke: async (...[command, args]: Invocation<'db_execute' | 'db_select'>) => {
            if (command === 'db_execute') {
              if (args.query.includes('INSERT INTO renovaciones')) {
                assert.ok(args.params);
                inserts.push(args.params);
              }
              return { rowsAffected: 1, lastInsertId: inserts.length };
            }
            assert.equal(command, 'db_select');
            // La búsqueda de clientes también consulta sus puntos secundarios.
            if (args.query.includes('FROM clientes c')) {
              const rows = await getClients();
              const id = args.params?.[0];
              return typeof id === 'number' ? rows.filter(client => client.id === id) : rows;
            }
            if (args.query.includes('FROM puntos_suministro')) {
              const id = args.params?.[0];
              assert.ok(typeof id === 'number');
              return await getPoints(id);
            }
            if (args.query.includes('FROM ajustes')) return [];
            for (const table of ['comercializadoras', 'tarifas_luz', 'tarifas_gas']) {
              if (args.query.includes(`FROM ${table}`)) return (await offers[table]) || [];
            }
            if (args.query.includes('FROM renovaciones')) return [];
            throw new Error(`Consulta inesperada: ${args.query}`);
          },
        },
      },
    },
  });
  const view: typeof import('../src/js/views/renewals.ts') = await import(
    `../src/js/views/renewals.ts?supplies-case=${++caseId}`
  );
  await view.openManualAddModal();
  async function suggestion(client: Client) {
    const input = get('manual-ren-client-search');
    input.value = client.nombre_empresa;
    input.oninput();
    await new Promise(resolve => setTimeout(resolve, 180));
    return get('manual-ren-client-suggestions').children.find(
      item => item.children[0]?.textContent === client.nombre_empresa,
    );
  }
  const selectClient = async (client: Client) => {
    const item = await suggestion(client);
    assert.ok(item);
    await item.onclick();
  };
  const changeEnergy = (energy: string) => {
    get('manual-ren-tipo').value = energy;
    get('manual-ren-tipo').dispatchEvent(new Event('change'));
  };
  const cupsOptions = () =>
    get('manual-ren-cups')
      .options.filter(option => option.value)
      .map(option => option.value);
  const save = () => get('form-renewal-manual').onsubmit({ preventDefault() {} });
  // Conservar las columnas ausentes en las comparativas antiguas.
  const openFromHistory = (
    record: Partial<Comparativa>,
    handlers?: Parameters<typeof view.openNewRenewalDialogFromHistory>[1],
  ) => view.openNewRenewalDialogFromHistory(record as Comparativa, handlers);
  return { openFromHistory, get, view, selectClient, suggestion, changeEnergy, cupsOptions, save, inserts };
}

test('manual renewal filters the customer points by energy and shows each location', async t => {
  const f = await mount(t);
  await f.selectClient(clients[0]);
  assert.deepEqual(f.cupsOptions(), [luzCentral, luzAlmacen]);
  assert.ok(f.get('manual-ren-cups').options.some(option => option.textContent.includes('Almacén')));
  f.get('manual-ren-cups').value = luzAlmacen;
  f.changeEnergy('Gas');
  assert.deepEqual(f.cupsOptions(), [gasCentral, gasAlmacen]);
  assert.equal(f.get('manual-ren-cups').value, '', 'debe solicitar un punto cuando hay varias opciones');
  await f.selectClient(clients[1]);
  assert.equal(f.get('manual-ren-tipo').value, 'Gas');
  assert.deepEqual(f.cupsOptions(), [otroGas]);
  assert.equal(f.get('manual-ren-cups').value, otroGas, 'el único punto se selecciona automáticamente');
});

test('editing the customer search clears the previously selected supply', async t => {
  const f = await mount(t);
  await f.selectClient(clients[1]);
  f.get('manual-ren-client-search').value = '';
  f.get('manual-ren-client-search').oninput();
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.equal(f.get('manual-ren-cups').value, '');
  assert.deepEqual(f.cupsOptions(), []);
});

test('manual renewal rejects a CUPS for another energy and saves a registered matching point', async t => {
  const f = await mount(t);
  await f.selectClient(clients[0]);
  f.get('manual-ren-cups').value = gasCentral;
  await f.save();
  assert.equal(f.inserts.length, 0, 'no debe guardar un CUPS incompatible');
  f.get('manual-ren-cups').value = luzAlmacen;
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 3), [1, 'Luz', luzAlmacen]);
});

test('a customer without registered points cannot create a manual renewal', async t => {
  const f = await mount(t, () => []);
  await f.selectClient(clients[0]);
  await f.save();
  assert.equal(f.inserts.length, 0);
  assert.match(f.get('manual-ren-supply-help').textContent, /Clientes|ficha/i);
});

test('una comparativa DUAL antigua recupera la energía del punto registrado', async t => {
  const f = await mount(t);
  await f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: gasAlmacen,
    tipo_energia: 'DUAL',
  });
  assert.equal(f.get('manual-ren-tipo').value, 'Gas');
  assert.equal(f.get('manual-ren-cups').value, gasAlmacen);
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 3), [1, 'Gas', gasAlmacen]);
});

test('history renewal fixes its customer and supply, and reopening manual creation clears the lock', async t => {
  const f = await mount(t);
  let saved = 0,
    cancelled = 0;
  await f.openFromHistory(
    { datos_cliente_json: '{"clientId":1}', cliente_nombre: 'Veeam', cliente_cups: gasAlmacen, tipo_energia: 'GAS' },
    {
      onSaved: () => {
        saved++;
      },
      onCancelled: () => {
        cancelled++;
      },
    },
  );
  assert.equal(f.get('manual-ren-client-search').readOnly, true);
  assert.equal(f.get('manual-ren-tipo').disabled, true);
  assert.equal(f.get('manual-ren-cups').disabled, true);
  assert.equal(f.get('manual-ren-cups').value, gasAlmacen);
  await f.save();
  assert.equal(saved, 1);
  assert.equal(cancelled, 0);
  assert.deepEqual(f.inserts[0]?.slice(0, 3), [1, 'Gas', gasAlmacen]);
  await f.view.openManualAddModal();
  assert.equal(f.get('manual-ren-client-search').readOnly, false);
  assert.equal(f.get('manual-ren-client-id').value, '');
  await f.selectClient(clients[1]);
  assert.equal(f.get('manual-ren-tipo').disabled, false);
  assert.equal(f.get('manual-ren-cups').disabled, false);
  assert.equal(f.get('manual-ren-cups').value, otroGas);
});

test('cancelling a history renewal calls its cancellation handler once without saving', async t => {
  const f = await mount(t);
  let saved = 0,
    cancelled = 0;
  await f.openFromHistory(
    { datos_cliente_json: '{"clientId":1}', cliente_nombre: 'Veeam', cliente_cups: gasAlmacen, tipo_energia: 'GAS' },
    {
      onSaved: () => {
        saved++;
      },
      onCancelled: () => {
        cancelled++;
      },
    },
  );
  f.view.handleRenewalModalCancel();
  f.view.handleRenewalModalCancel();
  assert.equal(cancelled, 1);
  assert.equal(saved, 0);
  assert.equal(f.inserts.length, 0);
});

test('a slow response for a previously selected customer cannot replace the current points', async t => {
  const { promise: pendingFirst, resolve: resolveFirst } = Promise.withResolvers<Point[]>();
  const f = await mount(t, id => (id === 1 ? pendingFirst : points[id]));
  const firstItem = await f.suggestion(clients[0]);
  assert.ok(firstItem);
  const firstSelection = firstItem.onclick();
  await f.selectClient(clients[1]);
  resolveFirst(points[1]);
  await firstSelection;
  assert.equal(f.get('manual-ren-client-id').value, '2');
  assert.deepEqual(f.cupsOptions(), [otroGas]);
  assert.equal(f.get('manual-ren-cups').value, otroGas);
});

test('a cancelled history preload cannot overwrite another comparison for the same customer', async t => {
  const { promise: pending, resolve: resolvePoints } = Promise.withResolvers<Point[]>();
  const { promise: waiting, resolve: notifyWaiting } = Promise.withResolvers<void>();
  let calls = 0;
  const f = await mount(t, id => {
    if (++calls === 1) {
      notifyWaiting();
      return pending;
    }
    return points[id];
  });
  const first = f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: luzCentral,
    tipo_energia: 'LUZ',
    comercializadora_luz_nombre: 'Anterior',
    tarifa_luz_nombre: 'Tarifa anterior',
  });
  await waiting;
  f.view.handleRenewalModalCancel();
  await f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: gasAlmacen,
    tipo_energia: 'GAS',
    comercializadora_gas_nombre: 'Nueva',
    tarifa_gas_nombre: 'Tarifa nueva',
  });
  resolvePoints(points[1]);
  await first;
  assert.equal(f.get('manual-ren-comercializadora').value, 'Nueva');
  assert.equal(f.get('manual-ren-tarifa').value, 'Tarifa nueva');
  assert.equal(f.get('manual-ren-cups').value, gasAlmacen);
});

test('history locks the customer while the client lookup is still pending', async t => {
  const { promise: pending, resolve: resolveClients } = Promise.withResolvers<Client[]>();
  const { promise: waiting, resolve: notifyWaiting } = Promise.withResolvers<void>();
  const f = await mount(t, undefined, () => {
    notifyWaiting();
    return pending;
  });
  const opening = f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: gasCentral,
    tipo_energia: 'GAS',
  });
  await waiting;
  const lockedDuringLookup = f.get('manual-ren-client-search').readOnly;
  resolveClients(clients);
  await opening;
  assert.equal(lockedDuringLookup, true);
});

for (const [energy, cups, suffix] of [
  ['LUZ', luzCentral, 'luz'],
  ['GAS', gasCentral, 'gas'],
] as const) {
  test(`history ${energy} renewal fixes the selected retailer and tariff and saves their original values`, async t => {
    const retailer = `Comercializadora ${energy}`;
    const tariff = `Tarifa ${energy}`;
    const f = await mount(t, undefined, undefined, {
      comercializadoras: [{ nombre: retailer }],
      [`tarifas_${suffix}`]: [{ nombre: tariff, comercializadora_nombre: retailer }],
    });
    await f.openFromHistory({
      datos_cliente_json: '{"clientId":1}',
      cliente_nombre: 'Veeam',
      cliente_cups: cups,
      tipo_energia: energy,
      [`comercializadora_${suffix}_nombre`]: retailer,
      [`tarifa_${suffix}_nombre`]: tariff,
    });
    assert.equal(f.get('manual-ren-comercializadora').value, retailer);
    assert.equal(f.get('manual-ren-tarifa').value, tariff);
    assert.equal(f.get('manual-ren-comercializadora').readOnly, true);
    assert.equal(f.get('manual-ren-tarifa').readOnly, true);
    assert.equal(f.get('manual-ren-comercializadora').disabled, true, 'no debe recibir foco al pulsarlo');
    assert.equal(f.get('manual-ren-tarifa').disabled, true, 'no debe recibir foco al pulsarlo');
    assert.equal(f.get('manual-ren-duration').readOnly, false);
    assert.equal(f.get('manual-ren-duration').disabled, false);
    await f.get('manual-ren-comercializadora').oninput();
    await f.get('manual-ren-tarifa').oninput();
    assert.equal(f.get('manual-ren-comercializadora-suggestions').style.display, 'none');
    assert.equal(f.get('manual-ren-tarifa-suggestions').style.display, 'none');
    await f.save();
    assert.deepEqual(f.inserts[0]?.slice(3, 5), [retailer, tariff]);
    await f.view.openManualAddModal();
    assert.equal(f.get('manual-ren-comercializadora').readOnly, false);
    assert.equal(f.get('manual-ren-tarifa').readOnly, false);
    assert.equal(f.get('manual-ren-comercializadora').disabled, false);
    assert.equal(f.get('manual-ren-tarifa').disabled, false);
    await f.selectClient(clients[0]);
    f.changeEnergy(energy === 'LUZ' ? 'Luz' : 'Gas');
    f.get('manual-ren-comercializadora').value = retailer;
    await f.get('manual-ren-comercializadora').oninput();
    assert.equal(f.get('manual-ren-comercializadora-suggestions').style.display, 'block');
    f.get('manual-ren-tarifa').value = tariff;
    await f.get('manual-ren-tarifa').oninput();
    assert.equal(f.get('manual-ren-tarifa-suggestions').style.display, 'block');
  });
}

test('history locks the offer immediately while the client lookup is pending', async t => {
  const { promise: pending, resolve: resolveClients } = Promise.withResolvers<Client[]>();
  const { promise: waiting, resolve: notifyWaiting } = Promise.withResolvers<void>();
  const f = await mount(t, undefined, () => {
    notifyWaiting();
    return pending;
  });
  const opening = f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: gasCentral,
    tipo_energia: 'GAS',
    comercializadora_gas_nombre: 'Gas Demo',
    tarifa_gas_nombre: 'Plan Gas',
  });
  await waiting;
  const retailerLocked = f.get('manual-ren-comercializadora').readOnly;
  const tariffLocked = f.get('manual-ren-tarifa').readOnly;
  const retailerDisabled = f.get('manual-ren-comercializadora').disabled;
  const tariffDisabled = f.get('manual-ren-tarifa').disabled;
  resolveClients(clients);
  await opening;
  assert.equal(retailerLocked, true);
  assert.equal(tariffLocked, true);
  assert.equal(retailerDisabled, true);
  assert.equal(tariffDisabled, true);
});

test('a pending manual suggestion cannot appear or change the offer after opening a history renewal', async t => {
  const { promise: pending, resolve: resolveRetailers } = Promise.withResolvers<Offer[]>();
  const { promise: waiting, resolve: notifyWaiting } = Promise.withResolvers<void>();
  const f = await mount(t, undefined, undefined, {
    get comercializadoras() {
      notifyWaiting();
      return pending;
    },
  });
  const input = f.get('manual-ren-comercializadora');
  input.value = 'Manual';
  const searching = input.oninput();
  await waiting;
  await f.openFromHistory({
    datos_cliente_json: '{"clientId":1}',
    cliente_nombre: 'Veeam',
    cliente_cups: gasCentral,
    tipo_energia: 'GAS',
    comercializadora_gas_nombre: 'Gas Demo',
    tarifa_gas_nombre: 'Plan Gas',
  });
  resolveRetailers([{ nombre: 'Manual Offer' }]);
  await searching;
  assert.equal(input.value, 'Gas Demo');
  assert.equal(f.get('manual-ren-comercializadora-suggestions').style.display, 'none');
  assert.equal(f.get('manual-ren-comercializadora-suggestions').children.length, 0);
});

test('saving captures the supply and offer together before asynchronous validation', async t => {
  const { promise: pending, resolve: resolvePoints } = Promise.withResolvers<Point[]>();
  const { promise: waiting, resolve: notifyWaiting } = Promise.withResolvers<void>();
  let calls = 0;
  const f = await mount(t, id => {
    if (++calls === 2) {
      notifyWaiting();
      return pending;
    }
    return points[id];
  });
  await f.selectClient(clients[0]);
  f.get('manual-ren-cups').value = luzCentral;
  f.get('manual-ren-comercializadora').value = 'Oferta Luz';
  f.get('manual-ren-tarifa').value = 'Tarifa Luz';
  const saving = f.save();
  await waiting;
  f.changeEnergy('Gas');
  f.get('manual-ren-cups').value = gasCentral;
  f.get('manual-ren-comercializadora').value = 'Oferta Gas';
  f.get('manual-ren-tarifa').value = 'Tarifa Gas';
  resolvePoints(points[1]);
  await saving;
  assert.deepEqual(f.inserts[0]?.slice(0, 5), [1, 'Luz', luzCentral, 'Oferta Luz', 'Tarifa Luz']);
});

const homonyms = [clients[0], { ...clients[1], nombre_empresa: 'Veeam' }];
const origin = { cliente_nombre: 'Veeam', cliente_cups: otroGas, tipo_energia: 'GAS' } as const;

test('una tarifa numérica impide guardar la renovación y permite abrir después una comparativa válida', async t => {
  const f = await mount(t);
  await f.openFromHistory({
    ...origin,
    datos_cliente_json: JSON.stringify({
      clientId: 2,
      proposedTariffSnapshot: { tipo_tarifa: 42, nombre: 'Incompleta' },
    }),
  });
  await f.save();
  assert.equal(f.inserts.length, 0);
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.match(f.get('manual-ren-supply-help').textContent, /comparativa/i);
  f.view.handleRenewalModalCancel();
  await f.openFromHistory({
    ...origin,
    datos_cliente_json: JSON.stringify({
      clientId: 2,
      proposedTariffSnapshot: { tipo_tarifa: 'RL.1', nombre: 'Válida' },
    }),
  });
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 5), [2, 'Gas', otroGas, '', 'Válida']);
});

test('la firma con un identificador dañado no busca al cliente por nombre', async t => {
  let reads = 0;
  const f = await mount(t, undefined, () => {
    reads++;
    return clients;
  });
  await f.openFromHistory({ ...origin, cliente_nombre: 'Otro cliente', datos_cliente_json: '{"clientId":"2"}' });
  assert.equal(reads, 0);
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.match(f.get('manual-ren-supply-help').textContent, /comparativa/i);
});

test('una firma identifica al cliente por su id y conserva la oferta guardada aunque el catálogo haya cambiado', async t => {
  const f = await mount(t, undefined, () => homonyms);
  await f.openFromHistory({
    ...origin,
    comercializadora_gas_nombre: 'Otra',
    tarifa_gas_nombre: 'Nueva',
    datos_cliente_json: JSON.stringify({
      clientId: 2,
      proposedTariffSnapshot: { nombre: 'Original', comercializadora_nombre: 'Empresa' },
    }),
  });
  assert.equal(f.get('manual-ren-client-id').value, '2');
  assert.equal(f.get('manual-ren-cups').value, otroGas);
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 5), [2, 'Gas', otroGas, 'Empresa', 'Original']);
});

test('la firma conserva la ficha si se renombra y no reutiliza un nombre cuando el id ya no existe', async t => {
  const f = await mount(t);
  await f.openFromHistory({ ...origin, datos_cliente_json: '{"clientId":2}' });
  assert.equal(f.get('manual-ren-client-search').value, 'Otro cliente');
  assert.equal(f.get('manual-ren-cups').value, otroGas);
  await f.openFromHistory({
    ...origin,
    cliente_cups: gasCentral,
    datos_cliente_json: '{"clientId":9}',
  });
  await f.save();
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.equal(f.inserts.length, 0);
});

test('una firma con vínculo verificado usa la ficha correcta entre homónimos', async t => {
  const f = await mount(t, undefined, () => homonyms);
  await f.openFromHistory({ ...origin, datos_cliente_json: '{"clientId":2}' });
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 3), [2, 'Gas', otroGas]);
});

test('si dos fichas antiguas coinciden también en el suministro se bloquea el guardado', async t => {
  const f = await mount(
    t,
    () => points[2],
    () => homonyms,
  );
  await f.openFromHistory(origin);
  await f.save();
  assert.equal(f.inserts.length, 0);
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.match(f.get('manual-ren-supply-help').textContent, /varias|identificar/i);
});

test('el día de firma se ajusta al último día del mes de destino y respeta los años bisiestos', async t => {
  const f = await mount(t);
  const start = f.get('manual-ren-date-start');
  const months = f.get('manual-ren-duration');
  const end = f.get('manual-ren-date-end');
  for (const [date, term, expected] of [
    ['2027-01-31', '1', '2027-02-28'],
    ['2028-01-31', '1', '2028-02-29'],
    ['2028-02-29', '12', '2029-02-28'],
    ['9999-12-31', '1', ''],
    ['2026-12-15', '3', '2027-03-15'],
  ]) {
    start.value = date;
    months.value = term;
    start.oninput();
    assert.equal(end.value, expected);
  }
  await f.selectClient(clients[1]);
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(5, 9), ['2026-12-15', 3, '2027-03-15', '2027-01-14']);
});

test('una fecha manual anterior a la firma no se guarda y puede corregirse en el mismo formulario', async t => {
  const f = await mount(t);
  await f.selectClient(clients[1]);
  f.get('manual-ren-date-start').value = '2027-05-04';
  f.get('manual-ren-date-end').value = '2027-05-03';
  await f.save();
  assert.equal(f.inserts.length, 0);
  f.get('manual-ren-date-end').value = '2027-09-07';
  await f.save();
  assert.equal(f.inserts[0]?.[7], '2027-09-07');
});

test('un cambio de energía descarta las sugerencias pendientes de la tarifa anterior', async t => {
  const reading = Promise.withResolvers<Offer[]>();
  const f = await mount(t, undefined, undefined, { tarifas_luz: reading.promise });
  await f.selectClient(clients[0]);
  const input = f.get('manual-ren-tarifa');
  input.value = 'Solar';
  const pending = input.oninput();
  f.changeEnergy('Gas');
  reading.resolve([{ nombre: 'Solar', comercializadora_nombre: 'Proveedor' }]);
  await pending;
  assert.equal(f.get('manual-ren-tarifa-suggestions').children.length, 0);
});

test('la cancelación durante una escritura no deshace la firma que está guardándose', async t => {
  const writing = Promise.withResolvers<void>();
  const began = Promise.withResolvers<void>();
  const f = await mount(t);
  const invoke = testCore().invoke;
  testCore().invoke = async (...call) => {
    const [command, args] = call;
    if (command === 'db_execute' && args.query.includes('INSERT INTO renovaciones')) {
      began.resolve();
      await writing.promise;
    }
    return invoke(...call);
  };
  const events: string[] = [];
  await f.openFromHistory(
    { ...origin, datos_cliente_json: '{"clientId":2}', cliente_nombre: 'Otro cliente' },
    {
      onSaved: () => events.push('saved'),
      onCancelled: () => events.push('cancelled'),
    },
  );
  const saving = f.save();
  await began.promise;
  f.view.handleRenewalModalCancel();
  await f.save();
  writing.resolve();
  await saving;
  assert.deepEqual(events, ['saved']);
  assert.equal(f.inserts.length, 1);
});

test('un fallo de escritura mantiene el formulario y permite reintentar la misma firma una sola vez', async t => {
  t.mock.method(console, 'error', () => {});
  const f = await mount(t);
  const invoke = testCore().invoke;
  let fail = true;
  testCore().invoke = async (...call) => {
    const [command, args] = call;
    if (fail && command === 'db_execute' && args.query.includes('INSERT INTO renovaciones')) {
      fail = false;
      throw new Error('No se pudo guardar');
    }
    return invoke(...call);
  };
  const events: string[] = [];
  await f.openFromHistory(
    { ...origin, datos_cliente_json: '{"clientId":2}', cliente_nombre: 'Otro cliente' },
    {
      onSaved: () => events.push('saved'),
      onCancelled: () => events.push('cancelled'),
    },
  );
  await f.save();
  assert.equal(f.get('dialog-renewal-form').classList.contains('active'), true);
  assert.equal(f.get('btn-save-renewal-manual').disabled, false);
  assert.deepEqual(events, []);
  await f.save();
  assert.equal(f.inserts.length, 1);
  assert.deepEqual(events, ['saved']);
});

test('una firma sin titular confirmado no admite la ficha que reutiliza nombre y CUPS', async t => {
  const f = await mount(t);
  await f.openFromHistory({ ...origin, cliente_nombre: 'Otro cliente', datos_cliente_json: '{}' });
  await f.save();
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.equal(f.inserts.length, 0);
});

test('la firma lee solo la ficha activa del identificador sin recorrer la cartera ni las comparativas', async t => {
  const sql = connectSqlite(t);
  sql.exec(`
    CREATE TABLE clientes(id INTEGER PRIMARY KEY,nombre_empresa TEXT,cif TEXT,cups TEXT,estado TEXT,bloqueado_en TEXT,bloqueado_hasta TEXT);
    INSERT INTO clientes(id,nombre_empresa,cif,cups,estado) VALUES(1,'Veeam','A1',NULL,'activo'),(2,'Veeam','A2',NULL,NULL);
  `);
  const sqlite = testCore().invoke;
  const f = await mount(t);
  const invoke = testCore().invoke;
  const returned: number[] = [];
  testCore().invoke = async (...call) => {
    if (call[0] === 'db_select' && call[1].query.includes('FROM clientes c')) {
      const result = await sqlite(...call);
      assert.ok(Array.isArray(result));
      returned.push(result.length);
      return result;
    }
    return invoke(...call);
  };
  const record = { ...origin, datos_cliente_json: '{"clientId":2}' };
  await f.openFromHistory(record);
  assert.equal(f.get('manual-ren-client-id').value, '2');
  assert.equal(f.get('manual-ren-cups').value, otroGas);
  for (const state of ['inactivo', 'bloqueado']) {
    sql.prepare('UPDATE clientes SET estado=? WHERE id=2').run(state);
    await f.openFromHistory(record);
    assert.equal(f.get('manual-ren-client-id').value, '');
    assert.match(f.get('manual-ren-supply-help').textContent, /ficha activa/i);
  }
  assert.deepEqual(returned, [1, 0, 0]);
});

import test from 'node:test';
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
const points = {
  1: [
    { cups: luzCentral, direccion_alias: 'Oficina central', tipo_energia: 'LUZ' },
    { cups: gasCentral, direccion_alias: 'Oficina central', tipo_energia: 'GAS' },
    { cups: luzAlmacen, direccion_alias: 'Almacén', tipo_energia: 'LUZ' },
    { cups: gasAlmacen, direccion_alias: 'Almacén', tipo_energia: 'GAS' },
  ],
  2: [{ cups: otroGas, direccion_alias: 'Principal', tipo_energia: 'GAS' }],
};
let caseId = 0;

function element(tag = 'div') {
  const listeners = new Map();
  const classes = new Set();
  return {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    value: '',
    textContent: '',
    disabled: false,
    readOnly: false,
    classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x) },
    addEventListener(type, callback) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(callback);
    },
    dispatchEvent(event) {
      this[`on${event.type}`]?.(event);
      for (const fn of listeners.get(event.type) || []) fn(event);
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    replaceChildren(...children) {
      this.children = children;
    },
    get options() {
      return this.children;
    },
    get innerHTML() {
      return '';
    },
    set innerHTML(value) {
      this.children = [];
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    removeAttribute(name) {
      delete this[name];
    },
    querySelectorAll() {
      return [];
    },
    contains(target) {
      return target === this || this.children.includes(target);
    },
    reset() {},
    focus() {},
    select() {},
    remove() {},
  };
}

async function mount(t, getPoints = id => points[id] || [], getClients = () => clients, offers = {}) {
  const original = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage };
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  const inserts = [];
  get('manual-ren-tipo').value = 'Luz';
  globalThis.document = { readyState: 'complete', getElementById: get, createElement: element, addEventListener() {} };
  globalThis.localStorage = { getItem: () => null };
  globalThis.window = {
    __TAURI__: {
      core: {
        invoke: async (command, args = {}) => {
          if (command === 'db_execute') {
            if (args.query.includes('INSERT INTO renovaciones')) inserts.push(args.params);
            return {};
          }
          assert.equal(command, 'db_select');
          // La búsqueda de clientes también consulta sus puntos secundarios.
          if (args.query.includes('FROM clientes')) return await getClients();
          if (args.query.includes('FROM puntos_suministro')) return await getPoints(args.params[0]);
          if (args.query.includes('FROM ajustes')) return [];
          for (const table of ['comercializadoras', 'tarifas_luz', 'tarifas_gas']) {
            if (args.query.includes(`FROM ${table}`)) return (await offers[table]) || [];
          }
          if (args.query.includes('FROM renovaciones')) return [];
          throw new Error(`Consulta inesperada: ${args.query}`);
        },
      },
    },
  };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const view = await import(`../src/js/views/renewals.js?supplies-case=${++caseId}`);
  await view.openManualAddModal();
  async function suggestion(client) {
    const input = get('manual-ren-client-search');
    input.value = client.nombre_empresa;
    input.oninput();
    await new Promise(resolve => setTimeout(resolve, 180));
    return get('manual-ren-client-suggestions').children.find(
      item => item.children[0]?.textContent === client.nombre_empresa,
    );
  }
  const selectClient = async client => {
    const item = await suggestion(client);
    assert.ok(item);
    await item.onclick();
  };
  const changeEnergy = energy => {
    get('manual-ren-tipo').value = energy;
    get('manual-ren-tipo').dispatchEvent(new Event('change'));
  };
  const cupsOptions = () =>
    get('manual-ren-cups')
      .options.filter(option => option.value)
      .map(option => option.value);
  const save = () => get('form-renewal-manual').onsubmit({ preventDefault() {} });
  return { get, view, selectClient, suggestion, changeEnergy, cupsOptions, save, inserts };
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
  await f.view.openNewRenewalDialogFromHistory({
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
  await f.view.openNewRenewalDialogFromHistory(
    { cliente_nombre: 'Veeam', cliente_cups: gasAlmacen, tipo_energia: 'GAS' },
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
  await f.view.openNewRenewalDialogFromHistory(
    { cliente_nombre: 'Veeam', cliente_cups: gasAlmacen, tipo_energia: 'GAS' },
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
  let resolveFirst;
  const pendingFirst = new Promise(resolve => {
    resolveFirst = resolve;
  });
  const f = await mount(t, id => (id === 1 ? pendingFirst : points[id]));
  const firstItem = await f.suggestion(clients[0]);
  const firstSelection = firstItem.onclick();
  await f.selectClient(clients[1]);
  resolveFirst(points[1]);
  await firstSelection;
  assert.equal(f.get('manual-ren-client-id').value, '2');
  assert.deepEqual(f.cupsOptions(), [otroGas]);
  assert.equal(f.get('manual-ren-cups').value, otroGas);
});

test('a cancelled history preload cannot overwrite another comparison for the same customer', async t => {
  let resolvePoints, notifyWaiting;
  const pending = new Promise(resolve => {
    resolvePoints = resolve;
  });
  const waiting = new Promise(resolve => {
    notifyWaiting = resolve;
  });
  let calls = 0;
  const f = await mount(t, id => {
    if (++calls === 1) {
      notifyWaiting();
      return pending;
    }
    return points[id];
  });
  const first = f.view.openNewRenewalDialogFromHistory({
    cliente_nombre: 'Veeam',
    cliente_cups: luzCentral,
    tipo_energia: 'LUZ',
    comercializadora_luz_nombre: 'Anterior',
    tarifa_luz_nombre: 'Tarifa anterior',
  });
  await waiting;
  f.view.handleRenewalModalCancel();
  await f.view.openNewRenewalDialogFromHistory({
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
  let resolveClients, notifyWaiting;
  const pending = new Promise(resolve => {
    resolveClients = resolve;
  });
  const waiting = new Promise(resolve => {
    notifyWaiting = resolve;
  });
  const f = await mount(t, undefined, () => {
    notifyWaiting();
    return pending;
  });
  const opening = f.view.openNewRenewalDialogFromHistory({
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
]) {
  test(`history ${energy} renewal fixes the selected retailer and tariff and saves their original values`, async t => {
    const retailer = `Comercializadora ${energy}`;
    const tariff = `Tarifa ${energy}`;
    const f = await mount(t, undefined, undefined, {
      comercializadoras: [{ nombre: retailer }],
      [`tarifas_${suffix}`]: [{ nombre: tariff, comercializadora_nombre: retailer }],
    });
    await f.view.openNewRenewalDialogFromHistory({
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
  let resolveClients, notifyWaiting;
  const pending = new Promise(resolve => {
    resolveClients = resolve;
  });
  const waiting = new Promise(resolve => {
    notifyWaiting = resolve;
  });
  const f = await mount(t, undefined, () => {
    notifyWaiting();
    return pending;
  });
  const opening = f.view.openNewRenewalDialogFromHistory({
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
  let resolveRetailers, notifyWaiting;
  const pending = new Promise(resolve => {
    resolveRetailers = resolve;
  });
  const waiting = new Promise(resolve => {
    notifyWaiting = resolve;
  });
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
  await f.view.openNewRenewalDialogFromHistory({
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
  let resolvePoints, notifyWaiting;
  const pending = new Promise(resolve => {
    resolvePoints = resolve;
  });
  const waiting = new Promise(resolve => {
    notifyWaiting = resolve;
  });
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
const origin = { cliente_nombre: 'Veeam', cliente_cups: otroGas, tipo_energia: 'GAS' };

test('una firma identifica al cliente por su id y conserva la oferta guardada aunque el catálogo haya cambiado', async t => {
  const f = await mount(t, undefined, () => homonyms);
  await f.view.openNewRenewalDialogFromHistory({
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
  await f.view.openNewRenewalDialogFromHistory({ ...origin, datos_cliente_json: '{"clientId":2}' });
  assert.equal(f.get('manual-ren-client-search').value, 'Otro cliente');
  assert.equal(f.get('manual-ren-cups').value, otroGas);
  await f.view.openNewRenewalDialogFromHistory({
    ...origin,
    cliente_cups: gasCentral,
    datos_cliente_json: '{"clientId":9}',
  });
  await f.save();
  assert.equal(f.get('manual-ren-client-id').value, '');
  assert.equal(f.inserts.length, 0);
});

test('una firma antigua entre homónimos se resuelve por el único CUPS y energía compatibles', async t => {
  const f = await mount(t, undefined, () => homonyms);
  await f.view.openNewRenewalDialogFromHistory(origin);
  await f.save();
  assert.deepEqual(f.inserts[0]?.slice(0, 3), [2, 'Gas', otroGas]);
});

test('si dos fichas antiguas coinciden también en el suministro se bloquea el guardado', async t => {
  const f = await mount(
    t,
    () => points[2],
    () => homonyms,
  );
  await f.view.openNewRenewalDialogFromHistory(origin);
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
  const reading = Promise.withResolvers();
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
  const writing = Promise.withResolvers();
  const began = Promise.withResolvers();
  const f = await mount(t);
  const invoke = globalThis.window.__TAURI__.core.invoke;
  globalThis.window.__TAURI__.core.invoke = async (command, args) => {
    if (args.query.includes('INSERT INTO renovaciones')) {
      began.resolve();
      await writing.promise;
    }
    return invoke(command, args);
  };
  const events = [];
  await f.view.openNewRenewalDialogFromHistory(
    { ...origin, cliente_nombre: 'Otro cliente' },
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
  const invoke = globalThis.window.__TAURI__.core.invoke;
  let fail = true;
  globalThis.window.__TAURI__.core.invoke = async (command, args) => {
    if (fail && args.query.includes('INSERT INTO renovaciones')) {
      fail = false;
      throw new Error('No se pudo guardar');
    }
    return invoke(command, args);
  };
  const events = [];
  await f.view.openNewRenewalDialogFromHistory(
    { ...origin, cliente_nombre: 'Otro cliente' },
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

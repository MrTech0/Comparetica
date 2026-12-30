import { mockGlobals, type Invocation } from '../test-support/environment.ts';
import test from 'node:test';
import { html } from '../test-support/page.ts';
import assert from 'node:assert/strict';

const comparisons = [
  {
    id: 1,
    cliente_nombre: 'Consultoría Muñoz',
    cliente_cups: 'ES002100001ALPHA',
    fecha: '2026-10-01',
    estado: 'Aceptada',
    estado_contrato: 'En trámite',
    estado_cobro: 'Cobrado',
    ahorro_luz_anual: 200,
    tipo_energia: 'LUZ',
    comision_total: 20,
  },
  {
    id: 2,
    cliente_nombre: 'Consultoría Muñoz',
    cliente_cups: 'ES003100002BETA',
    fecha: '2026-10-02',
    estado: 'Pendiente de aceptación',
    ahorro_luz_anual: 100,
    tipo_energia: 'GAS',
    comision_total: 100,
  },
  {
    id: 3,
    cliente_nombre: 'Alpha Servicios',
    cliente_cups: 'ES002100003GAMMA',
    fecha: '2026-10-03',
    estado: 'Rechazada',
    ahorro_luz_anual: 300,
    tipo_energia: 'Luz',
    comision_total: 9.5,
  },
  {
    id: 4,
    cliente_nombre: null,
    cliente_cups: null,
    fecha: '2026-09-30',
    ahorro_luz_anual: 0,
    tipo_energia: 'DUAL',
    comision_total: 0,
  },
].map(c => ({ ahorro_gas_anual: 0, ...c }));
let caseId = 0;

type Listener = (e: { target: SearchNode; preventDefault(): void; stopPropagation(): void; key?: string }) => void;
class SearchNode {
  private readonly classes = new Set<string>();
  private readonly listeners = new Map<string, Listener[]>();
  private readonly queries = new Map<string, SearchNode>();
  private _html = '';
  children: SearchNode[] = [];
  dataset = {};
  style = {};
  value = '';
  textContent = '';
  open = false;
  focused = false;
  readonly classList = {
    add: (x: string) => this.classes.add(x),
    remove: (x: string) => this.classes.delete(x),
    contains: (x: string) => this.classes.has(x),
    toggle: (x: string, force?: boolean) => {
      const add = force ?? !this.classes.has(x);
      if (add) this.classes.add(x);
      else this.classes.delete(x);
    },
  };
  addEventListener(type: string, callback: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
  }
  fire(type: string, event: { key?: string } = {}) {
    for (const callback of this.listeners.get(type) || [])
      callback({ target: this, preventDefault() {}, stopPropagation() {}, ...event });
  }
  get listenerCount() {
    return this.listeners.get('input')?.length || 0;
  }
  get innerHTML() {
    return this._html || '';
  }
  set innerHTML(html) {
    this._html = html;
    this.children = [];
  }
  appendChild(child: SearchNode) {
    this.children.push(child);
    return child;
  }
  querySelector(selector: string) {
    const node = this.queries.get(selector) ?? new SearchNode();
    this.queries.set(selector, node);
    return node;
  }
  querySelectorAll(): SearchNode[] {
    return [];
  }
  setAttribute(name: string, value: string) {
    Object.assign(this, { [name]: value });
  }
  getAttribute(name: string): unknown {
    return Reflect.get(this, name);
  }
  contains(target: unknown) {
    return target === this;
  }
  focus() {
    this.focused = true;
  }
}
const element = () => new SearchNode();
type Row = {
  id: number;
  fecha: string | null;
  cliente_nombre: string | null;
  estado?: string | null;
  cliente_cups: string | null;
  tipo_energia: string;
  comision_total: number | null;
  ahorro_luz_anual: number | null;
  ahorro_gas_anual: number | null;
};
async function mount(
  t: import('node:test').TestContext,
  records: Row[] | (() => Row[] | Promise<Row[]>) = comparisons,
) {
  const nodes = new Map<string, SearchNode>();
  const get = (id: string) => {
    const node = nodes.get(id) ?? element();
    nodes.set(id, node);
    return node;
  };
  const tbody = element();
  const container = element();
  const filters = {
    'dropdown-history-estado-filter': Array.from(html.matchAll(/data-estado="([^"]+)"/g), ([, value]) =>
      Object.assign(element(), { 'data-estado': value }),
    ),
    'dropdown-history-contract-filter': ['ALL', 'En trámite'].map(value =>
      Object.assign(element(), { 'data-contract': value }),
    ),
    'dropdown-history-cobro-filter': ['ALL', 'COBRADO', 'PENDIENTE'].map(value =>
      Object.assign(element(), { 'data-cobro': value }),
    ),
  };
  for (const [id, items] of Object.entries(filters)) get(id).querySelectorAll = () => items;
  const document = {
    getElementById: get,
    createElement: element,
    addEventListener() {},
    querySelector: (selector: string) => (selector === '#table-history tbody' ? tbody : container),
    querySelectorAll: () => [],
  };
  const window = {
    addEventListener() {},
    removeEventListener() {},
    __TAURI__: {
      core: {
        invoke: async (...[command, args]: Invocation<'db_select'>) => {
          assert.equal(command, 'db_select');
          if (args.query.startsWith('SELECT id FROM comparativas')) return [];
          assert.match(args.query, /\bFROM comparativas\b/);
          return typeof records === 'function' ? records() : records;
        },
      },
    },
  };
  mockGlobals(t, { document, window });
  const view: typeof import('../src/js/views/history.ts') = await import(
    `../src/js/views/history.ts?column-search-case=${++caseId}`
  );
  await view.initHistoryView();
  const ids = () => tbody.children.map(row => Number(row.innerHTML.match(/data-id="(\d+)"/)?.[1]));
  const search = (column: string, value: string) => {
    const input = get(`search-history-${column}`);
    input.value = value;
    input.fire('input');
  };
  const supply = (value: string) => {
    const select = get('filter-history-type');
    select.value = value;
    select.fire('change');
  };
  return { get, tbody, ids, search, supply, view, filters };
}

test('el filtro Por revisar separa los estados desconocidos de las pendientes y los nulos antiguos', async t => {
  const f = await mount(t, [
    { ...comparisons[0], estado: 'Aceptada ' },
    comparisons[1],
    { ...comparisons[2], estado: null },
  ]);
  const items = f.filters['dropdown-history-estado-filter'];
  const pending = items.find(item => item.getAttribute('data-estado') === 'Pendiente de aceptación');
  assert.ok(pending);
  pending.fire('click');
  assert.deepEqual(f.ids(), [3, 2]);
  const review = items.find(item => item.getAttribute('data-estado') === 'Por revisar');
  assert.ok(review);
  review.fire('click');
  assert.deepEqual(f.ids(), [1]);
  assert.match(f.get('th-history-estado-label').textContent, /por revisar/i);
});

test('el historial normaliza tipos antiguos sin asignar a gas o luz un suministro desconocido', async t => {
  const f = await mount(t, [
    { ...comparisons[0], tipo_energia: ' Gas ' },
    { ...comparisons[1], tipo_energia: 'Desconocido' },
    comparisons[2],
  ]);
  assert.deepEqual(f.ids(), [3, 2, 1]);
  f.supply('LUZ');
  assert.deepEqual(f.ids(), [3]);
  f.supply('GAS');
  assert.deepEqual(f.ids(), [1]);
  f.supply('DUAL');
  assert.deepEqual(f.ids(), []);
});

test('la búsqueda no convierte un nombre ausente en texto', async t => {
  const f = await mount(t);
  f.search('client', 'null');
  assert.deepEqual(f.ids(), []);
});

test('el historial admite comisiones nulas y suma los ahorros de ambos suministros al ordenar', async t => {
  const f = await mount(t, [
    { ...comparisons[0], comision_total: null, ahorro_luz_anual: null, ahorro_gas_anual: 45 },
    { ...comparisons[1], comision_total: 12, tipo_energia: 'DUAL', ahorro_luz_anual: 25, ahorro_gas_anual: 25 },
    { ...comparisons[2], comision_total: 3, ahorro_luz_anual: -12, ahorro_gas_anual: null },
  ]);
  assert.deepEqual(f.ids(), [3, 2, 1]);
  f.get('th-history-savings').fire('click');
  assert.deepEqual(f.ids(), [2, 1, 3]);
  assert.match(f.tbody.children[0].innerHTML, /50,00 €/);
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [2, 3, 1]);
  assert.doesNotMatch(f.tbody.children[2].innerHTML, /NaN/);
});

test('una respuesta de historial antigua no reemplaza los datos de una recarga más reciente', async t => {
  const { promise: older, resolve } = Promise.withResolvers<Row[]>();
  const reads = [comparisons, older, [comparisons[1]]];
  const f = await mount(t, () => {
    const read = reads.shift();
    assert.ok(read);
    return read;
  });
  const first = f.view.initHistoryView();
  await f.view.initHistoryView();
  resolve([comparisons[0]]);
  await first;
  assert.deepEqual(f.ids(), [2]);
});

test('al ordenar por fecha los registros sin fecha válida quedan al final sin ocultar otras filas', async t => {
  const f = await mount(t, [
    { ...comparisons[0], fecha: null },
    comparisons[1],
    comparisons[2],
    { ...comparisons[3], fecha: 'errónea' },
  ]);
  assert.deepEqual(f.ids(), [3, 2, 1, 4]);
  f.get('th-history-date').fire('click');
  assert.deepEqual(f.ids(), [2, 3, 1, 4]);
  assert.doesNotMatch(f.tbody.children[3].innerHTML, /Invalid Date/);
});

test('history client and CUPS searches match only their own column', async t => {
  const f = await mount(t);
  f.search('client', '  MUNOZ  ');
  assert.deepEqual(f.ids(), [2, 1], 'client search ignores case, accents and outer whitespace');
  f.search('client', 'ES002');
  assert.deepEqual(f.ids(), [], 'a client search must not match a CUPS');
  assert.match(f.tbody.innerHTML, /No se encontraron comparativas con los filtros aplicados/);
  f.search('client', '');
  f.search('cups', 'muñoz');
  assert.deepEqual(f.ids(), [], 'a CUPS search must not match a client name');
  f.search('cups', ' es002 ');
  assert.deepEqual(f.ids(), [3, 1]);
});

test('history column searches combine and clearing one preserves the other', async t => {
  const f = await mount(t);
  f.search('client', 'Muñoz');
  f.search('cups', '0021');
  assert.deepEqual(f.ids(), [1]);
  assert.equal(f.get('history-client-search').classList.contains('is-filtered'), true);
  assert.equal(f.get('history-cups-search').classList.contains('is-filtered'), true);
  f.get('btn-clear-history-client').fire('click');
  assert.equal(f.get('search-history-client').value, '');
  assert.deepEqual(f.ids(), [3, 1]);
  assert.equal(f.get('history-client-search').classList.contains('is-filtered'), false);
  assert.equal(f.get('search-history-cups').value, '0021');
  f.get('btn-clear-history-cups').fire('click');
  assert.deepEqual(f.ids(), [3, 2, 1, 4]);
});

test('history column search preserves status filtering and date or savings ordering', async t => {
  const f = await mount(t);
  f.search('client', 'Muñoz');
  f.get('th-history-date').fire('click');
  assert.deepEqual(f.ids(), [1, 2]);
  f.get('th-history-savings').fire('click');
  assert.deepEqual(f.ids(), [1, 2]);
  f.filters['dropdown-history-estado-filter'][1].fire('click');
  assert.deepEqual(f.ids(), [1]);
  f.search('cups', 'BETA');
  assert.deepEqual(f.ids(), []);
  f.filters['dropdown-history-estado-filter'][0].fire('click');
  assert.deepEqual(f.ids(), [2]);
});

test('history search disclosures focus the field and Escape closes without clearing its filter', async t => {
  const f = await mount(t);
  const details = f.get('history-client-search');
  details.open = true;
  details.fire('toggle');
  assert.equal(f.get('search-history-client').focused, true);
  f.search('client', 'Muñoz');
  f.get('search-history-client').fire('keydown', { key: 'Escape' });
  assert.equal(details.open, false);
  assert.equal(details.querySelector('summary').focused, true);
  assert.deepEqual(f.ids(), [2, 1]);
  assert.equal(details.classList.contains('is-filtered'), true);
});

test('reentering history resets both searches without installing duplicate input handlers', async t => {
  const f = await mount(t);
  f.search('client', 'Muñoz');
  f.search('cups', 'BETA');
  f.get('history-client-search').open = true;
  await f.view.initHistoryView();
  assert.equal(f.get('search-history-client').value, '');
  assert.equal(f.get('search-history-cups').value, '');
  assert.equal(f.get('history-client-search').open, false);
  assert.equal(f.get('history-client-search').classList.contains('is-filtered'), false);
  assert.deepEqual(f.ids(), [3, 2, 1, 4]);
  assert.equal(f.get('search-history-client').listenerCount, 1);
});

test('history supply filter selects electricity, gas and dual comparisons', async t => {
  const f = await mount(t);
  f.supply('LUZ');
  assert.deepEqual(f.ids(), [3, 1], 'legacy mixed-case supply names still match');
  f.supply('GAS');
  assert.deepEqual(f.ids(), [2]);
  f.supply('DUAL');
  assert.deepEqual(f.ids(), [4]);
  f.supply('ALL');
  assert.deepEqual(f.ids(), [3, 2, 1, 4]);
});

test('history supply filter combines with both searches and all status filters', async t => {
  const f = await mount(t);
  f.search('client', 'Muñoz');
  f.search('cups', 'ALPHA');
  f.filters['dropdown-history-estado-filter'][1].fire('click');
  f.filters['dropdown-history-contract-filter'][1].fire('click');
  f.filters['dropdown-history-cobro-filter'][1].fire('click');
  f.supply('GAS');
  assert.deepEqual(f.ids(), []);
  assert.match(f.tbody.innerHTML, /No se encontraron comparativas con los filtros aplicados/);
  f.supply('LUZ');
  assert.deepEqual(f.ids(), [1]);
  f.supply('ALL');
  assert.deepEqual(f.ids(), [1], 'clearing type preserves the other filters');
});

test('history commission sorting is numeric in both directions, including zero amounts', async t => {
  const f = await mount(t);
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [2, 1, 3, 4]);
  assert.equal(f.get('th-history-commission-sort-icon').textContent, '↓');
  assert.equal(f.get('th-history-commission').getAttribute('aria-sort'), 'descending');
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [4, 3, 1, 2]);
  assert.equal(f.get('th-history-commission-sort-icon').textContent, '↑');
  assert.equal(f.get('th-history-commission').getAttribute('aria-sort'), 'ascending');
});

test('date, savings and commission sorting replace each other while preserving filters', async t => {
  const f = await mount(t);
  f.get('btn-history-commission-sort').fire('click');
  f.supply('LUZ');
  assert.deepEqual(f.ids(), [1, 3]);
  f.get('th-history-savings').fire('click');
  assert.deepEqual(f.ids(), [3, 1]);
  assert.equal(f.get('th-history-commission-sort-icon').textContent, '↕');
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [1, 3]);
  assert.equal(f.get('th-history-savings-sort-icon').textContent, '↕');
  f.get('th-history-date').fire('click');
  assert.deepEqual(f.ids(), [3, 1]);
  assert.equal(f.get('th-history-date').getAttribute('aria-sort'), 'descending');
  f.get('th-history-date').fire('click');
  assert.deepEqual(f.ids(), [1, 3]);
  f.supply('ALL');
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [2, 1, 3, 4]);
  f.search('cups', 'ES002');
  assert.deepEqual(f.ids(), [1, 3]);
});

test('reentering history preserves type and sorting without duplicate sort handlers', async t => {
  const f = await mount(t);
  f.supply('LUZ');
  f.get('btn-history-commission-sort').fire('click');
  await f.view.initHistoryView();
  assert.deepEqual(f.ids(), [1, 3]);
  assert.equal(f.get('filter-history-type').value, 'LUZ');
  f.get('btn-history-commission-sort').fire('click');
  assert.deepEqual(f.ids(), [3, 1], 'one click reverses the order exactly once');
  f.supply('GAS');
  assert.deepEqual(f.ids(), [2]);
});

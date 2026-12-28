import { elementsById, mockGlobals, type Invocation } from '../test-support/environment.ts';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
class CalendarElement {
  children: CalendarElement[] = [];
  style = {};
  listeners: Record<string, ((event?: { currentTarget: CalendarElement }) => void)[]> = {};
  classList = { add() {}, remove() {} };
  value = '';
  textContent = '';
  disabled = false;
  private _html = '';
  addEventListener(type: string, callback: (event?: { currentTarget: CalendarElement }) => void) {
    (this.listeners[type] ||= []).push(callback);
  }
  click() {
    for (const callback of this.listeners.click || []) callback({ currentTarget: this });
  }
  appendChild(child: CalendarElement) {
    this.children.push(child);
    return child;
  }
  querySelectorAll() {
    return [];
  }
  get innerHTML() {
    return this._html || '';
  }
  set innerHTML(value: string) {
    this._html = value;
    this.children = [];
  }
}
const element = () => new CalendarElement();

test('calendar navigation visits every month when today is the 31st', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 7, 31, 12).getTime() });
  const get = elementsById(element);
  mockGlobals(t, {
    document: {
      readyState: 'loading',
      getElementById: get,
      createElement: element,
      addEventListener() {},
    },
    localStorage: { getItem: () => null },
    window: {
      __TAURI__: {
        core: {
          invoke: async (command: string, { query }: { query: string }) => {
            if (command !== 'db_select') throw new Error(`Unexpected command: ${command}`);
            if (query.includes('FROM ajustes')) return [{ valor: '{"critical":30,"warning":60,"radar":90}' }];
            if (query.includes('FROM clientes c')) return [];
            if (query.includes('FROM renovaciones r')) return [];
            throw new Error(`Unexpected query: ${query}`);
          },
        },
      },
    },
  });
  const path = '../src/js/views/renewals.ts?calendar-navigation-test';
  const { initRenewalsView }: typeof import('../src/js/views/renewals.ts') = await import(path);
  await initRenewalsView();
  get('btn-renewals-view-calendar').click();
  get('btn-calendar-today').click();
  const month = () => get('calendar-month-year-title').textContent;
  assert.equal(month(), 'Agosto 2027');

  get('btn-calendar-next-month').click();
  assert.equal(month(), 'Septiembre 2027');
  get('btn-calendar-next-month').click();
  assert.equal(month(), 'Octubre 2027');
  get('btn-calendar-prev-month').click();
  assert.equal(month(), 'Septiembre 2027');
  get('btn-calendar-prev-month').click();
  assert.equal(month(), 'Agosto 2027');

  get('btn-calendar-next-month').click();
  get('btn-calendar-today').click();
  assert.equal(month(), 'Agosto 2027');

  t.mock.timers.setTime(new Date(2026, 8, 15, 12).getTime());
  get('btn-calendar-today').click();
  assert.equal(month(), 'Septiembre 2026');
  get('btn-calendar-next-month').click();
  assert.equal(month(), 'Octubre 2026');
});

let caseId = 0;
type Rows = ReturnType<typeof renewal>[];
async function mount(
  t: TestContext,
  rows: Rows | (() => Rows | Promise<Rows>),
  thresholds = { critical: 30, warning: 60, radar: 90 },
) {
  const get = elementsById(element);
  mockGlobals(t, {
    document: { readyState: 'complete', getElementById: get, createElement: element, addEventListener() {} },
    window: {
      __TAURI__: {
        core: {
          invoke: async (...[command, { query }]: Invocation<'db_select'>) => {
            assert.equal(command, 'db_select');
            if (query.includes('FROM ajustes')) return [{ valor: JSON.stringify(thresholds) }];
            if (query.includes('FROM renovaciones')) return typeof rows === 'function' ? rows() : rows;
            if (query.includes('FROM clientes')) return [];
            throw new Error(query);
          },
        },
      },
    },
  });
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 1, 0, 15).getTime() });
  const view: typeof import('../src/js/views/renewals.ts') = await import(
    `../src/js/views/renewals.ts?expiry-test=${++caseId}`
  );
  await view.initRenewalsView();
  const list = () => get('renewals-tbody').children.map(row => row.innerHTML);
  const filter = (status: string) => {
    const select = get('filter-renewals-status');
    select.value = status;
    for (const fn of select.listeners.change) fn();
    return list();
  };
  return { get, view, list, filter };
}

function renewal(id: number, fecha_vencimiento: string | number, estado_renovacion = 'Pendiente') {
  return {
    id,
    cliente_nombre: 'Cliente ' + id,
    cliente_cif: 'A' + id,
    fecha_firma: '2026-01-01',
    fecha_vencimiento,
    estado_renovacion,
  };
}

test('la lista y los indicadores distinguen las fechas fuera de aviso, las canceladas y las renovadas', async t => {
  const f = await mount(t, [
    renewal(1, '2027-10-25'),
    renewal(2, '2027-01-05', 'Renovado'),
    renewal(3, '2027-01-05', 'Cancelado'),
  ]);
  assert.match(f.list()[0], /Pendiente/);
  assert.doesNotMatch(f.list()[0], /✅ Renovado/);
  assert.match(f.list()[2], /Cancelado/);
  assert.equal(f.get('renewals-kpi-total').textContent, '3');
  assert.equal(f.get('renewals-kpi-done').textContent, '1');
  assert.equal(f.get('renewals-kpi-critical').textContent, '0');
  assert.equal(f.get('renewals-kpi-pending').textContent, '1');
  for (const [status, id] of [
    ['DONE', 2],
    ['PENDING', 1],
    ['CANCELLED', 3],
  ] as const) {
    const filtered = f.filter(status);
    assert.equal(filtered.length, 1);
    assert.match(filtered[0], new RegExp('Cliente ' + id));
  }
  assert.doesNotMatch(f.list()[0], /btn-action-mark-done/);
});

test('la fecha local y los límites configurados coinciden en los filtros, el aviso y los totales', async t => {
  const f = await mount(
    t,
    [
      '2026-12-31',
      '2027-01-01',
      '2027-01-03',
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
    ].map((d, i) => renewal(i + 1, d)),
    { critical: 2, warning: 4, radar: 6 },
  );
  assert.match(f.list()[1], />0 días</);
  assert.equal(f.get('renewals-badge').textContent, '3');
  for (const [key, expected] of [
    ['CRITICAL', [1, 2, 3]],
    ['WARNING', [4, 5]],
    ['RADAR', [6, 7]],
    ['PENDING', [8]],
  ] as const) {
    assert.deepEqual(
      f.filter(key).map(row => Number(row.match(/Cliente (\d+)/)?.[1])),
      expected,
    );
    assert.equal(f.get('renewals-kpi-' + key.toLowerCase()).textContent, String(expected.length));
  }
});

test('una fecha inexistente no activa alertas ni aparece como un vencimiento válido', async t => {
  const f = await mount(t, [renewal(1, '2027-02-29'), renewal(2, 'sin fecha')]);
  assert.equal(f.filter('WARNING').length, 0);
  assert.equal(f.filter('INVALID').length, 2);
  for (const row of f.list()) {
    assert.match(row, /Fecha inválida/);
    assert.doesNotMatch(row, /NaN|Invalid Date|✅ Renovado/);
  }
});

test('el calendario y el detalle diario conservan pendientes y cancelaciones sin marcarlas como renovadas', async t => {
  const f = await mount(t, [
    renewal(1, '2027-05-01'),
    renewal(2, '2027-05-01', 'Renovado'),
    renewal(3, '2027-05-02', 'Cancelado'),
  ]);
  f.get('btn-renewals-view-calendar').click();
  for (let i = 0; i < 4; i++) f.get('btn-calendar-next-month').click();
  const events = f.get('renewals-calendar-grid').children.filter(el => el.listeners.click);
  assert.equal(events.length, 2);
  assert.match(events[0].innerHTML, /calendar-count-badge pending/);
  assert.match(events[1].innerHTML, /calendar-count-badge cancelled/);
  events[0].click();
  const detail = f.get('calendar-day-renewals-tbody').children;
  assert.match(detail[0].innerHTML, /Pendiente/);
  assert.match(detail[1].innerHTML, /✅ Renovado/);
  assert.doesNotMatch(detail[1].innerHTML, /btn-day-mark-done/);
});

test('la paginación vuelve al inicio cuando se filtra la lista', async t => {
  const f = await mount(
    t,
    Array.from({ length: 26 }, (_, i) => renewal(i + 1, '2027-01-15', i === 0 ? 'Renovado' : 'Pendiente')),
  );
  assert.equal(f.list().length, 25);
  f.get('btn-next-page-renewals').click();
  assert.match(f.list()[0], /Cliente 26/);
  assert.equal(f.get('btn-next-page-renewals').disabled, true);
  assert.match(f.filter('DONE')[0], /Cliente 1</);
  assert.equal(f.get('btn-prev-page-renewals').disabled, true);
});

test('una carga anterior no reemplaza los vencimientos leídos tras una actualización', async t => {
  const pending = Promise.withResolvers<Rows>();
  const began = Promise.withResolvers<void>();
  const reads = [
    [],
    () => {
      began.resolve();
      return pending.promise;
    },
    [renewal(2, '2027-01-10')],
  ];
  const f = await mount(t, () => {
    const result = reads.shift();
    assert.ok(result);
    return typeof result === 'function' ? result() : result;
  });
  const first = f.view.refreshRenewals();
  await began.promise;
  await f.view.refreshRenewals();
  pending.resolve([renewal(1, '2027-01-03')]);
  await first;
  assert.match(f.list()[0], /Cliente 2/);
});

test('una fecha numérica antigua no impide abrir el resto de la tabla', async t => {
  const f = await mount(t, [renewal(1, 20270229), renewal(2, '2027-01-03')]);
  assert.equal(f.list().length, 2);
  assert.match(f.list()[0], /Fecha inválida/);
  assert.equal(f.get('renewals-kpi-critical').textContent, '1');
});

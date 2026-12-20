import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initHomeView } from '../src/js/views/home.ts';

class MarketElement {
  style: Record<string, string> = {};
  children: MarketElement[] = [];
  disabled = false;
  declare hidden: boolean;
  declare innerText: string;
  private _html = '';
  declare onClick: () => Promise<void>;
  addEventListener(type: string, handler: () => Promise<void>) {
    if (type === 'click') this.onClick = handler;
  }
  click(): Promise<void> | undefined {
    if (!this.disabled) return this.onClick();
    return undefined;
  }
  appendChild(child: MarketElement) {
    this.children.push(child);
    return child;
  }
  set innerHTML(value) {
    this._html = value;
    this.children = [];
  }
  get innerHTML() {
    return this._html || '';
  }
}
const element = () => new MarketElement();

function marketResponse({
  pvpc = 100,
  spot = 80,
  day = '2026-09-29',
}: { pvpc?: number | null; spot?: number | string | null; day?: string } = {}) {
  const values = (value: unknown) => [{ value, datetime: day + 'T10:00:00' }];
  const included = [{ id: '1001', type: 'PVPC', attributes: { values: values(pvpc) } }];
  if (spot !== null) included.push({ id: '600', type: 'spot', attributes: { values: values(spot) } });
  return Response.json({ included });
}

async function offline(): Promise<never> {
  throw new TypeError('Sin conexión');
}

function setupMarket(t: import('node:test').TestContext, fetchPrices: typeof fetch = async () => marketResponse()) {
  const nodes = new Map<string, MarketElement>();
  const get = (id: string) => {
    const node = nodes.get(id) ?? element();
    nodes.set(id, node);
    return node;
  };
  mockGlobals(t, { document: { getElementById: get, createElement: element } });
  const request = t.mock.method(globalThis, 'fetch', fetchPrices);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});

  const view = {
    request,
    pvpc: get('market-avg-kwh'),
    spot: get('market-avg-mwh'),
    breakdown: get('market-hourly-breakdown'),
    grid: get('market-hourly-grid'),
    date: get('home-date-label'),
    sync: get('market-sync-time'),
    loader: get('market-loader'),
    error: get('market-error'),
    refresh: get('refresh-market-btn'),
  };
  view.date.innerText = 'Cargando fecha...';
  view.pvpc.innerText = view.spot.innerText = 'Cargando...';
  return view;
}

function assertUnavailable(view: ReturnType<typeof setupMarket>) {
  assert.equal(view.pvpc.innerText, 'No disponible');
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.date.innerText, 'Precios no disponibles');
  assert.equal(view.sync.innerText, '');
  assert.equal(view.grid.children.length, 0);
  assert.equal(view.breakdown.hidden, true);
  assert.equal(view.loader.style.display, 'none');
  assert.equal(view.error.style.display, 'block');
  assert.equal(view.refresh.disabled, false);
}

test('Inicio indica que el precio mayorista no está disponible cuando REE omite el indicador', async t => {
  const view = setupMarket(t, async () => marketResponse({ spot: null }));
  await initHomeView();
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.pvpc.innerText, '0,10000 €/kWh');
  assert.equal(view.grid.children.length, 1);
  assert.equal(view.breakdown.hidden, false);
  assert.equal(view.error.style.display, 'none');
});

test('Inicio conserva el precio mayorista real cuando REE lo proporciona', async t => {
  const view = setupMarket(t);
  await initHomeView();
  assert.equal(view.spot.innerText, '80,00 €/MWh');
});

test('sin conexión al arrancar se agotan ambos intentos y termina la carga', async t => {
  const view = setupMarket(t, offline);
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 2);
  assertUnavailable(view);
});

test('una actualización fallida descarta todos los datos anteriores y permite recuperarse', async t => {
  const view = setupMarket(t);
  await initHomeView();
  assert.match(view.sync.innerText, /^Sincronizado/);
  assert.equal(view.grid.children.length, 1);

  view.request.mock.mockImplementation(offline);
  await view.refresh.click();
  assertUnavailable(view);

  view.request.mock.mockImplementation(async () => marketResponse({ pvpc: 150, spot: 90 }));
  await view.refresh.click();
  assert.equal(view.pvpc.innerText, '0,15000 €/kWh');
  assert.equal(view.spot.innerText, '90,00 €/MWh');
  assert.match(view.sync.innerText, /^Sincronizado/);
  assert.match(view.date.innerText, /\d{4}/);
  assert.equal(view.grid.children.length, 1);
  assert.match(view.grid.children[0].innerHTML, /0\.15000 €/);
  assert.equal(view.breakdown.hidden, false);
  assert.equal(view.loader.style.display, 'none');
  assert.equal(view.error.style.display, 'none');
  assert.equal(view.refresh.disabled, false);
});

test('durante una consulta no se muestran datos antiguos ni se solapan actualizaciones', async t => {
  const view = setupMarket(t);
  await initHomeView();
  const pending = view.refresh.click();
  view.refresh.click();
  assert.equal(view.request.mock.callCount(), 2);
  assert.equal(view.refresh.disabled, true);
  assert.equal(view.pvpc.innerText, 'Cargando...');
  assert.equal(view.spot.innerText, 'Cargando...');
  assert.equal(view.date.innerText, 'Cargando fecha...');
  assert.equal(view.sync.innerText, '');
  assert.equal(view.grid.children.length, 0);
  assert.equal(view.breakdown.hidden, true);
  assert.equal(view.loader.style.display, 'block');
  await pending;
  assert.equal(view.refresh.disabled, false);
});

// En Madrid, restar 24 horas en estos instantes saltaría un día en marzo y repetiría el día actual en octubre.
for (const [now, yesterday, label] of [
  ['2026-03-30T00:15:00', '2026-03-29', '29 de marzo de 2026'],
  ['2026-10-25T23:30:00', '2026-10-24', '24 de octubre de 2026'],
]) {
  test(`el respaldo de REE usa el día natural anterior desde ${now}`, async t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(now).getTime() });
    const view = setupMarket(t, async () => marketResponse({ day: yesterday }));
    view.request.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
    await initHomeView();
    const dates = view.request.mock.calls.map(call =>
      new URL(String(call.arguments[0])).searchParams.get('start_date'),
    );
    assert.deepEqual(dates, [now.slice(0, 10) + 'T00:00', yesterday + 'T00:00']);
    assert.ok(view.date.innerText.endsWith(label + ' (Precios de ayer)'));
    assert.equal(view.pvpc.innerText, '0,10000 €/kWh');
    assert.equal(view.spot.innerText, '80,00 €/MWh');
    assert.equal(view.error.style.display, 'none');
    assert.equal(view.refresh.disabled, false);
  });
}

test('un PVPC nulo no se convierte en precio cero y se consulta el día anterior', async t => {
  let count = 0;
  const view = setupMarket(t, async () => marketResponse({ pvpc: count++ ? 93 : null }));
  await initHomeView();
  assert.equal(count, 2);
  assert.equal(view.pvpc.innerText, '0,09300 €/kWh');
  assert.match(view.date.innerText, /ayer/);
});
test('un indicador de mercado incompleto no invalida el PVPC disponible', async t => {
  const view = setupMarket(t, async () => marketResponse({ pvpc: 130, spot: 'sin dato' }));
  await initHomeView();
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.pvpc.innerText, '0,13000 €/kWh');
});

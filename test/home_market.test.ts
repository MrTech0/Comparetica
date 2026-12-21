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

function setupMarket(
  t: import('node:test').TestContext,
  fetchPrices: typeof fetch = async () => marketResponse(),
  now = '2026-09-29T12:00:00',
) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(now).getTime() });
  const nodes = new Map<string, MarketElement>();
  const get = (id: string) => {
    const node = nodes.get(id) ?? element();
    nodes.set(id, node);
    return node;
  };
  mockGlobals(t, { document: { getElementById: get, createElement: element } });
  const request = t.mock.method(globalThis, 'fetch', fetchPrices);
  const warn = t.mock.method(console, 'warn', () => {});
  const logError = t.mock.method(console, 'error', () => {});

  const view = {
    request,
    warn,
    logError,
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
    const view = setupMarket(t, async () => marketResponse({ day: yesterday }), now);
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
  const view = setupMarket(t, async () => marketResponse({ day: '2026-09-28', pvpc: 93 }));
  view.request.mock.mockImplementationOnce(async () => marketResponse({ pvpc: null }));
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 2);
  assert.equal(view.pvpc.innerText, '0,09300 €/kWh');
  assert.match(view.date.innerText, /ayer/);
});
test('un indicador de mercado incompleto no invalida el PVPC disponible', async t => {
  const view = setupMarket(t, async () => marketResponse({ pvpc: 130, spot: 'sin dato' }));
  await initHomeView();
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.pvpc.innerText, '0,13000 €/kWh');
});

const morning = '2026-09-29T10:00:00.000+02:00';
const noon = '2026-09-29T12:00:00.000+02:00';
const indicator = (id: string, values: unknown) => ({ id, attributes: { values } });

test('un indicador roto o repetido no oculta los precios válidos del día', async t => {
  const view = setupMarket(t, async () =>
    Response.json({
      included: [
        null,
        { type: 'otro' },
        indicator('1001', []),
        indicator('600', 'sin datos'),
        indicator('1001', [
          { value: 0, datetime: morning },
          { value: 150, datetime: noon },
        ]),
        { type: 'Precio mercado SPOT', attributes: { values: [{ value: -7.5, datetime: morning }] } },
      ],
    }),
  );
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 1);
  assert.equal(view.pvpc.innerText, '0,07500 €/kWh');
  assert.equal(view.spot.innerText, '-7,50 €/MWh');
  assert.equal(view.grid.children.length, 2);
  assert.doesNotMatch(view.date.innerText, /ayer/);
});

test('la serie mayorista de otro día o con registros inválidos no afecta a la media ni a las horas del PVPC', async t => {
  const invalid = [
    { value: 90, datetime: '2026-09-28T10:00:00+02:00' },
    { value: 90, datetime: '2026-02-31T10:00:00+01:00' },
    { value: 90, datetime: morning },
    { value: '90', datetime: noon },
    { value: null, datetime: noon },
  ];
  const payload = (bad: unknown) =>
    Response.json({
      included: [
        { type: 'PVPC', attributes: { values: [{ value: 115, datetime: morning }] } },
        indicator('600', [{ value: 35, datetime: morning }, bad]),
      ],
    });
  const view = setupMarket(t, async () => payload(invalid[0]));
  for (const [index, bad] of invalid.entries()) {
    view.request.mock.mockImplementation(async () => payload(bad));
    if (index === 0) await initHomeView();
    else await view.refresh.click();
    assert.equal(view.request.mock.callCount(), index + 1);
    assert.equal(view.pvpc.innerText, '0,11500 €/kWh');
    assert.equal(view.spot.innerText, 'No disponible');
    assert.equal(view.grid.children.length, 1);
    assert.equal(view.error.style.display, 'none');
  }
});

test('una etiqueta contradictoria no permite mostrar el precio mayorista como PVPC', async t => {
  const view = setupMarket(t, async () =>
    Response.json({
      included: [
        { ...indicator('600', [{ value: 20, datetime: morning }]), type: 'PVPC' },
        { ...indicator('1001', [{ value: 110, datetime: morning }]), type: 'PVPC' },
      ],
    }),
  );
  await initHomeView();
  assert.equal(view.pvpc.innerText, '0,11000 €/kWh');
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.request.mock.callCount(), 1);
});

test('el PVPC de otra fecha no se anuncia como precio de hoy', async t => {
  const view = setupMarket(t, async () => marketResponse({ day: '2026-09-28', pvpc: 99 }));
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 2);
  assert.match(view.date.innerText, /28 de septiembre de 2026 \(Precios de ayer\)/);
  assert.equal(view.pvpc.innerText, '0,09900 €/kWh');
});

test('un día imposible o una hora duplicada no producen una media parcial', async t => {
  const view = setupMarket(t, async () => marketResponse({ day: '2026-02-30' }), '2026-03-02T12:00:00');
  view.request.mock.mockImplementationOnce(async () =>
    Response.json({
      included: [
        indicator('1001', [
          { value: 10, datetime: '2026-03-02T02:00:00+01:00' },
          { value: 90, datetime: '2026-03-02T02:00:00+01:00' },
        ]),
      ],
    }),
  );
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 2);
  assertUnavailable(view);
});

test('el cambio de hora de octubre mantiene las dos horas locales con distinto desplazamiento', async t => {
  const view = setupMarket(
    t,
    async () =>
      Response.json({
        included: [
          indicator('1001', [
            { value: 40, datetime: '2026-10-25T02:00:00.000+02:00' },
            { value: 70, datetime: '2026-10-25T02:00:00.000+01:00' },
          ]),
        ],
      }),
    '2026-10-25T12:00:00',
  );
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 1);
  assert.equal(view.grid.children.length, 2);
  assert.equal(view.pvpc.innerText, '0,05500 €/kWh');
});

test('el JSON ilegible no se vuelca en los diagnósticos ni deja cifras en pantalla', async t => {
  const view = setupMarket(t, async () => new Response('PRIVADO'));
  await initHomeView();
  assertUnavailable(view);
  const logs = [...view.warn.mock.calls, ...view.logError.mock.calls].flatMap(call => call.arguments).map(String);
  assert.doesNotMatch(logs.join(' '), /PRIVADO/);
});

test('el desbordamiento de la media mayorista deja disponible el PVPC sin mostrar infinito', async t => {
  const view = setupMarket(t, async () =>
    Response.json({
      included: [
        indicator('1001', [{ value: 0, datetime: morning }]),
        indicator('600', [
          { value: 1e308, datetime: morning },
          { value: 1e308, datetime: noon },
        ]),
      ],
    }),
  );
  await initHomeView();
  assert.equal(view.spot.innerText, 'No disponible');
  assert.equal(view.pvpc.innerText, '0,00000 €/kWh');
  assert.equal(view.request.mock.callCount(), 1);
});

test('el desglose horario no presenta un cuarto de hora como un precio PVPC de una hora entera', async t => {
  const view = setupMarket(t, async () =>
    Response.json({
      included: [
        indicator('1001', [{ value: 70, datetime: '2026-09-28T10:00:00+02:00' }]),
        indicator('600', [
          { value: 0, datetime: '2026-09-28T10:00:00+02:00' },
          { value: -2, datetime: '2026-09-28T10:15:00+02:00' },
        ]),
      ],
    }),
  );
  view.request.mock.mockImplementationOnce(async () =>
    Response.json({
      included: [
        indicator('1001', [
          { value: 20, datetime: morning },
          { value: 90, datetime: '2026-09-29T10:15:00+02:00' },
        ]),
      ],
    }),
  );
  await initHomeView();
  assert.equal(view.request.mock.callCount(), 2);
  assert.match(view.date.innerText, /ayer/);
  assert.equal(view.grid.children.length, 1);
  assert.equal(view.pvpc.innerText, '0,07000 €/kWh');
  assert.equal(view.spot.innerText, '-1,00 €/MWh');
});

test('una respuesta de error o sin lista de indicadores agota el respaldo sin conservar datos antiguos', async t => {
  const view = setupMarket(t);
  await initHomeView();
  assert.equal(view.grid.children.length, 1);
  view.request.mock.mockImplementationOnce(async () => Response.json({ errors: [{ detail: 'Sin datos' }] }));
  view.request.mock.mockImplementationOnce(async () => Response.json({ included: {} }));
  await view.refresh.click();
  assert.equal(view.request.mock.callCount(), 3);
  assertUnavailable(view);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { element } from './helpers/pagination_dom.js';

let caseId = 0;

function tariffs(count, energy) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1, nombre: `Tarifa ${String(index + 1).padStart(2, '0')}`, comercializadora_id: 1, comercializadora_nombre: 'Demo',
    tipo_tarifa: energy === 'luz' ? (index < 30 ? '2.0TD' : '3.0TD') : (index < 30 ? 'RL.1' : 'RL.2'),
    creado_en: index < 30 ? '2026-10-01 12:00:00' : '2026-09-01 12:00:00',
    potencia_p1: 36.5, potencia_p2: 18.25, potencia_p3: 0, potencia_p4: 0, potencia_p5: 0, potencia_p6: 0,
    energia_p1: .15, energia_p2: .12, energia_p3: .1, energia_p4: 0, energia_p5: 0, energia_p6: 0, excedente: 0,
    termino_fijo: 8, termino_variable: .05, comision_tramos_consumo: null, comision_tramos_potencia: null, notas: 'Original'
  }));
}

async function mount(t, count = 51, retailerCount = 1) {
  const original = { document: globalThis.document, window: globalThis.window };
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const records = { luz: tariffs(count, 'luz'), gas: tariffs(count, 'gas') };
  const retailers = Array.from({ length: retailerCount }, (_, i) => ({ id: i + 1, nombre: `Comercializadora ${String(i + 1).padStart(2, '0')}`, creado_en: '2026-10-01' }));
  const failure = { luz: false, gas: false };
  for (const prefix of ['light', 'gas']) get(`filter-${prefix}-type`).value = 'ALL';
  globalThis.document = {
    getElementById: id => id.startsWith('dialog-confirm') ? null : get(id), createElement: element, addEventListener() {},
    querySelector: selector => selector.startsWith('#table-') ? get(selector) : null, querySelectorAll: () => []
  };
  globalThis.window = { __TAURI__: { core: { invoke: async (command, args) => {
    if (command === 'db_select') {
      if (args.query.includes('FROM comercializadoras')) return retailers;
      for (const energy of ['luz', 'gas']) {
        if (args.query.includes(`FROM tarifas_${energy}`)) {
          if (failure[energy]) throw new Error('Lectura no disponible');
          return records[energy];
        }
      }
    }
    if (command === 'db_execute') {
      if (args.query.startsWith('DELETE FROM comercializadoras')) {
        const index = retailers.findIndex(item => item.id === args.params[0]);
        assert.ok(index >= 0);
        retailers.splice(index, 1);
        for (const energy of ['luz', 'gas']) records[energy] = records[energy].filter(item => item.comercializadora_id !== args.params[0]);
        return {};
      }
      if (args.query.startsWith('INSERT INTO comercializadoras')) {
        retailers.push({ id: Math.max(0, ...retailers.map(item => item.id)) + 1, nombre: args.params[0], creado_en: '2026-10-01' });
        return {};
      }
      for (const energy of ['luz', 'gas']) {
        if (args.query.startsWith(`DELETE FROM tarifas_${energy}`)) {
          records[energy] = records[energy].filter(record => record.id !== args.params[0]);
          return {};
        }
        if (args.query.startsWith(`UPDATE tarifas_${energy}`)) {
          const record = records[energy].find(record => record.id === args.params.at(-1));
          assert.ok(record, 'debe actualizarse una tarifa existente');
          record.nombre = args.params[0];
          return {};
        }
      }
    }
    throw new Error(`Consulta inesperada: ${command} ${args.query}`);
  } } } };
  t.after(() => { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const view = await import(`../src/js/views/tariffs.js?pagination-case=${++caseId}`);
  await view.initTariffsView();
  const ids = energy => get(`#table-${energy} tbody`).children.map(row => Number(row.querySelector('.btn-edit').dataset.id));
  return { get, records, retailers, failure, view, ids };
}

test('comercializadoras: muestra páginas de 25 y ajusta la última página tras eliminar un registro', async t => {
  const f = await mount(t, 1, 51);
  const ids = () => f.get('#table-comercializadoras tbody').children.map(row => Number(row.querySelector('.btn-delete').dataset.id));
  assert.equal(ids().length, 25);
  assert.equal(f.get('btn-prev-page-comercializadoras').disabled, true);
  const seen = [...ids()];
  await f.get('btn-next-page-comercializadoras').fire('click');
  assert.equal(ids().length, 25);
  assert.equal(ids()[0], 26);
  seen.push(...ids());
  await f.get('btn-next-page-comercializadoras').fire('click');
  assert.deepEqual(ids(), [51]);
  seen.push(...ids());
  assert.equal(new Set(seen).size, 51);
  assert.equal(f.get('btn-next-page-comercializadoras').disabled, true);
  await f.get('#table-comercializadoras tbody').children[0].querySelector('.btn-delete').fire('click');
  assert.equal(ids().length, 25);
  assert.equal(ids()[0], 26);
  assert.equal(f.get('comercializadoras-page-indicator').textContent, 'Página 2 de 2');
  assert.equal(f.get('comercializadoras-pagination-info').textContent, 'Mostrando 26 - 50 de 50 comercializadoras');
  assert.equal((f.get('dialog-light-com').innerHTML.match(/<option/g) || []).length, 50, 'los selectores conservan el catálogo completo');
  f.get('new-comercializadora-name').value = 'ZZZ Nueva';
  await f.get('add-comercializadora-btn').fire('click');
  assert.equal(f.retailers.length, 51);
  assert.equal(f.get('comercializadoras-page-indicator').textContent, 'Página 2 de 3');
  await f.get('btn-next-page-comercializadoras').fire('click');
  assert.match(f.get('#table-comercializadoras tbody').children[0].innerHTML, /ZZZ Nueva/);
  assert.equal((f.get('dialog-gas-com').innerHTML.match(/<option/g) || []).length, 51);
});

for (const count of [0, 25]) {
  test(`comercializadoras: con ${count} registros no permite avanzar ni retroceder`, async t => {
    const f = await mount(t, 0, count);
    assert.equal(f.get('#table-comercializadoras tbody').children.length, count);
    assert.equal(f.get('btn-prev-page-comercializadoras').disabled, true);
    assert.equal(f.get('btn-next-page-comercializadoras').disabled, true);
    assert.equal(f.get('comercializadoras-pagination-info').textContent, count ? 'Mostrando 1 - 25 de 25 comercializadoras' : 'Mostrando 0 - 0 de 0 comercializadoras');
  });
}

for (const energy of ['luz', 'gas']) {
  const prefix = energy === 'luz' ? 'light' : 'gas';

  test(`${energy}: recorre 51 tarifas en páginas de 25 sin omitir ni repetir registros`, async t => {
    const f = await mount(t);
    assert.equal(f.ids(energy).length, 25);
    assert.equal(f.get(`btn-prev-page-${energy}`).disabled, true);
    const seen = [...f.ids(energy)];
    await f.get(`btn-next-page-${energy}`).fire('click');
    assert.equal(f.ids(energy).length, 25);
    assert.equal(f.ids(energy)[0], 26);
    assert.equal(f.get(`${energy}-pagination-info`).textContent, 'Mostrando 26 - 50 de 51 tarifas');
    seen.push(...f.ids(energy));
    await f.get(`btn-next-page-${energy}`).fire('click');
    assert.deepEqual(f.ids(energy), [51]);
    assert.equal(f.get(`${energy}-page-indicator`).textContent, 'Página 3 de 3');
    assert.equal(f.get(`btn-next-page-${energy}`).disabled, true);
    seen.push(...f.ids(energy));
    assert.equal(new Set(seen).size, 51);
    await f.get(`btn-next-page-${energy}`).fire('click');
    assert.deepEqual(f.ids(energy), [51]);
    await f.get(`btn-prev-page-${energy}`).fire('click');
    assert.equal(f.ids(energy)[0], 26);
    assert.equal(f.ids(energy === 'luz' ? 'gas' : 'luz')[0], 1, 'cada listado conserva su propia página');
  });

  test(`${energy}: filtra todas las tarifas y vuelve a la primera página al cambiar tipo o fechas`, async t => {
    const f = await mount(t);
    await f.get(`btn-next-page-${energy}`).fire('click');
    f.get(`filter-${prefix}-type`).value = energy === 'luz' ? '3.0TD' : 'RL.2';
    await f.get(`filter-${prefix}-type`).fire('change');
    assert.equal(f.ids(energy).length, 21);
    assert.equal(f.ids(energy)[0], 31);
    assert.equal(f.get(`${energy}-page-indicator`).textContent, 'Página 1 de 1');
    f.get(`filter-${prefix}-type`).value = 'ALL';
    await f.get(`filter-${prefix}-type`).fire('change');
    await f.get(`btn-next-page-${energy}`).fire('click');
    const picker = f.get(`filter-${prefix}-date-range-container`)._picker;
    picker.startDate = new Date(2026, 9, 1);
    picker.endDate = new Date(2026, 9, 1);
    await picker.onChangeCallback(picker.startDate, picker.endDate);
    assert.equal(f.ids(energy).length, 25);
    assert.equal(f.ids(energy)[0], 1);
    assert.equal(f.get(`${energy}-page-indicator`).textContent, 'Página 1 de 2');
    await f.get(`btn-next-page-${energy}`).fire('click');
    assert.deepEqual(f.ids(energy), [26, 27, 28, 29, 30]);
  });

  for (const count of [0, 25]) {
    test(`${energy}: con ${count} tarifas no permite navegar fuera de la única página`, async t => {
      const f = await mount(t, count);
      assert.equal(f.ids(energy).length, count);
      assert.equal(f.get(`btn-prev-page-${energy}`).disabled, true);
      assert.equal(f.get(`btn-next-page-${energy}`).disabled, true);
      assert.equal(f.get(`${energy}-pagination-info`).textContent, count ? 'Mostrando 1 - 25 de 25 tarifas' : 'Mostrando 0 - 0 de 0 tarifas');
    });
  }

  test(`${energy}: permite editar en la tercera página y retrocede a la segunda al borrar su última tarifa`, async t => {
    const f = await mount(t);
    await f.get(`btn-next-page-${energy}`).fire('click');
    await f.get(`btn-next-page-${energy}`).fire('click');
    const row = f.get(`#table-${energy} tbody`).children[0];
    await row.querySelector('.btn-edit').fire('click');
    assert.equal(f.get(`dialog-${prefix}-id`).value, 51);
    assert.equal(f.get(`dialog-${prefix}-name`).value, 'Tarifa 51');
    f.get(`dialog-${prefix}-name`).value = 'Tarifa editada';
    await f.get(`dialog-${prefix}-form`).fire('submit');
    assert.equal(f.records[energy].find(record => record.id === 51).nombre, 'Tarifa editada');
    assert.deepEqual(f.ids(energy), [51]);
    await f.get(`#table-${energy} tbody`).children[0].querySelector('.btn-delete').fire('click');
    assert.equal(f.ids(energy).length, 25);
    assert.equal(f.ids(energy)[0], 26);
    assert.equal(f.get(`${energy}-page-indicator`).textContent, 'Página 2 de 2');
    assert.equal(f.get(`${energy}-pagination-info`).textContent, 'Mostrando 26 - 50 de 50 tarifas');
  });

  test(`${energy}: una búsqueda sin resultados limpia el contador y bloquea la navegación`, async t => {
    const f = await mount(t, 26);
    await f.get(`btn-next-page-${energy}`).fire('click');
    f.get(`filter-${prefix}-type`).value = energy === 'luz' ? '3.0TD' : 'RL.2';
    await f.get(`filter-${prefix}-type`).fire('change');
    assert.equal(f.ids(energy).length, 0);
    assert.match(f.get(`#table-${energy} tbody`).innerHTML, /coincidan con los filtros/);
    assert.equal(f.get(`${energy}-pagination-info`).textContent, 'Mostrando 0 - 0 de 0 tarifas');
    assert.equal(f.get(`btn-next-page-${energy}`).disabled, true);
    assert.equal(f.get(`btn-prev-page-${energy}`).disabled, true);
  });

  test(`${energy}: si falla la lectura, limpia los datos y la navegación y permite reintentar con un filtro`, async t => {
    const f = await mount(t, 26);
    t.mock.method(console, 'error', () => {});
    f.failure[energy] = true;
    await f.get(`btn-next-page-${energy}`).fire('click');
    assert.equal(f.ids(energy).length, 0);
    assert.match(f.get(`#table-${energy} tbody`).innerHTML, /Error al cargar tarifas/);
    assert.equal(f.get(`${energy}-pagination-info`).textContent, 'Mostrando 0 - 0 de 0 tarifas');
    assert.equal(f.get(`btn-next-page-${energy}`).disabled, true);
    assert.equal(f.get(`btn-prev-page-${energy}`).disabled, true);
    f.failure[energy] = false;
    await f.get(`filter-${prefix}-type`).fire('change');
    assert.equal(f.ids(energy).length, 25);
    assert.equal(f.get(`btn-next-page-${energy}`).disabled, false);
  });
}

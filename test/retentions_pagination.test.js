import test from 'node:test';
import assert from 'node:assert/strict';
import { element } from './helpers/pagination_dom.js';

let caseId = 0;

async function mount(t, count = 51) {
  const original = { document: globalThis.document, window: globalThis.window };
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const records = Array.from({ length: count }, (_, i) => ({ id: i + 1, porcentaje_centesimas: (i + 1) * 100, num_agentes: 0 }));
  const failure = { read: false };
  globalThis.document = {
    getElementById: id => id === 'toast-container' || id.startsWith('dialog-confirm') ? null : get(id), createElement: element
  };
  globalThis.window = { __TAURI__: { core: { invoke: async (command, args) => {
    if (command === 'db_select' && args.query.includes('FROM retenciones r')) {
      if (failure.read) throw new Error('Lectura no disponible');
      return [...records].sort((a, b) => a.porcentaje_centesimas - b.porcentaje_centesimas);
    }
    if (command === 'db_execute') {
      if (args.query.startsWith('INSERT INTO retenciones')) {
        records.push({ id: Math.max(0, ...records.map(item => item.id)) + 1, porcentaje_centesimas: args.params[0], num_agentes: 0 });
        return { rowsAffected: 1 };
      }
      if (args.query.startsWith('UPDATE retenciones')) {
        const retention = records.find(item => item.id === args.params[1]);
        assert.ok(retention);
        retention.porcentaje_centesimas = args.params[0];
        return { rowsAffected: 1 };
      }
      if (args.query.startsWith('DELETE FROM retenciones')) {
        const index = records.findIndex(item => item.id === args.params[0] && item.num_agentes === 0);
        if (index < 0) return { rowsAffected: 0 };
        records.splice(index, 1);
        return { rowsAffected: 1 };
      }
    }
    throw new Error(`Consulta inesperada: ${command} ${args.query}`);
  } } } };
  t.after(() => { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const view = await import(`../src/js/views/retentions.js?pagination-case=${++caseId}`);
  await view.initRetentionsView();
  const ids = () => get('table-retentions-body').children.map(row => Number(row.querySelector('.edit-retention-btn').dataset.id));
  return { get, view, records, failure, ids };
}

test('retenciones: recorre 51 registros en páginas de 25 manteniendo el orden por porcentaje', async t => {
  const f = await mount(t);
  assert.equal(f.ids().length, 25);
  assert.equal(f.ids()[0], 1);
  assert.equal(f.ids().at(-1), 25);
  assert.equal(f.get('btn-prev-page-retentions').disabled, true);
  const seen = [...f.ids()];
  await f.get('btn-next-page-retentions').fire('click');
  assert.equal(f.ids()[0], 26);
  assert.equal(f.ids().at(-1), 50);
  assert.equal(f.get('retentions-pagination-info').textContent, 'Mostrando 26 - 50 de 51 retenciones');
  seen.push(...f.ids());
  await f.get('btn-next-page-retentions').fire('click');
  assert.deepEqual(f.ids(), [51]);
  seen.push(...f.ids());
  assert.equal(new Set(seen).size, 51);
  assert.equal(f.get('btn-next-page-retentions').disabled, true);
  await f.get('btn-next-page-retentions').fire('click');
  assert.deepEqual(f.ids(), [51]);
  await f.get('btn-prev-page-retentions').fire('click');
  assert.equal(f.ids()[0], 26);
});

for (const count of [0, 25]) {
  test(`retenciones: con ${count} registros no permite avanzar ni retroceder`, async t => {
    const f = await mount(t, count);
    assert.equal(f.ids().length, count);
    assert.equal(f.get('btn-prev-page-retentions').disabled, true);
    assert.equal(f.get('btn-next-page-retentions').disabled, true);
    assert.equal(f.get('retentions-pagination-info').textContent, count ? 'Mostrando 1 - 25 de 25 retenciones' : 'Mostrando 0 - 0 de 0 retenciones');
  });
}

test('retenciones: editar desde la última página conserva la página y guarda el porcentaje correcto', async t => {
  const f = await mount(t);
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('table-retentions-body').children[0].querySelector('.edit-retention-btn').fire('click');
  assert.equal(f.get('dialog-retention-id').value, 51);
  assert.equal(f.get('dialog-retention-percent').value, '51');
  f.get('dialog-retention-percent').value = '80,25';
  await f.get('dialog-retention-form').fire('submit');
  assert.equal(f.records[50].porcentaje_centesimas, 8025);
  assert.deepEqual(f.ids(), [51]);
  assert.match(f.get('table-retentions-body').children[0].innerHTML, /80,25 %/);
  assert.equal(f.get('retentions-page-indicator').textContent, 'Página 3 de 3');
});

test('retenciones: un alta desde la segunda página amplía el listado sin perder la página actual', async t => {
  const f = await mount(t, 50);
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('open-retention-dialog-btn').fire('click');
  f.get('dialog-retention-percent').value = '80';
  await f.get('dialog-retention-form').fire('submit');
  assert.equal(f.records.length, 51);
  assert.equal(f.get('retentions-page-indicator').textContent, 'Página 2 de 3');
  await f.get('btn-next-page-retentions').fire('click');
  assert.deepEqual(f.ids(), [51]);
  assert.match(f.get('table-retentions-body').children[0].innerHTML, /80 %/);
});

test('retenciones: borrar la última retención ajusta la página y reabrir no duplica la navegación', async t => {
  const f = await mount(t);
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('table-retentions-body').children[0].querySelector('.delete-retention-btn').fire('click');
  assert.equal(f.records.length, 50);
  assert.equal(f.ids().length, 25);
  assert.equal(f.ids()[0], 26);
  assert.equal(f.get('retentions-page-indicator').textContent, 'Página 2 de 2');
  await f.view.initRetentionsView();
  assert.equal(f.ids()[0], 1);
  await f.get('btn-next-page-retentions').fire('click');
  assert.equal(f.ids()[0], 26);
});

test('retenciones: las asignadas a comerciales siguen protegidas aunque estén en otra página', async t => {
  const f = await mount(t);
  f.records[50].num_agentes = 1;
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('btn-next-page-retentions').fire('click');
  await f.get('table-retentions-body').children[0].querySelector('.delete-retention-btn').fire('click');
  assert.equal(f.records.length, 51);
  assert.deepEqual(f.ids(), [51]);
  assert.equal(f.get('retentions-page-indicator').textContent, 'Página 3 de 3');
});

test('retenciones: un error limpia la página y los contadores y permite reintentar al reabrir', async t => {
  const f = await mount(t, 26);
  f.failure.read = true;
  await f.get('btn-next-page-retentions').fire('click');
  assert.equal(f.ids().length, 0);
  assert.match(f.get('table-retentions-body').innerHTML, /No se pudieron cargar/);
  assert.equal(f.get('retentions-pagination-info').textContent, 'Mostrando 0 - 0 de 0 retenciones');
  assert.equal(f.get('btn-prev-page-retentions').disabled, true);
  assert.equal(f.get('btn-next-page-retentions').disabled, true);
  f.failure.read = false;
  await f.view.initRetentionsView();
  assert.equal(f.ids().length, 25);
  await f.get('btn-next-page-retentions').fire('click');
  assert.deepEqual(f.ids(), [26]);
});

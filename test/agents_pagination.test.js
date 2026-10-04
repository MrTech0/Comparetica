import test from 'node:test';
import assert from 'node:assert/strict';
import { element } from './helpers/pagination_dom.js';

let caseId = 0;

async function mount(t, count = 51) {
  const original = { document: globalThis.document, window: globalThis.window };
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const records = Array.from({ length: count }, (_, i) => ({
    id: i + 1, nombre: `Agente ${String(i + 1).padStart(2, '0')}`, telefono: `600000${String(i + 1).padStart(3, '0')}`,
    email: `agente${i + 1}@example.com`, activo: 1, num_clientes: i, retencion_id: 1, porcentaje_centesimas: 2025
  }));
  get('tab-btn-agents-agents').classList.add('active');
  globalThis.document = {
    getElementById: id => id === 'toast-container' || id.startsWith('dialog-confirm') ? null : get(id),
    createElement: element, addEventListener() {}
  };
  globalThis.window = { __TAURI__: { core: { invoke: async (command, args) => {
    if (command === 'db_select') {
      if (args.query.includes('FROM agentes a')) return records;
      if (args.query.includes('FROM retenciones r')) return [{ id: 1, porcentaje_centesimas: 2025 }];
      if (args.query.includes('COUNT(*) AS total FROM clientes')) return [{ total: records.find(item => item.id === args.params[0])?.num_clientes || 0 }];
    }
    if (command === 'db_execute') {
      if (args.query.startsWith('UPDATE agentes SET nombre')) {
        const agent = records.find(item => item.id === args.params[4]);
        assert.ok(agent);
        Object.assign(agent, { nombre: args.params[0], telefono: args.params[1], email: args.params[2], retencion_id: args.params[3] });
        return {};
      }
      if (args.query.startsWith('UPDATE agentes SET activo')) {
        const agent = records.find(item => item.id === args.params[1]);
        assert.ok(agent);
        agent.activo = args.params[0];
        return {};
      }
      if (args.query.startsWith('DELETE FROM agentes')) {
        const index = records.findIndex(item => item.id === args.params[0]);
        assert.ok(index >= 0);
        records.splice(index, 1);
        return {};
      }
    }
    throw new Error(`Consulta inesperada: ${command} ${args.query}`);
  } } } };
  t.after(() => { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const view = await import(`../src/js/views/agents.js?pagination-case=${++caseId}`);
  await view.initAgentsView();
  const ids = () => get('table-agents-body').children.map(row => Number(row.querySelector('.edit-agent-btn').dataset.id));
  return { get, view, records, ids };
}

test('agentes: recorre 51 registros en páginas de 25 sin omitir ni repetir agentes', async t => {
  const f = await mount(t);
  assert.equal(f.ids().length, 25);
  assert.equal(f.get('btn-prev-page-agents').disabled, true);
  const seen = [...f.ids()];
  await f.get('btn-next-page-agents').fire('click');
  assert.equal(f.ids().length, 25);
  assert.equal(f.ids()[0], 26);
  assert.equal(f.get('agents-pagination-info').textContent, 'Mostrando 26 - 50 de 51 agentes');
  seen.push(...f.ids());
  await f.get('btn-next-page-agents').fire('click');
  assert.deepEqual(f.ids(), [51]);
  seen.push(...f.ids());
  assert.equal(new Set(seen).size, 51);
  assert.equal(f.get('btn-next-page-agents').disabled, true);
  await f.get('btn-next-page-agents').fire('click');
  assert.deepEqual(f.ids(), [51]);
  await f.get('btn-prev-page-agents').fire('click');
  assert.equal(f.ids()[0], 26);
});

test('agentes: busca por nombre, teléfono y correo en todo el listado y vuelve a la primera página', async t => {
  const f = await mount(t);
  for (const search of ['Agente 51', '600000051', 'agente51@example.com']) {
    f.get('search-agents-input').value = '';
    await f.get('search-agents-input').fire('input');
    await f.get('btn-next-page-agents').fire('click');
    f.get('search-agents-input').value = search;
    await f.get('search-agents-input').fire('input');
    assert.deepEqual(f.ids(), [51]);
    assert.equal(f.get('agents-page-indicator').textContent, 'Página 1 de 1');
  }
  f.get('search-agents-input').value = 'No existe';
  await f.get('search-agents-input').fire('input');
  assert.equal(f.ids().length, 0);
  assert.equal(f.get('agents-pagination-info').textContent, 'Mostrando 0 - 0 de 0 agentes');
  assert.equal(f.get('btn-prev-page-agents').disabled, true);
  assert.equal(f.get('btn-next-page-agents').disabled, true);
});

test('agentes: ordena todo el listado por clientes antes de paginar y reinicia la página al cambiar el orden', async t => {
  const f = await mount(t);
  await f.get('btn-next-page-agents').fire('click');
  await f.get('th-agent-clients-count').fire('click');
  assert.equal(f.get('agents-page-indicator').textContent, 'Página 1 de 3');
  assert.equal(f.ids()[0], 51);
  assert.equal(f.ids().at(-1), 27);
  await f.get('btn-next-page-agents').fire('click');
  assert.equal(f.ids()[0], 26);
  assert.equal(f.ids().at(-1), 2);
  await f.get('th-agent-clients-count').fire('click');
  assert.equal(f.ids()[0], 1);
  assert.equal(f.ids().at(-1), 25);
});

test('agentes: editar y cambiar el estado desde la última página conserva la página y la retención', async t => {
  const f = await mount(t);
  await f.get('btn-next-page-agents').fire('click');
  await f.get('btn-next-page-agents').fire('click');
  await f.get('table-agents-body').children[0].querySelector('.edit-agent-btn').fire('click');
  assert.equal(f.get('dialog-agent-id').value, 51);
  assert.equal(f.get('dialog-agent-retention').value, 1);
  f.get('dialog-agent-name').value = 'Comercial editado';
  f.get('dialog-agent-retention').value = '1';
  await f.get('dialog-agent-form').fire('submit');
  assert.equal(f.records[50].nombre, 'Comercial editado');
  assert.equal(f.records[50].retencion_id, 1);
  assert.deepEqual(f.ids(), [51]);
  await f.get('table-agents-body').children[0].querySelector('.toggle-agent-btn').fire('click');
  assert.equal(f.records[50].activo, 0);
  assert.deepEqual(f.ids(), [51]);
});

test('agentes: borrar el último registro retrocede a la página disponible y recargar no duplica la navegación', async t => {
  const f = await mount(t);
  f.records[50].num_clientes = 0;
  await f.get('btn-next-page-agents').fire('click');
  await f.get('btn-next-page-agents').fire('click');
  await f.get('table-agents-body').children[0].querySelector('.delete-agent-btn').fire('click');
  assert.equal(f.ids().length, 25);
  assert.equal(f.ids()[0], 26);
  assert.equal(f.get('agents-page-indicator').textContent, 'Página 2 de 2');
  await f.view.loadAgentsTable();
  assert.equal(f.ids()[0], 26);
  await f.view.initAgentsView();
  assert.equal(f.ids()[0], 1);
  await f.get('btn-next-page-agents').fire('click');
  assert.equal(f.ids()[0], 26);
});

test('agentes: la reasignación ofrece todos los agentes activos aunque estén en otra página', async t => {
  const f = await mount(t);
  await f.get('btn-next-page-agents').fire('click');
  await f.get('btn-next-page-agents').fire('click');
  await f.get('table-agents-body').children[0].querySelector('.delete-agent-btn').fire('click');
  assert.equal(f.get('dialog-reassign-agent').classList.contains('active'), true);
  const destinations = f.get('dialog-reassign-target-agent').children.map(option => option.value);
  assert.equal(destinations.length, 50);
  assert.ok(destinations.includes(1));
  assert.ok(destinations.includes(26));
  assert.ok(destinations.includes(50));
  assert.ok(!destinations.includes(51));
});

for (const count of [0, 25]) {
  test(`agentes: con ${count} registros no permite avanzar ni retroceder`, async t => {
    const f = await mount(t, count);
    assert.equal(f.ids().length, count);
    assert.equal(f.get('btn-prev-page-agents').disabled, true);
    assert.equal(f.get('btn-next-page-agents').disabled, true);
    assert.equal(f.get('agents-pagination-info').textContent, count ? 'Mostrando 1 - 25 de 25 agentes' : 'Mostrando 0 - 0 de 0 agentes');
  });
}

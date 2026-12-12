import test from 'node:test';
import assert from 'node:assert/strict';
import { initTariffsView } from '../src/js/views/tariffs.js';

test('borrar una tarifa de gas requiere confirmación y recarga el listado', async t => {
  const calls = [];
  const button = {
    dataset: { id: '42' },
    addEventListener(_, handler) {
      this.click = handler;
    },
  };
  const gasTable = {
    appendChild() {},
    querySelectorAll: selector => (selector === '.btn-delete' ? [button] : []),
  };
  const other = { addEventListener() {}, querySelectorAll: () => [] };
  const nodes = {
    getElementById: id => (id.includes('date-range') || id.startsWith('dialog-confirm') ? null : other),
    querySelector: selector => (selector === '#table-gas tbody' ? gasTable : other),
    createElement: () => ({}),
    addEventListener() {},
  };
  let confirmed = false;
  const invoke = async (command, { query, params }) => {
    if (command === 'db_execute') {
      calls.push({ query, params });
      return { rowsAffected: 1 };
    }
    if (!query.includes('FROM tarifas_gas') || calls.length) return [];
    return [{ id: 42, nombre: 'Prueba', comercializadora_nombre: 'Demo', termino_fijo: 10, termino_variable: 0.1 }];
  };
  const mocks = { document: nodes, window: { __TAURI__: { core: { invoke } } }, confirm: () => confirmed };
  for (const [key, value] of Object.entries(mocks)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => (previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]));
    globalThis[key] = value;
  }
  await initTariffsView();
  await button.click();
  assert.equal(calls.length, 0);
  confirmed = true;
  await button.click();
  assert.deepEqual(calls, [{ query: 'DELETE FROM tarifas_gas WHERE id = $1;', params: [42] }]);
  assert.match(gasTable.innerHTML, /No hay tarifas de gas/);
});

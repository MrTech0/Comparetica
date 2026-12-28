import { mockGlobals, type Invocation } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initTariffsView } from '../src/js/views/tariffs.ts';

test('borrar una tarifa de gas requiere confirmación y recarga el listado', async t => {
  const calls: object[] = [];
  const button: {
    click: () => Promise<void>;
    dataset: { id: string };
    addEventListener(type: string, fn: () => Promise<void>): void;
  } = {
    click: async () => assert.fail('Falta el botón'),
    dataset: { id: '42' },
    addEventListener(_: string, handler: () => Promise<void>) {
      this.click = handler;
    },
  };
  const gasTable = {
    innerHTML: '',
    appendChild() {},
    querySelectorAll: (selector: string) => (selector === '.btn-delete' ? [button] : []),
  };
  const other = { addEventListener() {}, querySelectorAll: () => [] };
  const nodes = {
    getElementById: (id: string) => (id.includes('date-range') || id.startsWith('dialog-confirm') ? null : other),
    querySelector: (selector: string) => (selector === '#table-gas tbody' ? gasTable : other),
    createElement: () => ({}),
    addEventListener() {},
  };
  let confirmed = false;
  const invoke = async (...[command, { query, params }]: Invocation<'db_select' | 'db_execute'>) => {
    if (command === 'db_execute') {
      calls.push({ query, params });
      return { rowsAffected: 1, lastInsertId: 0 };
    }
    if (!query.includes('FROM tarifas_gas') || calls.length) return [];
    return [{ id: 42, nombre: 'Prueba', comercializadora_nombre: 'Demo', termino_fijo: 10, termino_variable: 0.1 }];
  };
  const mocks = { document: nodes, window: { __TAURI__: { core: { invoke } } }, confirm: () => confirmed };
  mockGlobals(t, mocks);
  await initTariffsView();
  await button.click();
  assert.equal(calls.length, 0);
  confirmed = true;
  await button.click();
  assert.deepEqual(calls, [{ query: 'DELETE FROM tarifas_gas WHERE id = $1;', params: [42] }]);
  assert.match(gasTable.innerHTML, /No hay tarifas de gas/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initNavigation } from '../src/js/navigation.ts';
import { initStartupUpdateCheck } from '../src/js/views/updates.ts';

test('la navegación activa una sola vista y reserva el modo privado para tarifas e historial', async t => {
  const nodes = new Map();
  const original = globalThis.document;
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    const classes = new Set();
    nodes.set(id, {
      style: {},
      classList: {
        toggle: (key, flag) => (flag ? classes.add(key) : classes.delete(key)),
        contains: key => classes.has(key),
      },
      addEventListener(type, fn) {
        this[type] = fn;
      },
    });
  }
  globalThis.document = { getElementById: id => nodes.get(id) };
  const keys = ['home', 'clients', 'agents', 'calculator', 'tariffs', 'history', 'renewals', 'backup', 'settings'];
  const calls = [];
  initNavigation(Object.fromEntries(keys.map(id => [id, () => calls.push(id)])));
  for (const id of keys) {
    await nodes.get('nav-' + id).click();
    assert.deepEqual(
      keys.filter(name => nodes.get('section-' + name).classList.contains('active')),
      [id],
    );
    assert.deepEqual(
      keys.filter(name => nodes.get('nav-' + name).classList.contains('active')),
      [id],
    );
    assert.equal(
      nodes.get('private-mode-toggle-container').style.display,
      ['history', 'tariffs'].includes(id) ? 'flex' : 'none',
    );
    assert.ok(nodes.get('view-title').innerText);
  }
  assert.deepEqual(calls, keys);
});

test('la comprobación inicial respeta la desactivación y la fecha de aplazamiento', async t => {
  const prefs = new Map([['auto_update_enabled', 'false']]);
  let checks = 0;
  const host = {
    __TAURI__: {
      updater: {
        check: async () => {
          checks++;
          return null;
        },
      },
    },
  };
  for (const [key, value] of Object.entries({
    window: host,
    localStorage: { getItem: key => prefs.get(key) ?? null },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => (old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  await initStartupUpdateCheck();
  assert.equal(checks, 0);
  prefs.set('auto_update_enabled', 'true');
  prefs.set('update_postponed_until', String(Date.now() + 3600000));
  await initStartupUpdateCheck();
  assert.equal(checks, 0);
  prefs.set('update_postponed_until', String(Date.now() - 1000));
  await initStartupUpdateCheck();
  assert.equal(checks, 1);
});

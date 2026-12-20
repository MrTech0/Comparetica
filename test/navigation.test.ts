import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import { initNavigation } from '../src/js/navigation.ts';
import { initStartupUpdateCheck } from '../src/js/views/updates.ts';

test('la navegación activa una sola vista y reserva el modo privado para tarifas e historial', async t => {
  class NavItem {
    style: Record<string, string> = {};
    declare click: () => Promise<void>;
    declare innerText: string;
    readonly classes = new Set<string>();
    readonly classList = {
      toggle: (key: string, flag: boolean) => (flag ? this.classes.add(key) : this.classes.delete(key)),
      contains: (key: string) => this.classes.has(key),
    };
    addEventListener(type: string, fn: EventListener) {
      Object.assign(this, { [type]: fn });
    }
  }
  const nodes = new Map<string, NavItem>();
  const get = (id: string) => {
    const item = nodes.get(id);
    assert.ok(item, id);
    return item;
  };
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(id, new NavItem());
  }
  mockGlobals(t, { document: { getElementById: (id: string) => nodes.get(id) } });
  const keys = ['home', 'clients', 'agents', 'calculator', 'tariffs', 'history', 'renewals', 'backup', 'settings'];
  const calls: string[] = [];
  initNavigation(Object.fromEntries(keys.map(id => [id, () => calls.push(id)])));
  for (const id of keys) {
    await get('nav-' + id).click();
    assert.deepEqual(
      keys.filter(name => get('section-' + name).classList.contains('active')),
      [id],
    );
    assert.deepEqual(
      keys.filter(name => get('nav-' + name).classList.contains('active')),
      [id],
    );
    assert.equal(
      get('private-mode-toggle-container').style.display,
      ['history', 'tariffs'].includes(id) ? 'flex' : 'none',
    );
    assert.ok(get('view-title').innerText);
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
  mockGlobals(t, { window: host, localStorage: { getItem: (key: string) => prefs.get(key) ?? null } });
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

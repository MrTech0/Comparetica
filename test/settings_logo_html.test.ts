import { mockGlobals, type Invocation } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings } from '../src/js/views/settings.ts';

interface LogoElement {
  tagName: string;
  src?: string;
  onerror?: unknown;
  children: LogoElement[];
  style: Record<string, string>;
  _html?: string;
  innerHTML: string;
  replaceChildren(...children: LogoElement[]): void;
}
function element(tagName = 'div'): LogoElement {
  return {
    tagName,
    children: [],
    style: {},
    replaceChildren(...children) {
      this._html = '';
      this.children = children;
    },
    get innerHTML() {
      return this._html || '';
    },
    set innerHTML(value) {
      this._html = value;
      this.children = [];
    },
  };
}

test('company logo preview treats a stored URI as an image source without parsing HTML', async t => {
  const preview = element();
  const payload = 'x" onerror="alert(1)"><img src=x onerror=alert(2)>';
  const validLogo = 'data:image/png;base64,iVBORw0KGgo=';
  let storedLogo: string | null = payload;

  const document = {
    getElementById: (id: string) => (id === 'settings-company-logo-preview' ? preview : null),
    createElement: element,
  };
  const localStorage = { getItem: () => null };
  const window = {
    __TAURI__: {
      core: {
        invoke: async (...[command, args]: Invocation<'db_select' | 'get_company_logo'>) => {
          if (command === 'get_company_logo') return null;
          if (command !== 'db_select') throw new Error(`Unexpected command: ${command}`);
          const params = args.params;
          assert.ok(params && typeof params[0] === 'string');
          const values: Record<string, unknown> = {
            company_config: {},
            company_logo: storedLogo,
            renewal_thresholds: { critical: 30, warning: 60, radar: 90 },
            client_inactivity_params: { mesesNuevo: 3, diasVencimiento: 30 },
          };
          assert.ok(params[0] in values, `Unexpected setting: ${params[0]}`);
          return [{ valor: JSON.stringify(values[params[0]]) }];
        },
      },
    },
  };

  mockGlobals(t, { document, window, localStorage });
  await loadSettings();
  assert.ok(!preview.innerHTML.includes(payload), 'stored logo must not be interpolated into HTML');
  assert.equal(preview.children.length, 1);
  assert.equal(preview.children[0].tagName, 'img');
  assert.equal(preview.children[0].src, payload);
  assert.equal(preview.children[0].onerror, undefined);

  storedLogo = validLogo;
  await loadSettings();
  assert.equal(preview.children.length, 1, 'reloading settings must replace the previous logo');
  assert.equal(preview.children[0].src, validLogo);

  storedLogo = null;
  await loadSettings();
  assert.equal(preview.children.length, 0, 'clearing the logo must remove the image');
  assert.ok(preview.innerHTML.includes('Bombilla (Defecto)'));
});

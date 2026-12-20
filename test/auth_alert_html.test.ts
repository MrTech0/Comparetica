import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initAuthGuard } from '../src/js/auth.ts';

class AlertNode {
  children: AlertNode[] = [];
  style = {};
  classList = { add() {}, remove() {} };
  private _html = '';
  private _text = '';
  value = '';
  declare onsubmit: (event: { preventDefault(): void }) => Promise<void>;
  declare onclick: () => Promise<void>;
  addEventListener(type: string, callback: EventListener) {
    Object.assign(this, { ['on' + type]: callback });
  }
  appendChild(child: AlertNode) {
    this.children.push(child);
    return child;
  }
  get innerHTML() {
    return this._html || '';
  }
  set innerHTML(value) {
    this._html = value;
  }
  get textContent() {
    return this._text || '';
  }
  set textContent(value) {
    this._text = value;
    this.children = [];
  }
}
function element() {
  return new AlertNode();
}

test('auth alert renders backend errors and saved PDF paths without parsing HTML', async t => {
  const nodes = new Map<string, AlertNode>();
  const get = (id: string) => {
    const node = nodes.get(id) ?? element();
    nodes.set(id, node);
    return node;
  };
  const payload = '<img src=x onerror=alert(1)>';
  let setupShouldFail = true;

  const document = {
    getElementById: get,
    createElement: element,
  };
  const window = {
    jspdf: {
      jsPDF: class {
        setFontSize() {}
        setTextColor() {}
        text() {}
        setLineWidth() {}
        setDrawColor() {}
        line() {}
        setFillColor() {}
        roundedRect() {}
        setFont() {}
        output() {
          return 'data:application/pdf;base64,QUJD';
        }
      },
    },
    __TAURI__: {
      core: {
        invoke: async (command: keyof import('../src/js/tauri_commands.ts').TauriCommands) => {
          if (command === 'db_check_status')
            return { is_unlocked: false, is_initialized: false, needs_migration: true };
          if (command === 'db_setup_master_password') {
            if (setupShouldFail) throw new Error(payload);
            return 'recovery-key';
          }
          if (command === 'save_pdf') return `C:\\Temp\\${payload}.pdf`;
          throw new Error(`Unexpected command: ${command}`);
        },
      },
    },
  };

  mockGlobals(t, { document, window });
  get('setup-password').value = 'password123';
  get('setup-password-confirm').value = 'password123';
  await initAuthGuard();
  await get('auth-form-setup').onsubmit({ preventDefault() {} });

  const alert = get('auth-alert');
  assert.equal(alert.textContent, `Error: ${payload}`);
  assert.ok(!alert.innerHTML.includes(payload), 'error text must not be assigned to innerHTML');

  setupShouldFail = false;
  await get('auth-form-setup').onsubmit({ preventDefault() {} });
  await get('btn-download-recovery-pdf').onclick();

  assert.ok(!alert.innerHTML.includes(payload), 'PDF path must not be assigned to innerHTML');
  assert.equal(alert.children[0]?.textContent, `C:\\Temp\\${payload}.pdf`);
});

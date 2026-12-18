import test from 'node:test';
import assert from 'node:assert/strict';
import { initBackupView, loadBackupConfig } from '../src/js/views/backup.ts';

function setup(t, store) {
  const nodes = new Map();
  function control() {
    return {
      style: {},
      value: '',
      disabled: false,
      focus() {
        this.focused = true;
      },
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
      children: [],
      addEventListener(type, fn) {
        this[type] = fn;
      },
      appendChild(c) {
        this.children.push(c);
      },
      classList: { add() {}, remove() {} },
      cloneNode() {
        return control();
      },
      replaceWith(c) {
        nodes.set(this.id, Object.assign(c, { id: this.id }));
      },
    };
  }
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, Object.assign(control(), { id }));
    return nodes.get(id);
  };
  const writes = [];
  const invoke = async (command, args) => {
    if (command === 'get_backup_directory') return 'directorio';
    if (command === 'get_backup_retention') return 21;
    writes.push(command);
    return store(command, args);
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [key, value] of Object.entries({
    document: { getElementById: get, createElement: control },
    window: { __TAURI__: { core: { invoke } } },
    localStorage: { setItem() {} },
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => (before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  return { get, writes, field: get('backup-retention-input') };
}

test('la retención respeta los límites del control y recupera el último valor guardado al fallar', async t => {
  const { field, writes } = setup(t, async (_command, { days }) => {
    if (days === 29) throw new Error('No se pudo escribir');
    return days;
  });
  await initBackupView();
  await loadBackupConfig();
  const change = async value => {
    field.value = String(value);
    await field.change({ target: field });
  };
  await change(28);
  await change(29);
  assert.equal(Number(field.value), 28);
  for (const days of [0, 366, 1.5, '']) await change(days);
  assert.equal(Number(field.value), 28);
  assert.deepEqual(writes, ['set_backup_retention', 'set_backup_retention']);
  assert.equal(field.disabled, false);
});

test('una restauración cancelada o rechazada permite reintentar sin reiniciar', async t => {
  const { get, writes } = setup(t, async () => {
    throw new Error('Copia no válida');
  });
  await initBackupView();
  const button = get('import-backup-btn');
  let action = button.click();
  get('dialog-confirm-cancel').click();
  await action;
  assert.deepEqual(writes, []);
  assert.equal(button.focused, true);
  action = button.click();
  get('dialog-confirm-accept').click();
  await Promise.resolve();
  get('dialog-backup-password-input').value = 'solo-prueba';
  get('dialog-backup-password-accept').click();
  await action;
  assert.deepEqual(writes, ['import_backup']);
  assert.equal(button.disabled, false);
  assert.equal(get('dialog-backup-password-input').value, '');
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

test('una restauración correcta bloquea la edición hasta recargar y no permite otra importación', async t => {
  const { get, writes } = setup(t, async () => 'DEV_MODE');
  const reload = t.mock.fn();
  globalThis.window.location = { reload };
  const saved = t.mock.method(localStorage, 'setItem');
  await initBackupView();
  const button = get('import-backup-btn');
  const action = button.click();
  get('dialog-confirm-accept').click();
  await Promise.resolve();
  get('dialog-backup-password-input').value = 'solo-prueba';
  get('dialog-backup-password-accept').click();
  await action;
  assert.equal(get('app-container').inert, true);
  assert.equal(button.disabled, true);
  await button.click();
  assert.deepEqual(writes, ['import_backup']);
  assert.deepEqual(saved.mock.calls[0].arguments, ['first_run_completed', 'true']);
  t.mock.timers.tick(2000);
  assert.equal(reload.mock.callCount(), 1);
});

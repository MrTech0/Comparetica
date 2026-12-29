import { mockGlobals, testCore } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initBackupView, loadBackupConfig } from '../src/js/views/backup.ts';
import { element } from '../src/js/utils/forms.ts';
import { bindRestore } from '../src/js/views/backup/restore.ts';

type BackupArgs = { days?: number; parentPath?: string | null; password?: string };
function setup(t: import('node:test').TestContext, store: (command: string, args: BackupArgs) => Promise<unknown>) {
  const nodes = new Map<string, Control>();
  class Control {
    style = {};
    value = '';
    disabled = false;
    open = false;
    focused = false;
    declare id: string;
    declare defaultValue: string;
    declare className: string;
    declare inert: boolean;
    declare input?: () => void;
    declare click: () => Promise<void>;
    declare change: (event?: { target: Control }) => Promise<void>;
    focus() {
      this.focused = true;
    }
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    children: Control[] = [];
    addEventListener(type: string, fn: EventListener) {
      Object.assign(this, { [type]: fn });
    }
    appendChild(c: Control) {
      this.children.push(c);
    }
    classList = { add() {}, remove() {} };
    cloneNode() {
      return new Control();
    }
    replaceWith(c: Control) {
      nodes.set(this.id, Object.assign(c, { id: this.id }));
    }
  }
  const control = () => new Control();
  const get = (id: string) => {
    const node = nodes.get(id) ?? Object.assign(control(), { id });
    nodes.set(id, node);
    return node;
  };
  const writes: string[] = [];
  const invoke = async (command: string, args: BackupArgs) => {
    if (command === 'get_backup_directory') return 'directorio';
    if (command === 'get_backup_retention') return 21;
    writes.push(command);
    return store(command, args);
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockGlobals(t, {
    document: { getElementById: get, createElement: control },
    window: { __TAURI__: { core: { invoke } } },
    localStorage: { setItem() {} },
  });
  return { get, writes, field: get('backup-retention-input') };
}

test('la retención respeta los límites del control y recupera el último valor guardado al fallar', async t => {
  t.mock.method(console, 'error', () => {});
  const { field, writes } = setup(t, async (_command, { days }) => {
    if (days === 29) throw new Error('No se pudo escribir');
    return days;
  });
  await initBackupView();
  await loadBackupConfig();
  const change = async (value: number | string) => {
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

test('un plazo confirmado distinto del solicitado exige releer antes de volver a guardar', async t => {
  const { field, get, writes } = setup(t, async () => 30);
  await initBackupView();
  field.value = '15';
  await field.change();
  assert.equal(field.defaultValue, '21');
  assert.equal(field.disabled, false);
  await field.change();
  assert.deepEqual(writes, ['set_backup_retention']);
  await get('backup-retention-retry').click();
  assert.equal(field.defaultValue, '21');
  assert.deepEqual(writes, ['set_backup_retention']);
  field.value = '30';
  await field.change();
  assert.equal(field.defaultValue, '30');
  assert.deepEqual(writes, ['set_backup_retention', 'set_backup_retention']);
});

test('una restauración cancelada o rechazada permite reintentar sin reiniciar', async t => {
  const { get, writes } = setup(t, async () => {
    throw new Error('Copia no válida');
  });
  await initBackupView();
  const button = get('import-backup-btn');
  get('app-container').inert = false;
  get('auth-overlay').inert = true;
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
  assert.equal(get('app-container').inert, false);
  assert.equal(get('auth-overlay').inert, true);
  assert.equal(get('dialog-backup-password-input').value, '');
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

test('la restauración impide editar hasta que termine y recupera el estado previo al cancelar el selector', async t => {
  const wait = Promise.withResolvers<string>();
  const { get, writes } = setup(t, () => wait.promise);
  const app = get('app-container');
  const auth = get('auth-overlay');
  app.inert = true;
  auth.inert = false;
  const button = get('btn-onboarding-restore-backup');
  const notify = t.mock.fn();
  bindRestore(element<HTMLButtonElement>(button.id), 'welcome', notify);
  const action = button.click();
  get('dialog-backup-password-accept').click();
  await Promise.resolve();
  const during = [app.inert, auth.inert, button.disabled];
  await button.click();
  wait.reject('Cancelado por el usuario');
  await action;
  assert.deepEqual(during, [true, true, true]);
  assert.deepEqual(writes, ['import_backup']);
  assert.deepEqual([app.inert, auth.inert, button.disabled], [true, false, false]);
  assert.equal(button.focused, true);
  assert.equal(notify.mock.callCount(), 0);
});

test('una restauración correcta bloquea la edición hasta recargar y no permite otra importación', async t => {
  const { get, writes } = setup(t, async () => 'DEV_MODE');
  const reload = t.mock.fn();
  Object.assign(globalThis.window, { location: { reload } });
  localStorage.setItem = () => {
    throw new Error('Almacenamiento web lleno');
  };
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
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast success');
  t.mock.timers.tick(2000);
  assert.equal(reload.mock.callCount(), 1);
});

function nextRead(command = 'get_backup_retention') {
  const core = testCore();
  const invoke = core.invoke;
  const gate = Promise.withResolvers();
  core.invoke = (...call) => {
    const [name] = call;
    if (name !== command) return invoke(...call);
    core.invoke = invoke;
    return gate.promise;
  };
  return gate;
}

test('la lectura conserva los días editados antes de salir del campo y actualiza la referencia de guardado', async t => {
  const { field, writes } = setup(t, async (_, { days }) => days);
  const gate = nextRead();
  const opening = initBackupView();
  field.value = '19';
  field.input?.();
  gate.resolve(7);
  await opening;
  assert.equal(field.value, '19');
  assert.equal(field.defaultValue, '7');
  assert.deepEqual(writes, []);
  await field.change();
  assert.equal(field.defaultValue, '19');
});

test('salir del campo durante la lectura espera al valor guardado para poder recuperarlo si falla el cambio', async t => {
  t.mock.method(console, 'error', () => {});
  const { field, writes } = setup(t, async () => {
    throw Error('ocupado');
  });
  const gate = nextRead();
  const opening = initBackupView();
  field.value = '20';
  field.input?.();
  const saving = field.change();
  const early = writes.length;
  gate.resolve(39);
  await Promise.all([opening, saving]);
  assert.equal(early, 0);
  assert.equal(field.value, '39');
  assert.equal(field.defaultValue, '39');
  assert.deepEqual(writes, ['set_backup_retention']);
});

test('si falla la lectura de retención se conserva el borrador sin escribir y se puede reintentar', async t => {
  const { field, get, writes } = setup(t, async (_, { days }) => days);
  t.mock.method(console, 'error', () => {});
  const gate = nextRead();
  const opening = initBackupView();
  field.value = '19';
  field.input?.();
  gate.reject(new Error('lectura fallida'));
  await opening;
  await field.change();
  assert.deepEqual(writes, []);
  assert.equal(get('backup-directory-input').value, 'directorio');
  assert.equal(field.value, '19');
  const retry = get('backup-retention-retry');
  await retry.click();
  assert.equal(field.value, '19');
  assert.equal(field.defaultValue, '21');
  assert.deepEqual(writes, []);
  await retry.click();
  assert.deepEqual(writes, ['set_backup_retention']);
  assert.equal(field.defaultValue, '19');
});

test('un fallo del directorio permite recuperar el plazo y una lectura antigua no deshace su guardado', async t => {
  const { field } = setup(t, async (_, { days }) => days);
  t.mock.method(console, 'error', () => {});
  const gate = nextRead('get_backup_directory');
  const opening = initBackupView();
  gate.reject(new Error('ruta no disponible'));
  await opening;
  assert.equal(field.value, '21');
  const stale = nextRead();
  const first = loadBackupConfig();
  await loadBackupConfig();
  field.value = '18';
  field.input?.();
  await field.change();
  stale.resolve(7);
  await first;
  assert.equal(field.value, '18');
  assert.equal(field.defaultValue, '18');
});

test('el cambio de directorio no invalida el plazo que se está leyendo', async t => {
  const { field, get } = setup(t, async () => 'ruta nueva');
  const gate = nextRead();
  const loading = initBackupView();
  await get('change-backup-dir-btn').click();
  gate.resolve(13);
  await loading;
  assert.equal(get('backup-directory-input').value, 'ruta nueva');
  assert.equal(field.value, '13');
});

test('una selección de carpeta inválida nunca restablece la ruta predeterminada', async t => {
  let selection: unknown;
  const { get, writes } = setup(t, async () => selection);
  await initBackupView();
  for (selection of [null, '   ', true]) {
    writes.length = 0;
    await get('change-backup-dir-btn').click();
    assert.deepEqual(writes, ['select_backup_directory']);
    assert.equal(get('backup-directory-input').value, 'directorio');
    assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
  }
});

test('cancelar el cambio o no poder abrir la carpeta conserva la ruta y permite reintentar', async t => {
  const paths: (string | null | undefined)[] = [];
  const { get } = setup(t, async (command, args) => {
    if (command === 'select_backup_directory') return 'D:\\Copias';
    assert.equal(command, 'setup_backup_directory');
    paths.push(args.parentPath);
    if (paths.length === 1) throw 'Cancelado por el usuario';
    if (paths.length === 2) throw 'Carpeta bloqueada';
    return 'D:\\Copias\\Comparetica_backups';
  });
  await initBackupView();
  const change = get('change-backup-dir-btn');
  const reset = get('reset-backup-dir-btn');
  const dir = get('backup-directory-input');
  const toasts = get('toast-container').children;
  await change.click();
  assert.equal(toasts.length, 0);
  assert.equal(dir.value, 'directorio');
  await reset.click();
  assert.equal(toasts.at(-1)?.className, 'm3-toast error');
  assert.equal(dir.value, 'directorio');
  assert.equal(change.disabled, false);
  assert.equal(reset.disabled, false);
  await change.click();
  assert.equal(dir.value, 'D:\\Copias\\Comparetica_backups');
  assert.deepEqual(paths, ['D:\\Copias', null, 'D:\\Copias']);
});

test('la retención acepta días decimales completos sin convertir hexadecimal ni exponentes', async t => {
  const { field, writes } = setup(t, async (_, { days }) => days);
  await initBackupView();
  for (const text of ['0x10', '1e1', '1.5', '366']) {
    field.value = text;
    await field.change();
    assert.equal(field.value, '21');
  }
  assert.deepEqual(writes, []);
  for (const value of ['1', '365']) {
    field.value = value;
    await field.change();
    assert.equal(field.defaultValue, value);
  }
  assert.equal(writes.length, 2);
});

import { mockGlobals, testCore } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import { initAuthGuard } from '../src/js/auth.ts';

function setup(
  t: import('node:test').TestContext,
  { unlocked = true, logout = async () => {}, statusError = false } = {},
) {
  const nodes = new Map<string, AuthControl>();
  const calls: string[] = [];
  let reloads = 0;
  t.mock.timers.enable({ apis: ['setTimeout'] });

  class AuthControl {
    id: string;
    private attributes: string;
    private classes: Set<string>;
    constructor(id = '', attributes = '') {
      this.id = id;
      this.attributes = attributes;
      this.inert = /\binert\b/.test(attributes);
      this.classes = new Set((attributes.match(/\bclass="([^"]*)"/)?.[1] || '').split(/\s+/).filter(Boolean));
    }
    open = false;
    declare focused: boolean;
    declare className: string;
    declare onclick: () => void | Promise<void>;
    declare onsubmit: (event: { preventDefault(): void }) => Promise<void>;
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    children: AuthControl[] = [];
    value = '';
    type = 'password';
    disabled = false;
    style = {};
    inert: boolean;
    classList = {
      add: (...items: string[]) => items.forEach(item => this.classes.add(item)),
      remove: (...items: string[]) => items.forEach(item => this.classes.delete(item)),
      contains: (item: string) => this.classes.has(item),
    };
    addEventListener(type: string, callback: EventListener) {
      Object.assign(this, { ['on' + type]: callback });
    }
    click() {
      return this.onclick?.();
    }
    focus() {
      this.focused = true;
    }
    appendChild(child: AuthControl) {
      this.children.push(child);
      return child;
    }
    cloneNode() {
      return new AuthControl(this.id, this.attributes);
    }
    replaceWith(replacement: AuthControl) {
      nodes.set(this.id, replacement);
    }
  }

  for (const match of html.matchAll(/<[a-z][\w-]*\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
    nodes.set(match[2], new AuthControl(match[2], match[1]));
  }
  const document = {
    getElementById: (id: string) => nodes.get(id) || null,
    createElement: () => new AuthControl(),
  };
  const window = {
    location: {
      reload() {
        reloads++;
      },
    },
    __TAURI__: {
      core: {
        invoke: async (command: keyof import('../src/js/tauri_commands.ts').TauriCommands) => {
          calls.push(command);
          if (command === 'db_check_status') {
            if (statusError) throw new Error('Status unavailable');
            return { is_initialized: true, is_unlocked: unlocked, needs_migration: false };
          }
          if (command === 'db_recover_access') return 'renovada';
          if (command === 'db_login') return;
          if (command === 'db_logout') return await logout();
          throw new Error(`Unexpected command: ${command}`);
        },
      },
    },
  };
  mockGlobals(t, { window, document });
  return {
    get(id: string) {
      const control = nodes.get(id);
      assert.ok(control, id);
      return control;
    },
    calls,
    get reloads() {
      return reloads;
    },
  };
}

function startLogout(context: ReturnType<typeof setup>) {
  const button = context.get('nav-logout');
  assert.ok(button, 'La barra lateral debe ofrecer el botón de cerrar sesión');
  assert.equal(typeof button.onclick, 'function', 'El botón debe estar conectado al cierre de sesión');
  return button.click();
}

test('cancelar el cierre de sesión conserva el acceso sin llamar al backend ni recargar', async t => {
  const context = setup(t);
  await initAuthGuard();
  const pending = startLogout(context);
  assert.ok(context.get('dialog-confirm').classList.contains('active'));
  context.get('dialog-confirm-cancel').click();
  await pending;
  assert.deepEqual(context.calls, ['db_check_status']);
  assert.equal(context.reloads, 0);
  assert.equal(context.get('app-container').inert, false);
  assert.equal(context.get('nav-logout').disabled, false);
});

test('confirmar el cierre espera al bloqueo nativo antes de recargar y evita cierres duplicados', async t => {
  const { promise, resolve: finishLogout } = Promise.withResolvers<void>();
  const context = setup(t, { logout: () => promise });
  await initAuthGuard();
  const pending = startLogout(context);
  await context.get('dialog-confirm-accept').click();
  assert.deepEqual(context.calls, ['db_check_status', 'db_logout']);
  assert.equal(context.reloads, 0);
  await context.get('nav-logout').click();
  assert.deepEqual(context.calls, ['db_check_status', 'db_logout']);
  finishLogout();
  await pending;
  assert.equal(context.reloads, 1);
});

test('un error al guardar y cerrar la sesión permite reintentar sin recargar', async t => {
  t.mock.method(console, 'error', () => {});
  const context = setup(t, {
    logout: async () => {
      throw new Error('Disk unavailable');
    },
  });
  await initAuthGuard();
  const pending = startLogout(context);
  context.get('dialog-confirm-accept').click();
  await pending;
  assert.equal(context.reloads, 0);
  assert.equal(context.get('nav-logout').disabled, false);
  assert.equal(context.get('app-container').inert, false);
  assert.equal(context.get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

test('una bóveda bloqueada muestra el acceso y mantiene la aplicación fuera del foco', async t => {
  const context = setup(t, { unlocked: false });
  let unlockedCalls = 0;
  await initAuthGuard(() => {
    unlockedCalls++;
  });
  t.mock.timers.tick(100);
  assert.equal(context.get('auth-overlay').classList.contains('hidden'), false);
  assert.equal(context.get('auth-form-login').classList.contains('hidden'), false);
  assert.equal(context.get('app-container').inert, true);
  assert.equal(context.get('login-password').focused, true);
  assert.equal(unlockedCalls, 0);
});

test('una sesión desbloqueada permite interactuar con la aplicación', async t => {
  const context = setup(t);
  let unlockedCalls = 0;
  await initAuthGuard(() => {
    unlockedCalls++;
  });
  assert.equal(context.get('auth-overlay').classList.contains('hidden'), true);
  assert.equal(context.get('app-container').inert, false);
  assert.equal(unlockedCalls, 1);
});

test('si falla la comprobación de la bóveda se mantiene visible la pantalla de acceso', async t => {
  t.mock.method(console, 'error', () => {});
  const context = setup(t, { statusError: true });
  await initAuthGuard();
  assert.equal(context.get('auth-overlay').classList.contains('hidden'), false);
  assert.equal(context.get('app-container').inert, true);
});

test('la cadena false recibida de Tauri nunca desbloquea la interfaz', async t => {
  const context = setup(t);
  t.mock.method(console, 'error', () => {});
  t.mock.method(testCore(), 'invoke', async () => ({
    is_initialized: true,
    is_unlocked: 'false',
    needs_migration: false,
  }));
  await initAuthGuard();
  assert.equal(context.get('auth-overlay').classList.contains('hidden'), false);
  assert.equal(context.get('app-container').inert, true);
  assert.equal(context.get('auth-form-login').classList.contains('hidden'), false);
});

test('un envío doble de recuperación solo cambia la clave una vez y la borra al confirmar', async t => {
  const c = setup(t, { unlocked: false });
  let unlocks = 0;
  await initAuthGuard(() => {
    unlocks++;
  });
  c.get('btn-goto-recover').click();
  const field = c.get('recover-key'),
    pass = c.get('recover-password');
  field.value = 'demo';
  pass.value = 'prueba-76';
  const form = c.get('auth-form-recover');
  await Promise.all([form.onsubmit({ preventDefault() {} }), form.onsubmit({ preventDefault() {} })]);
  assert.equal(c.calls.filter(name => name === 'db_recover_access').length, 1);
  assert.equal(field.value, '');
  assert.equal(pass.value, '');
  assert.equal(c.get('display-recovery-key').value, 'renovada');
  assert.equal(unlocks, 0);
  c.get('btn-confirm-recovery-done').click();
  c.get('btn-confirm-recovery-done').click();
  assert.equal(unlocks, 1);
  assert.equal(c.get('display-recovery-key').value, '');
});

test('la contraseña visible se limpia y se vuelve a ocultar al desbloquear', async t => {
  const c = setup(t, { unlocked: false });
  await initAuthGuard();
  const field = c.get('login-password');
  field.value = 'solo-prueba';
  c.get('toggle-login-password-visibility').click();
  assert.equal(field.type, 'text');
  const login = () => c.get('auth-form-login').onsubmit({ preventDefault() {} });
  await Promise.all([login(), login()]);
  assert.equal(field.value, '');
  assert.equal(field.type, 'password');
  assert.equal(c.calls.filter(name => name === 'db_login').length, 1);
  assert.equal(c.get('app-container').inert, false);
});

test('la restauración inicial no se duplica y conserva la pantalla de acceso si se cancela', async t => {
  const c = setup(t, { unlocked: false });
  await initAuthGuard();
  const button = c.get('btn-onboarding-restore-backup');
  const first = button.click();
  const dialog = c.get('dialog-backup-password-accept');
  const other = button.click();
  const duplicate = c.get('dialog-backup-password-accept') !== dialog;
  c.get('dialog-backup-password-cancel').click();
  assert.equal(duplicate, false);
  await Promise.all([first, other]);
  assert.equal(button.disabled, false);
  assert.equal(c.get('app-container').inert, true);
  assert.deepEqual(c.calls, ['db_check_status']);
});

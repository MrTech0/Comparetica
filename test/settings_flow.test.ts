import { testCore } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from '../test-support/company_settings.ts';
import { initWizard } from '../src/js/views/wizard.ts';

test('un envío duplicado del asistente solo guarda una vez y un fallo permite reintentar', async t => {
  let writes = 0;
  const { get } = await setup(t, {
    includeWizard: true,
    saveConfig: async () => {
      writes++;
      throw new Error('No disponible');
    },
  });
  await initWizard();
  const submit = () => get('wizard-form').submit();
  await Promise.all([submit(), submit()]);
  assert.equal(writes, 1);
  assert.ok(get('dialog-welcome-wizard').classList.contains('active'));
  assert.equal(get('wizard-submit-btn').disabled, false);
  await submit();
  assert.equal(writes, 2);
});

test('la contraseña se cambia una sola vez y la clave desaparece al cerrar el diálogo', async t => {
  const ids = [
    'settings-security-form',
    'dialog-settings-new-key',
    'settings-display-new-key',
    'btn-settings-copy-new-key',
    'btn-settings-download-new-pdf',
    'btn-settings-close-new-key',
    'settings-current-password',
    'settings-new-password',
    'settings-new-password-confirm',
    'btn-save-security',
  ];
  const { get } = await setup(t, { extraControls: ids });
  const form = get('settings-security-form');
  const fields = ids.slice(6, 9).map(get);
  form.reset = () =>
    fields.forEach(field => {
      field.value = '';
    });
  form.querySelector = () => get('btn-save-security');
  fields[0].value = 'anterior';
  fields[1].value = fields[2].value = 'siguiente';
  let changes = 0;
  testCore().invoke = async (command, args) => {
    assert.equal(command, 'db_change_password');
    assert.deepEqual(args, { currentPassword: 'anterior', newPassword: 'siguiente' });
    changes++;
    return 'clave de prueba';
  };
  const submit = () => form.submit();
  await Promise.all([submit(), submit()]);
  assert.equal(changes, 1);
  assert.ok(fields.every(field => !field.value));
  assert.equal(get('settings-display-new-key').value, 'clave de prueba');
  get('btn-settings-close-new-key').click();
  assert.equal(get('settings-display-new-key').value, '');
});

test('un fallo del restablecimiento nativo no vacía primero la base ni anuncia éxito', async t => {
  const ids = [
    'factory-reset-btn',
    'dialog-reset-confirm',
    'dialog-reset-confirm-2',
    'dialog-reset-close',
    'dialog-reset-next',
    'reset-confirm-input',
    'dialog-reset-close-2',
    'dialog-reset-submit',
  ];
  const { get, local } = await setup(t, { extraControls: ids });
  let cleared = false;
  globalThis.localStorage.clear = () => {
    cleared = true;
  };
  const calls: string[] = [];
  testCore().invoke = async (...[name]) => {
    calls.push(name);
    if (name === 'factory_reset') throw new Error('Fallo de prueba');
  };
  get('factory-reset-btn').click();
  get('reset-confirm-input').value = 'BORRAR';
  const input = get('reset-confirm-input');
  assert.ok(input.oninput);
  input.oninput({ target: input });
  get('dialog-reset-next').click();
  await get('dialog-reset-submit').click();
  assert.deepEqual(calls, ['factory_reset']);
  assert.equal(cleared, false);
  assert.ok(local.has('company_logo'));
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

test('el asistente muestra la ruta nativa y cancelar vuelve al paso 2 sin guardar', async t => {
  let writes = 0;
  const { get } = await setup(t, {
    includeWizard: true,
    extraControls: ['wizard-step-2', 'wizard-backup-path-input', 'wizard-backup-browse-btn'],
    saveConfig: () => {
      writes++;
    },
  });
  const bridge = testCore();
  const invoke = bridge.invoke;
  let chosen = 'D:\\Mis copias';
  const legacy = 'D:\\Anterior\\Comparetica_backups';
  const attempts: string[] = [];
  bridge.invoke = async (...call) => {
    const [command, args] = call;
    if (command === 'select_backup_directory') return chosen;
    if (command === 'preview_backup_directory' && args?.parentPath) {
      return args.parentPath === legacy ? legacy + '\\Comparetica_backups' : 'D:\\Mis copias\\Comparetica_backups';
    }
    if (command === 'setup_backup_directory') {
      assert.ok(args.parentPath);
      attempts.push(args.parentPath);
      throw 'Cancelado por el usuario';
    }
    return invoke(...call);
  };
  await initWizard();
  const browse = get('wizard-backup-browse-btn');
  const field = get('wizard-backup-path-input');
  await browse.click();
  assert.equal(field.value, 'D:\\Mis copias\\Comparetica_backups');
  chosen = field.value;
  await browse.click();
  assert.equal(field.value, chosen);
  chosen = legacy;
  await browse.click();
  assert.equal(field.value, legacy + '\\Comparetica_backups');
  const step = get('wizard-step-2');
  step.style.display = 'none';
  await get('wizard-form').submit();
  assert.deepEqual(attempts, [chosen]);
  assert.equal(writes, 0);
  assert.equal(step.style.display, 'block');
  assert.equal(get('wizard-submit-btn').disabled, false);
  assert.equal(browse.disabled, false);
  assert.ok(get('dialog-welcome-wizard').classList.contains('active'));
  assert.equal(get('toast-container').children.length, 0);
});

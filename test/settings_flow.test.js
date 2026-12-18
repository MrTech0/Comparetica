import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from '../test-support/company_settings.js';
import { initWizard } from '../src/js/views/wizard.ts';

test('un envío duplicado del asistente solo guarda una vez y un fallo permite reintentar', async t => {
  let writes = 0;
  const { get, local } = await setup(t, {
    includeWizard: true,
    saveConfig: async () => {
      writes++;
      throw new Error('No disponible');
    },
  });
  await initWizard();
  const submit = () => get('wizard-form').onsubmit({ preventDefault() {} });
  await Promise.all([submit(), submit()]);
  assert.equal(writes, 1);
  assert.equal(local.has('first_run_completed'), false);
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
  globalThis.window.__TAURI__.core.invoke = async (command, args) => {
    assert.equal(command, 'db_change_password');
    assert.deepEqual(args, { currentPassword: 'anterior', newPassword: 'siguiente' });
    changes++;
    return 'clave de prueba';
  };
  const submit = () => form.onsubmit({ preventDefault() {} });
  await Promise.all([submit(), submit()]);
  assert.equal(changes, 1);
  assert.ok(fields.every(field => !field.value));
  assert.equal(get('settings-display-new-key').value, 'clave de prueba');
  get('btn-settings-close-new-key').onclick();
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
  const calls = [];
  globalThis.window.__TAURI__.core.invoke = async name => {
    calls.push(name);
    if (name === 'factory_reset') throw new Error('Fallo de prueba');
  };
  get('factory-reset-btn').onclick();
  get('reset-confirm-input').value = 'BORRAR';
  get('reset-confirm-input').oninput({ target: get('reset-confirm-input') });
  get('dialog-reset-next').onclick();
  await get('dialog-reset-submit').onclick();
  assert.deepEqual(calls, ['factory_reset']);
  assert.equal(cleared, false);
  assert.ok(local.has('company_logo'));
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

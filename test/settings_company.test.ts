import { testCore } from '../test-support/environment.ts';
import type { Company } from '../src/js/domain/company.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, newLogo } from '../test-support/company_settings.ts';
import { refreshCompanySettings } from '../src/js/views/settings.ts';

test('el entorno de la consultora restaura las propiedades globales originales de Node', async t => {
  const keys = ['window', 'document', 'confirm', 'localStorage', 'Image', 'FileReader', 'DataTransfer'];
  const descriptors = () => keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const before = descriptors();
  await t.test('instala los controles y el almacenamiento temporal', async context => {
    const { local } = await setup(context);
    assert.equal(globalThis.localStorage.getItem('company_logo'), local.get('company_logo'));
  });
  assert.deepEqual(descriptors(), before);
});

async function company(t: Parameters<typeof setup>[0], options: Parameters<typeof setup>[1] = {}) {
  const f = await setup(t, {
    extraControls: ['tab-btn-settings-company', 'panel-settings-company'],
    ...options,
  });
  const field = (name: string) => f.get('settings-company-' + name);
  field('logo').files = [];
  return {
    ...f,
    field,
    edit(name: string, value: string) {
      const input = field(name);
      input.value = value;
      input.oninput?.({ target: input });
    },
    open: () => f.get('tab-btn-settings-company').click(),
    stored: (): Company => {
      const raw = f.settings.get('company_config');
      assert.ok(raw);
      return JSON.parse(raw);
    },
    store: (data: Company) => f.settings.set('company_config', JSON.stringify(data)),
  };
}

// Pausar una respuesta de lectura o una escritura permite invertir el orden sin temporizadores.
function pauseRequest(expected: 'db_select' | 'db_execute' | 'save_company_logo', key?: string) {
  const core = testCore();
  const invoke = core.invoke;
  const started = Promise.withResolvers<void>();
  const response = Promise.withResolvers<void>();
  core.invoke = async (...call) => {
    const [command, args] = call;
    if (command !== expected || (key && (!('params' in args) || args.params?.[0] !== key))) return invoke(...call);
    core.invoke = invoke;
    const reading = command === 'db_select';
    const rows = reading ? await invoke(...call) : null;
    started.resolve();
    await response.promise;
    return reading ? rows : invoke(...call);
  };
  return { started: started.promise, release: response.resolve, fail: response.reject };
}

for (const key of ['company_config', 'company_logo']) {
  test(`Consultora respeta lo escrito y borrado mientras se lee ${key} y carga los demás campos`, async t => {
    const f = await company(t);
    f.store({ consultora_nombre: 'En disco', consultora_ciudad: 'Oviedo', consultora_email: 'info@example.com' });
    const read = pauseRequest('db_select', key);
    const opening = f.open();
    await read.started;
    f.edit('name', '  Nueva consultora ');
    f.edit('email', 'temporal@example.com');
    f.edit('email', '');
    read.release();
    await opening;
    assert.equal(f.field('name').value, '  Nueva consultora ');
    assert.equal(f.field('email').value, '');
    assert.equal(f.field('city').value, 'Oviedo');
    assert.equal(f.stored().consultora_nombre, 'En disco');
    await f.submit();
    assert.equal(f.stored().consultora_nombre, 'Nueva consultora');
    assert.equal(f.stored().consultora_email, '');
    assert.equal(f.stored().consultora_ciudad, 'Oviedo');
    f.store({ consultora_nombre: 'Cambio posterior' });
    await f.open();
    assert.equal(f.field('name').value, 'Cambio posterior');
  });
}

test('la lectura de Ajustes no pisa ediciones si se solapa con una apertura más reciente', async t => {
  const f = await company(t);
  const read = pauseRequest('db_select', 'company_logo');
  const first = refreshCompanySettings();
  await read.started;
  f.edit('name', 'Escrito antes de volver a la pestaña');
  f.store({ consultora_nombre: 'En disco', consultora_calle: 'Calle Nueva' });
  f.settings.set('company_logo', newLogo);
  await f.open();
  read.release();
  await first;
  assert.equal(f.field('street').value, 'Calle Nueva');
  assert.equal(f.field('name').value, 'Escrito antes de volver a la pestaña');
  assert.equal(f.field('logo-preview').children[0].src, newLogo);
});

test('el texto que se sigue editando durante el guardado queda pendiente para el próximo envío', async t => {
  const f = await company(t);
  const writing = pauseRequest('db_execute', 'company_config');
  f.edit('name', 'Primera versión');
  const save = f.submit();
  await writing.started;
  f.edit('name', 'Segunda versión');
  writing.release();
  await save;
  assert.equal(f.stored().consultora_nombre, 'Primera versión');
  assert.equal(f.field('name').value, 'Segunda versión');
  await f.submit();
  assert.equal(f.stored().consultora_nombre, 'Segunda versión');
});

test('borrar solo el logo conserva los campos editados sin guardarlos', async t => {
  const f = await company(t);
  f.edit('city', 'Sevilla');
  await f.field('logo-clear-btn').click();
  assert.equal(f.field('city').value, 'Sevilla');
  assert.equal(f.stored().consultora_ciudad, undefined);
  assert.equal(f.settings.has('company_logo'), false);
});

test('al editar contactos anteriores se pueden borrar los valores que también usaba el certificado', async t => {
  const f = await company(t);
  f.store({ name: 'Empresa', phone: '612345678', email: 'contacto@example.invalid', cif: 'A00000000' });
  await f.open();
  assert.equal(f.field('name').value, 'Empresa');
  assert.equal(f.field('phone').value, '612345678');
  assert.equal(f.field('email').value, 'contacto@example.invalid');
  f.edit('phone', '');
  f.edit('email', 'nueva@example.invalid');
  await f.submit();
  assert.equal(f.stored().phone, '');
  assert.equal(f.stored().consultora_telefono, '');
  assert.equal(f.stored().email, 'nueva@example.invalid');
  assert.equal(f.stored().cif, 'A00000000');
  await f.open();
  assert.equal(f.field('phone').value, '');
});

test('una consultora dañada bloquea el envío hasta que una nueva lectura es válida', async t => {
  const f = await company(t);
  const damaged = '{"consultora_nombre":"Consultora","consultora_cp":[]}';
  f.settings.set('company_config', damaged);
  await f.open();
  assert.equal(f.submitButton.disabled, true);
  f.edit('name', 'Borrador');
  await f.submit();
  assert.equal(f.settings.get('company_config'), damaged);
  f.store({ consultora_nombre: 'Corregida', consultora_cp: '01001' });
  await f.open();
  assert.equal(f.submitButton.disabled, false);
  assert.equal(f.field('name').value, 'Borrador');
  assert.equal(f.field('cp').value, '01001');
});

test('una lectura incompleta no permite guardar datos parciales y se puede reintentar', async t => {
  const f = await company(t);
  f.store({ consultora_nombre: 'En disco', consultora_ciudad: 'Valencia' });
  const read = pauseRequest('db_select', 'company_config');
  const opening = f.open();
  await read.started;
  f.edit('name', 'Borrador');
  await f.submit();
  read.fail(new Error('Lectura interrumpida'));
  await opening;
  assert.equal(f.field('name').value, 'Borrador');
  assert.equal(f.stored().consultora_nombre, 'En disco');
  assert.equal(f.submitButton.disabled, true);
  assert.equal(f.get('toast-container').children.at(-1)?.className, 'm3-toast error');
  await f.open();
  assert.equal(f.submitButton.disabled, false);
  assert.equal(f.field('name').value, 'Borrador');
  assert.equal(f.field('city').value, 'Valencia');
  await f.submit();
  assert.equal(f.stored().consultora_ciudad, 'Valencia');
  assert.equal(f.stored().consultora_nombre, 'Borrador');
});

test('un fallo al guardar conserva el borrador al reabrir Consultora y permite reintentar', async t => {
  let attempts = 0;
  const f = await company(t, {
    saveConfig: () => {
      if (++attempts === 1) throw new Error('Error de escritura');
    },
  });
  f.edit('phone', '612345678');
  await f.submit();
  assert.equal(f.stored().consultora_telefono, undefined);
  await f.open();
  assert.equal(f.field('phone').value, '612345678');
  await f.submit();
  assert.equal(f.stored().consultora_telefono, '612345678');
});

test('una lectura anterior al guardado no restaura el valor antiguo mientras se escribe el logo', async t => {
  const f = await company(t);
  f.field('logo').files = [new File(['logo'], 'logo.svg')];
  const writing = pauseRequest('db_execute', 'company_config');
  f.edit('name', 'Nueva empresa');
  const save = f.submit();
  await writing.started;
  const read = pauseRequest('db_select', 'company_config');
  const reopening = f.open();
  await read.started;
  const savingLogo = pauseRequest('save_company_logo');
  writing.release();
  await savingLogo.started;
  read.release();
  await reopening;
  const duringSave = f.field('name').value;
  f.edit('city', 'Toledo');
  savingLogo.release();
  await save;
  assert.equal(duringSave, 'Nueva empresa');
  assert.equal(f.field('name').value, 'Nueva empresa');
  assert.equal(f.field('city').value, 'Toledo');
  assert.equal(f.settings.get('company_logo'), newLogo);
});

test('Consultora mantiene la vista previa y el borrador si falla la lectura del logo y permite reintentar', async t => {
  const f = await company(t);
  const previous = f.field('logo-preview').children[0].src;
  f.edit('city', 'Bilbao');
  const read = pauseRequest('db_select', 'company_logo');
  const first = f.open();
  await read.started;
  read.fail(new Error('Lectura temporalmente bloqueada'));
  await first;
  assert.equal(f.field('logo-preview').children[0].src, previous);
  assert.match(f.get('toast-container').children.at(-1)?.innerText ?? '', /logotipo.*[Cc]onsultora/i);
  f.settings.set('company_logo', newLogo);
  await f.open();
  assert.equal(f.field('logo-preview').children[0].src, newLogo);
  assert.equal(f.field('city').value, 'Bilbao');
});

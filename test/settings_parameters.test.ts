import { mockGlobals, testCore } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getClientInactivityParams,
  getRenewalThresholds,
  saveClientInactivityParams,
  saveRenewalThresholds,
} from '../src/js/db.ts';
import { connectSqlite } from '../test-support/sqlite.ts';
import { loadParameters, setupParameters } from '../src/js/views/settings/parameters.ts';

const renewal = 'renewal_thresholds';
const inactivity = 'client_inactivity_params';
const thresholds = { critical: 17, warning: 45, radar: 100 };
const terms = { mesesNuevo: 8, diasVencimiento: 75 };

function setup(t: Parameters<typeof connectSqlite>[0]) {
  const sql = connectSqlite(t);
  sql.exec(`CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT NOT NULL, actualizado_en TEXT);
    CREATE TABLE clientes(id INTEGER, nombre_empresa TEXT, cif TEXT, estado TEXT);
    CREATE TABLE renovaciones(cliente_id INTEGER, fecha_vencimiento TEXT);`);
  const store = (key: string, value: unknown) =>
    sql.prepare('INSERT OR REPLACE INTO ajustes (clave,valor) VALUES (?,?)').run(key, JSON.stringify(value));
  const read = (key: string): unknown => {
    const raw = sql.prepare('SELECT valor FROM ajustes WHERE clave=?').get(key)?.valor;
    assert.ok(typeof raw === 'string');
    return JSON.parse(raw);
  };
  store(renewal, thresholds);
  store(inactivity, terms);

  class Field {
    value = '';
    disabled = false;
    style = {};
    classList = { add() {}, remove() {} };
    declare hidden: boolean;
    declare innerText: string;
    declare last?: Field;
    declare input?: () => void;
    declare click: () => Promise<void>;
    get valueAsNumber() {
      return Number(this.value);
    }
    reportValidity() {
      return Number(this.value) > 0;
    }
    addEventListener(event: string, fn: EventListener) {
      Object.assign(this, { [event]: fn });
    }
    appendChild(node: Field) {
      this.last = node;
    }
    edit(value: number | string) {
      this.value = String(value);
      this.input?.();
    }
  }
  const nodes = new Map<string | symbol, Field>();
  function get(id: string | symbol) {
    const node = nodes.get(id) ?? new Field();
    nodes.set(id, node);
    return node;
  }
  mockGlobals(t, {
    localStorage: { getItem: () => null },
    document: { getElementById: get, createElement: () => get(Symbol()), addEventListener() {} },
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'error', () => {});
  const core = testCore();
  const invoke = core.invoke;
  // Retener una sola respuesta de SQLite, sin sustituir sus lecturas ni sus escrituras.
  function pause(key: string, command: 'db_select' | 'db_execute' = 'db_select') {
    const gate = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    core.invoke = async (...call) => {
      const [name, args] = call;
      if (name === command && args.params?.[0] === key) {
        core.invoke = invoke;
        const result = await invoke(...call);
        started.resolve();
        await gate.promise;
        return result;
      }
      return invoke(...call);
    };
    return { started: started.promise, resume: gate.resolve, fail: gate.reject };
  }
  setupParameters();
  return {
    sql,
    read,
    store,
    pause,
    get,
    critical: get('settings-renewal-critical-days'),
    warning: get('settings-renewal-warning-days'),
    months: get('settings-client-inactive-new-months'),
    days: get('settings-client-inactive-expiry-days'),
    saveThresholds: get('btn-save-renewal-params'),
    saveTerms: get('btn-save-client-inactivity-params'),
  };
}

test('al abrir Parámetros se conserva lo escrito y lo borrado antes de recibir cada grupo', async t => {
  const f = setup(t);
  const gate = f.pause(renewal);
  const loading = loadParameters();
  await gate.started;
  f.critical.edit(21);
  f.months.edit('');
  gate.resume();
  await loading;
  assert.equal(f.critical.value, '21');
  assert.equal(f.months.value, '');
  assert.equal(f.warning.value, '45');
  assert.equal(f.days.value, '75');
  await f.saveTerms.click();
  assert.deepEqual(f.read(inactivity), terms);
});

test('la carga desactiva solo el guardado del grupo que sigue pendiente', async t => {
  const f = setup(t);
  const gate = f.pause(renewal);
  const loading = loadParameters();
  await gate.started;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.saveThresholds.disabled, true);
  assert.equal(f.saveTerms.disabled, false);
  assert.equal(f.months.value, '8');
  f.days.edit(26);
  await f.saveTerms.click();
  gate.resume();
  await loading;
  assert.deepEqual(f.read(inactivity), { mesesNuevo: 8, diasVencimiento: 26 });
});

test('una respuesta de una apertura anterior no cambia valores ni desbloquea el grupo fallido', async t => {
  const f = setup(t);
  const gate = f.pause(renewal);
  const first = loadParameters();
  await gate.started;
  f.store(renewal, { ...thresholds, critical: 23 });
  await loadParameters();
  gate.resume();
  await first;
  assert.equal(f.critical.value, '23');
  const stale = f.pause(inactivity);
  const old = loadParameters();
  await stale.started;
  const failure = f.pause(inactivity);
  const current = loadParameters();
  await failure.started;
  failure.fail(new Error('lectura fallida'));
  await current;
  stale.resume();
  await old;
  assert.equal(f.saveTerms.disabled, true);
});

for (const key of [renewal, inactivity]) {
  test(key + ' conserva la configuración y el borrador ante un fallo de lectura y permite reintentar', async t => {
    const f = setup(t);
    await loadParameters();
    const isRenewal = key === renewal;
    const field = isRenewal ? f.critical : f.months;
    const save = isRenewal ? f.saveThresholds : f.saveTerms;
    const other = isRenewal ? f.saveTerms : f.saveThresholds;
    const original = f.read(key);
    field.edit(11);
    const gate = f.pause(key);
    const loading = loadParameters();
    await gate.started;
    gate.fail(new Error('fallo de lectura'));
    await loading;
    await save.click();
    assert.deepEqual(f.read(key), original);
    assert.equal(field.value, '11');
    assert.equal(save.disabled, true);
    assert.equal(other.disabled, false);
    const group = isRenewal ? 'renewal' : 'client-inactivity';
    assert.equal(f.get(group + '-params-error').hidden, false);
    await f.get('btn-retry-' + group + '-params').click();
    assert.equal(f.get(group + '-params-error').hidden, true);
    assert.equal(save.disabled, false);
    await save.click();
    assert.deepEqual(f.read(key), isRenewal ? { ...thresholds, critical: 11 } : { ...terms, mesesNuevo: 11 });
  });

  test(key + ' conserva ediciones durante el guardado y descarta recargas simultáneas', async t => {
    const f = setup(t);
    await loadParameters();
    const field = key === renewal ? f.critical : f.months;
    const save = key === renewal ? f.saveThresholds : f.saveTerms;
    field.edit(10);
    const gate = f.pause(key, 'db_execute');
    const writing = save.click();
    await gate.started;
    field.edit(12);
    const reload = loadParameters();
    gate.resume();
    await Promise.all([writing, reload]);
    await loadParameters();
    assert.equal(field.value, '12');
    assert.equal(save.disabled, false);
    await save.click();
    assert.deepEqual(f.read(key), key === renewal ? { ...thresholds, critical: 12 } : { ...terms, mesesNuevo: 12 });
    f.store(key, key === renewal ? thresholds : terms);
    await loadParameters();
    assert.equal(field.value, key === renewal ? '17' : '8');
  });
}

test('si falla la escritura, el borrador se mantiene incluso al salir y volver a entrar', async t => {
  const f = setup(t);
  await loadParameters();
  f.days.edit(42);
  f.sql.exec("CREATE TRIGGER ocupado BEFORE UPDATE ON ajustes BEGIN SELECT RAISE(ABORT,'ocupado'); END");
  await f.saveTerms.click();
  f.sql.exec('DROP TRIGGER ocupado');
  await loadParameters();
  assert.equal(f.days.value, '42');
  assert.deepEqual(f.read(inactivity), terms);
  await f.saveTerms.click();
  assert.deepEqual(f.read(inactivity), { mesesNuevo: 8, diasVencimiento: 42 });
});

test('solo una configuración ausente admite valores iniciales, una dañada queda protegida', async t => {
  const f = setup(t);
  f.sql.exec("UPDATE ajustes SET valor='{' WHERE clave='renewal_thresholds'");
  f.store(inactivity, { mesesNuevo: 3 });
  await loadParameters();
  assert.equal(f.saveTerms.disabled, true);
  assert.equal(f.saveThresholds.disabled, true);
  f.sql.exec('DELETE FROM ajustes');
  await loadParameters();
  assert.equal(f.saveTerms.disabled, false);
  assert.equal(f.saveThresholds.disabled, false);
  assert.equal(f.months.value, '3');
  assert.equal(f.days.value, '30');
  assert.equal(f.critical.value, '30');
});

test('una lectura antigua de ajustes ausentes no inicializa por encima de valores nuevos', async t => {
  const f = setup(t);
  f.sql.exec('DELETE FROM ajustes');
  const gate = f.pause(inactivity);
  const old = loadParameters();
  await gate.started;
  f.store(inactivity, terms);
  await loadParameters();
  gate.resume();
  await old;
  assert.deepEqual(f.read(inactivity), terms);
  assert.equal(f.days.value, '75');
});

test('la inicialización del radar y la inactividad no puede reemplazar un ajuste guardado durante la consulta', async t => {
  const f = setup(t);
  for (const [key, read, values] of [
    [renewal, getRenewalThresholds, thresholds],
    [inactivity, getClientInactivityParams, terms],
  ] as const) {
    f.sql.prepare('DELETE FROM ajustes WHERE clave=?').run(key);
    const gate = f.pause(key);
    const loading = read();
    await gate.started;
    f.store(key, values);
    gate.resume();
    const loaded = await loading;
    assert.deepEqual(f.read(key), values);
    for (const [name, value] of Object.entries(values)) assert.equal(Reflect.get(loaded, name), value);
  }
});

test('los umbrales del radar respetan el orden y los límites también al leer y escribir en SQLite', async t => {
  const f = setup(t);
  for (const invalid of [
    { critical: 46, warning: 45, radar: 100 },
    { critical: 17, warning: 101, radar: 100 },
    { critical: 181, warning: 200, radar: 365 },
    { critical: 1, warning: 1, radar: 366 },
    { critical: 0, warning: 30, radar: 90 },
    { critical: 1, warning: 1.5, radar: 90 },
  ]) {
    f.store(renewal, invalid);
    await loadParameters();
    assert.equal(f.saveThresholds.disabled, true);
    assert.equal(f.saveTerms.disabled, false);
    assert.deepEqual(await getRenewalThresholds(), { critical: 30, warning: 60, radar: 90 });
    assert.deepEqual(f.read(renewal), invalid);
    f.store(renewal, thresholds);
    await assert.rejects(saveRenewalThresholds(invalid), /renovación/);
    assert.deepEqual(f.read(renewal), thresholds);
  }
  await saveRenewalThresholds({ critical: 180, warning: 365, radar: 365 });
  assert.deepEqual(await getRenewalThresholds(), { critical: 180, warning: 365, radar: 365 });
});

test('la migración acepta los días anteriores en decimal y evita escribir un radar incoherente', async t => {
  const f = setup(t);
  f.sql.prepare('DELETE FROM ajustes WHERE clave=?').run(renewal);
  const local = new Map([
    ['renewal_critical_days', '0x10'],
    ['renewal_warning_days', '45'],
  ]);
  mockGlobals(t, { localStorage: { getItem: (key: string) => local.get(key) ?? null } });
  for (const value of ['0x10', '1e1', '46']) {
    local.set('renewal_critical_days', value);
    await loadParameters();
    assert.equal(f.saveThresholds.disabled, true);
    assert.equal(f.sql.prepare('SELECT valor FROM ajustes WHERE clave=?').get(renewal), undefined);
  }
  local.set('renewal_critical_days', '17');
  await loadParameters();
  assert.equal(f.saveThresholds.disabled, false);
  assert.deepEqual(f.read(renewal), { critical: 17, warning: 45, radar: 90 });
});

test('los plazos no se truncan, completan ni sustituyen por valores iniciales cuando son ilegibles', async t => {
  const f = setup(t);
  for (const invalid of [
    { mesesNuevo: 3 },
    { ...terms, mesesNuevo: 25 },
    { ...terms, diasVencimiento: 181 },
    { ...terms, mesesNuevo: 0 },
    { ...terms, diasVencimiento: 1.2 },
  ]) {
    f.store(inactivity, invalid);
    await loadParameters();
    assert.equal(f.saveTerms.disabled, true);
    assert.equal(f.saveThresholds.disabled, false);
    await assert.rejects(getClientInactivityParams(), /inactividad/);
    assert.deepEqual(f.read(inactivity), invalid);
    f.store(inactivity, terms);
    await assert.rejects(saveClientInactivityParams(invalid), /inactividad/);
    assert.deepEqual(f.read(inactivity), terms);
  }
});

test('al editar se conservan las claves anteriores y los campos de otras versiones', async t => {
  const f = setup(t);
  const extra = { anterior: { visible: true } };
  f.store(inactivity, { ...extra, cliente_inactivo_meses_nuevo: 3, diasVencimiento: 10 });
  f.store(renewal, { ...extra, ...thresholds });
  await loadParameters();
  assert.equal(f.months.value, '3');
  assert.equal(f.days.value, '10');
  f.months.edit(24);
  f.days.edit(180);
  await f.saveTerms.click();
  assert.deepEqual(f.read(inactivity), {
    ...extra,
    mesesNuevo: 24,
    diasVencimiento: 180,
    cliente_inactivo_meses_nuevo: 24,
  });
  assert.equal((await getClientInactivityParams()).cliente_inactivo_dias_vencimiento, 180);
  await saveRenewalThresholds({ ...thresholds, critical: 1 });
  assert.deepEqual(f.read(renewal), { ...extra, ...thresholds, critical: 1 });
});

test('un plazo incorrecto se puede corregir sin confundirlo con un fallo de escritura', async t => {
  const f = setup(t);
  await loadParameters();
  const toast = f.get('toast-container');
  f.critical.edit(50);
  await f.saveThresholds.click();
  assert.match(toast.last?.innerText ?? '', /menor a mayor/);
  assert.deepEqual(f.read(renewal), thresholds);
  f.months.edit(25);
  await f.saveTerms.click();
  assert.match(toast.last?.innerText ?? '', /inactividad/);
  assert.deepEqual(f.read(inactivity), terms);
  f.months.edit(24);
  await f.saveTerms.click();
  assert.deepEqual(f.read(inactivity), { mesesNuevo: 24, diasVencimiento: 75 });
});

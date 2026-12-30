import { prepareSql } from '../test-support/sqlite.ts';
import { mockGlobals, testCore, type Invocation } from '../test-support/environment.ts';
import { readComparison, type SavedComparison } from '../src/js/domain/comparisons.ts';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  addComparativa,
  getComparativas,
  getComparisonRecipient,
  getCompanyConfig,
  getCompanyLogo,
  saveCompanyConfig,
  saveCompanyLogo,
  deleteCompanyLogo,
} from '../src/js/db.ts';

const logoA = 'data:image/png;base64,bG9nbyBB';
const logoB = 'data:image/png;base64,bG9nbyBC';
const originalConfig = { consultora_nombre: 'Consultora original', consultora_email: 'original@example.invalid' };

function setup(t: TestContext, logo: string | null = logoA) {
  type BrandingCall = Invocation<
    'db_select' | 'db_execute' | 'get_company_logo' | 'delete_company_logo' | 'save_company_logo'
  >;
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT, actualizado_en TEXT);
    CREATE TABLE comparativas (id INTEGER PRIMARY KEY, cliente_nombre TEXT, cliente_cups TEXT,
      tipo_energia TEXT, datos_cliente_json TEXT, tarifa_luz_propuesta_id INTEGER, ahorro_luz_anual REAL,
      tarifa_gas_propuesta_id INTEGER, ahorro_gas_anual REAL, comision_total REAL, fecha TEXT DEFAULT CURRENT_TIMESTAMP, estado TEXT,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
    CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
    CREATE TABLE tarifas_luz (id INTEGER, nombre TEXT, comercializadora_id INTEGER);
    CREATE TABLE tarifas_gas (id INTEGER, nombre TEXT, comercializadora_id INTEGER);
    CREATE TABLE comercializadoras (id INTEGER, nombre TEXT);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, nombre_empresa TEXT, email TEXT,estado TEXT,bloqueado_en TEXT,bloqueado_hasta TEXT);
  `);
  const local = new Map<string, string>();
  let failPreserving = false;
  let nativeLogo = logo;
  sql.prepare('INSERT INTO ajustes VALUES (?, ?, NULL)').run('company_config', JSON.stringify(originalConfig));
  if (logo) sql.prepare('INSERT INTO ajustes VALUES (?, ?, NULL)').run('company_logo', logo);
  const localStorage = {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => local.set(key, value),
    removeItem: (key: string) => local.delete(key),
  };
  const core = {
    invoke: async (...[command, args]: BrandingCall) => {
      if (command === 'get_company_logo') return nativeLogo;
      if (command === 'delete_company_logo') {
        nativeLogo = null;
        return null;
      }
      if (command === 'save_company_logo') {
        nativeLogo = args.base64Data;
        return 'logo.png';
      }
      const { query, params } = args;
      assert.ok(['db_select', 'db_execute'].includes(command), `unexpected command: ${command}`);
      if (failPreserving && /UPDATE comparativas/.test(query)) throw new Error('No se puede conservar el historial');
      const statement = prepareSql(sql, { query, params });
      if (command === 'db_select') return statement.all();
      const result = statement.run();
      return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
    },
  };
  mockGlobals(t, { localStorage, window: { __TAURI__: { core } } });
  t.after(() => sql.close());
  const data = (id: number) =>
    readComparison(sql.prepare('SELECT datos_cliente_json FROM comparativas WHERE id = ?').get(id)?.datos_cliente_json);
  const legacy = (
    id: number,
    input: SavedComparison = { currentGasCost: 600, proposedTariffSnapshot: { nombre: 'Tarifa original' } },
  ) => {
    sql.exec("INSERT OR IGNORE INTO clientes(id,nombre_empresa) VALUES (99,'Histórico')");
    sql
      .prepare('INSERT INTO comparativas (id, cliente_nombre, tipo_energia, datos_cliente_json) VALUES (?, ?, ?, ?)')
      .run(id, 'Cliente de prueba', 'GAS', JSON.stringify({ clientId: 99, ...input }));
  };
  const add = (input: SavedComparison = {}) =>
    addComparativa('Cliente de prueba', 'ES0031000000000001AB', 'GAS', input, null, 0, 10, 100, 20);
  return {
    sql,
    core,
    data,
    legacy,
    add,
    failPreserving: () => {
      failPreserving = true;
    },
  };
}

test('el historial sigue disponible y aplaza la copia de la consultora si sus datos son ilegibles', async t => {
  const f = setup(t);
  f.legacy(1);
  f.legacy(2, { companySnapshot: { config: { name: 'Fijada' }, logo: null } });
  f.sql.exec("UPDATE ajustes SET valor='{' WHERE clave='company_config'");
  assert.equal((await getComparativas()).length, 2);
  assert.equal(f.data(1).companySnapshot, undefined);
  assert.equal(f.data(2).companySnapshot?.config?.name, 'Fijada');
  await assert.rejects(saveCompanyLogo(logoB), /consultora/i);
  f.sql.prepare("UPDATE ajustes SET valor=? WHERE clave='company_config'").run(JSON.stringify(originalConfig));
  await getComparativas();
  assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo: logoA });
  assert.equal(f.data(2).companySnapshot?.config?.name, 'Fijada');
});

test('una configuración ilegible en SQLite no se sustituye por una copia antigua ni se fija en el historial', async t => {
  const f = setup(t);
  f.legacy(1);
  localStorage.setItem('company_config', JSON.stringify({ consultora_nombre: 'Copia anterior' }));
  for (const raw of [
    '{"dato":"PRIVADO",}',
    'null',
    '[]',
    '{"consultora_nombre":["PRIVADO"]}',
    '{"consultora_email":false}',
  ]) {
    f.sql.prepare("UPDATE ajustes SET valor=? WHERE clave='company_config'").run(raw);
    await assert.rejects(getCompanyConfig(), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /consultora/i);
      assert.doesNotMatch(error.message, /PRIVADO/);
      return true;
    });
    await assert.rejects(saveCompanyConfig({ consultora_nombre: 'Nueva' }), /consultora/i);
    assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_config'").get()?.valor, raw);
    assert.equal(f.data(1).companySnapshot, undefined);
  }
});

test('la edición conserva las claves de la consultora sin copiar ajustes ajenos a la comparativa', async t => {
  const f = setup(t);
  const old = { name: 'Anterior', cif: 'A00000000', phone: 612345678, consultora_numero: 12, consultora_cp: '03001' };
  const extra = { extension: { visible: true }, ruta: 'PRIVADO' };
  const config = { ...old, ...extra };
  f.sql.prepare("UPDATE ajustes SET valor=? WHERE clave='company_config'").run(JSON.stringify(config));
  f.legacy(1);
  const expected = { ...old, phone: '612345678', consultora_numero: '12' };
  assert.deepEqual(await getCompanyConfig(), expected);
  await saveCompanyConfig({ consultora_nombre: 'Nueva' });
  assert.deepEqual(f.data(1).companySnapshot?.config, expected);
  const raw = f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_config'").get()?.valor;
  assert.ok(typeof raw === 'string');
  assert.deepEqual(JSON.parse(raw), { ...expected, ...extra, consultora_nombre: 'Nueva' });
});

test('una migración tardía de la consultora conserva la configuración guardada durante la lectura', async t => {
  const { sql, core } = setup(t);
  sql.exec("DELETE FROM ajustes WHERE clave='company_config'");
  localStorage.setItem('company_config', JSON.stringify({ consultora_nombre: 'Anterior' }));
  const invoke = core.invoke;
  core.invoke = async (...call) => {
    const result = await invoke(...call);
    if (call[0] === 'db_select') {
      core.invoke = invoke;
      sql
        .prepare("INSERT INTO ajustes (clave, valor) VALUES ('company_config', ?)")
        .run(JSON.stringify(originalConfig));
    }
    return result;
  };
  assert.deepEqual(await getCompanyConfig(), originalConfig);
  assert.deepEqual(await getCompanyConfig(), originalConfig);
});

test('el primer arranque migra el contacto anterior y conserva las claves que aún no conoce', async t => {
  const { sql } = setup(t);
  sql.exec("DELETE FROM ajustes WHERE clave='company_config'");
  const old = { consultora_cp: 28000, consultora_telefono: 612345678, otra: { version: 1 } };
  localStorage.setItem('company_config', JSON.stringify(old));
  assert.deepEqual(await getCompanyConfig(), { consultora_cp: '28000', consultora_telefono: '612345678' });
  const raw = sql.prepare("SELECT valor FROM ajustes WHERE clave='company_config'").get()?.valor;
  assert.ok(typeof raw === 'string');
  assert.deepEqual(JSON.parse(raw), { ...old, consultora_cp: '28000', consultora_telefono: '612345678' });
});

test('si falla el borrado nativo del logo, se conserva la configuración y se permite reintentar', async t => {
  const { sql, core } = setup(t);
  const local = globalThis.localStorage;
  local.setItem('company_logo', logoA);
  const invoke = core.invoke;
  core.invoke = async (...call) => {
    if (call[0] === 'delete_company_logo') throw new Error('Logo bloqueado');
    return invoke(...call);
  };
  await assert.rejects(deleteCompanyLogo(), /Logo bloqueado/);
  const logo = () => sql.prepare("SELECT valor FROM ajustes WHERE clave = 'company_logo'").get()?.valor;
  assert.equal(logo(), logoA);
  assert.equal(local.getItem('company_logo'), logoA);
  core.invoke = invoke;
  await deleteCompanyLogo();
  assert.equal(logo(), undefined);
  assert.equal(local.getItem('company_logo'), null);
});

test('el historial conserva una fila y el destinatario por identificador aunque cambie el nombre', async t => {
  const f = setup(t);
  f.sql.exec(`INSERT INTO clientes(id,nombre_empresa,email) VALUES
    (1,'Cliente de prueba','otro@example.invalid'), (2,'Cliente de prueba','original@example.invalid')`);
  await f.add({ clientId: 2 });
  const recipients = async () => (await getComparativas()).map(row => row.cliente_email);
  assert.deepEqual(await recipients(), ['original@example.invalid']);
  f.sql.exec("UPDATE clientes SET nombre_empresa='Nuevo nombre' WHERE id=2");
  assert.deepEqual(await recipients(), ['original@example.invalid']);
  f.sql.exec('DELETE FROM clientes WHERE id=2');
  assert.deepEqual(await recipients(), []);
});

test('una coincidencia solo por nombre no basta para ofrecer un destinatario, aunque la ficha sea única', async t => {
  const f = setup(t);
  f.legacy(1, { clientId: undefined });
  f.sql.exec("INSERT INTO clientes(id,nombre_empresa,email) VALUES (1,'Cliente de prueba','unico@example.invalid')");
  assert.deepEqual(
    (await getComparativas()).map(row => row.cliente_email),
    [],
  );
  f.sql.exec("INSERT INTO clientes(id,nombre_empresa,email) VALUES (2,'Cliente de prueba','otro@example.invalid')");
  assert.deepEqual(
    (await getComparativas()).map(row => row.cliente_email),
    [],
  );
});

for (const logo of [logoA, null]) {
  test(`a saved comparison keeps its ${logo ? 'custom' : 'default'} branding after settings change`, async t => {
    const f = setup(t, logo);
    f.sql.exec("INSERT INTO clientes(id,nombre_empresa,email) VALUES (1,'Cliente de prueba',NULL)");
    await f.add({ clientId: 1, currentGasCost: 600 });
    await saveCompanyConfig({ consultora_nombre: 'Consultora nueva' });
    await saveCompanyLogo(logoB);
    await deleteCompanyLogo();
    assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo });
    assert.equal(f.data(1).currentGasCost, 600);
  });
}

test('saving an already calculated comparison retains the captured branding', async t => {
  const f = setup(t, logoB);
  const companySnapshot = { config: { consultora_nombre: 'Consultora al calcular' }, logo: logoA };
  f.sql.exec("INSERT INTO clientes(id,nombre_empresa,email) VALUES (1,'Cliente de prueba',NULL)");
  await f.add({ clientId: 1, companySnapshot });
  assert.deepEqual(f.data(1).companySnapshot, companySnapshot);
});

test('loading legacy history freezes its available branding once and preserves the calculations', async t => {
  const f = setup(t);
  f.legacy(1);
  const rows = await getComparativas();
  assert.deepEqual(readComparison(rows[0].datos_cliente_json).companySnapshot, { config: originalConfig, logo: logoA });
  await saveCompanyLogo(logoB);
  await saveCompanyConfig({ consultora_nombre: 'Consultora nueva' });
  await getComparativas();
  assert.deepEqual(f.data(1), {
    clientId: 99,
    currentGasCost: 600,
    proposedTariffSnapshot: { nombre: 'Tarifa original' },
    companySnapshot: { config: originalConfig, logo: logoA },
  });
});

for (const [name, update] of [
  ['removing the logo', () => deleteCompanyLogo()],
  ['replacing the logo', () => saveCompanyLogo(logoB)],
  ['editing the company', () => saveCompanyConfig({ consultora_nombre: 'Consultora nueva' })],
] as const) {
  test(`${name} preserves legacy comparisons before modifying settings`, async t => {
    const f = setup(t);
    f.legacy(1);
    await update();
    assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo: logoA });
  });
  test(`${name} is aborted if legacy branding cannot be preserved`, async t => {
    const f = setup(t);
    f.legacy(1);
    f.failPreserving();
    await assert.rejects(update, /conservar el historial/);
    assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave = 'company_logo'").get()?.valor, logoA);
    const raw = f.sql.prepare("SELECT valor FROM ajustes WHERE clave = 'company_config'").get()?.valor;
    assert.ok(typeof raw === 'string');
    assert.deepEqual(JSON.parse(raw), originalConfig);
  });
}

test('a legacy comparison made with the default logo never adopts a later custom logo', async t => {
  const f = setup(t, null);
  f.legacy(1);
  await saveCompanyLogo(logoB);
  assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo: null });
});

test('legacy preservation skips damaged JSON and leaves existing snapshots intact', async t => {
  const f = setup(t);
  f.sql.prepare('INSERT INTO comparativas (id, datos_cliente_json) VALUES (?, ?)').run(1, '{invalid');
  const frozen = {
    companySnapshot: { config: { consultora_nombre: 'Otra consultora' }, logo: null },
    currentGasCost: 123,
  };
  f.legacy(2, frozen);
  f.legacy(3);
  await deleteCompanyLogo();
  assert.equal(
    f.sql.prepare('SELECT datos_cliente_json FROM comparativas WHERE id = 1').get()?.datos_cliente_json,
    '{invalid',
  );
  assert.deepEqual(f.data(2), { clientId: 99, ...frozen });
  assert.equal(f.data(3).companySnapshot?.logo, logoA);
});

test('el borrador verifica la ficha y su correo actuales sin reutilizar un registro reasignado', async t => {
  const f = setup(t);
  f.sql.exec(`INSERT INTO clientes(id,nombre_empresa,email) VALUES
    (1,'Cliente de prueba','original@example.invalid'), (2,'Cliente de prueba','otro@example.invalid')`);
  await f.add({ clientId: 1 });
  const [record] = await getComparativas();
  assert.equal(await getComparisonRecipient(record), 'original@example.invalid');
  f.sql.exec("UPDATE clientes SET email='actual@example.invalid' WHERE id=1");
  assert.equal(await getComparisonRecipient(record), 'actual@example.invalid');
  f.sql.exec(`UPDATE comparativas SET datos_cliente_json='{"clientId":2}'`);
  assert.equal(await getComparisonRecipient(record), null);
  f.sql.exec('DELETE FROM comparativas');
  assert.equal(await getComparisonRecipient(record), null);
});

test('no se guarda una nueva comparativa sin ficha o después de borrar la seleccionada', async t => {
  const f = setup(t);
  f.sql.exec("INSERT INTO clientes(id,nombre_empresa,email) VALUES (1,'Cliente de prueba',NULL)");
  await assert.rejects(f.add({}), /cliente|ficha/i);
  f.sql.exec('DELETE FROM clientes WHERE id=1');
  await assert.rejects(f.add({ clientId: 1 }), /cliente|ficha/i);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 0);
});

for (const [reason, reply] of [
  [
    'archivo bloqueado',
    () => {
      throw new Error('Ruta PRIVADA');
    },
  ],
  ['tipo inesperado', () => ({ logo: 'PRIVADO' })],
  ['archivo vacío', () => 'data:image/png;base64,'],
  ['texto que no es una imagen', () => 'PRIVADO'],
  ['base64 inválido', () => 'data:image/png;base64,!!'],
] as const) {
  test('el historial aplaza la copia del logotipo y la reintenta · ' + reason, async t => {
    const f = setup(t);
    f.sql.exec("DELETE FROM ajustes WHERE clave='company_logo'");
    f.legacy(1);
    const previous = { config: { name: 'Anterior' }, logo: logoB };
    f.legacy(2, { companySnapshot: previous });
    const core = testCore();
    const invoke = core.invoke;
    core.invoke = async (...call) => (call[0] === 'get_company_logo' ? reply() : invoke(...call));
    const rows = await getComparativas();
    assert.deepEqual(
      rows.map(row => row.id),
      [2, 1],
    );
    assert.equal(readComparison(rows[1].datos_cliente_json).companySnapshot, undefined);
    assert.equal(f.data(1).companySnapshot, undefined);
    assert.deepEqual(f.data(2).companySnapshot, previous);
    assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_logo'").get(), undefined);
    await assert.rejects(getCompanyLogo(), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /logotipo/i);
      assert.doesNotMatch(error.message, /PRIVAD/);
      return true;
    });

    core.invoke = invoke;
    await getComparativas();
    assert.equal(f.data(1).currentGasCost, 600);
    assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo: logoA });
    assert.deepEqual(f.data(2).companySnapshot, previous);
    await saveCompanyLogo(logoB);
    await getComparativas();
    assert.equal(f.data(1).companySnapshot?.logo, logoA);
  });
}

test('mientras no pueda recuperar el logo anterior no se reemplaza la identidad ni se borra el archivo', async t => {
  const f = setup(t);
  f.sql.exec(
    "DELETE FROM ajustes WHERE clave='company_logo'; INSERT INTO clientes(id,nombre_empresa,email) VALUES(1,'Cliente de prueba',NULL)",
  );
  f.legacy(1);
  const invoke = f.core.invoke;
  f.core.invoke = async (...call) => {
    if (call[0] === 'get_company_logo') throw new Error('Lectura temporalmente bloqueada');
    return invoke(...call);
  };
  await assert.rejects(saveCompanyConfig({ consultora_nombre: 'Nueva' }), /logotipo/i);
  await assert.rejects(saveCompanyLogo(logoB), /logotipo/i);
  await assert.rejects(deleteCompanyLogo(), /logotipo/i);
  await assert.rejects(f.add({ clientId: 1 }), /logotipo/i);
  assert.deepEqual(await getCompanyConfig(), originalConfig);
  assert.equal(f.data(1).companySnapshot, undefined);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM comparativas').get()?.n, 1);
  f.core.invoke = invoke;
  await saveCompanyLogo(logoB);
  assert.deepEqual(f.data(1).companySnapshot, { config: originalConfig, logo: logoA });
  assert.equal(await getCompanyLogo(), logoB);
});

test('la recuperación tardía de un logotipo anterior no sustituye el guardado en SQLite', async t => {
  const f = setup(t);
  f.sql.exec("DELETE FROM ajustes WHERE clave='company_logo'");
  f.legacy(1);
  const invoke = f.core.invoke;
  f.core.invoke = async (...call) => {
    if (call[0] === 'get_company_logo') {
      f.sql.prepare("INSERT INTO ajustes(clave,valor) VALUES ('company_logo',?)").run(logoB);
    }
    return invoke(...call);
  };
  await getComparativas();
  assert.equal(await getCompanyLogo(), logoB);
  assert.equal(f.data(1).companySnapshot?.logo, logoB);
});

test('un logotipo ilegible en SQLite no se sustituye por una copia anterior del navegador', async t => {
  const f = setup(t);
  f.legacy(1);
  localStorage.setItem('company_logo', logoB);
  const damaged = '{"contenido":"PRIVADO"}';
  f.sql.prepare("UPDATE ajustes SET valor=? WHERE clave='company_logo'").run(damaged);
  assert.equal((await getComparativas()).length, 1);
  assert.equal(f.data(1).companySnapshot, undefined);
  assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_logo'").get()?.valor, damaged);
  f.sql.prepare("UPDATE ajustes SET valor=? WHERE clave='company_logo'").run(logoA);
  await getComparativas();
  assert.equal(f.data(1).companySnapshot?.logo, logoA);
});

test('la lectura fallida de SQLite permite consultar el historial y recuperar la copia en el siguiente intento', async t => {
  const f = setup(t);
  f.legacy(1);
  const invoke = f.core.invoke;
  f.core.invoke = async (...call) => {
    if (call[0] === 'db_select' && call[1].params?.[0] === 'company_logo') throw new Error('Temporal');
    return invoke(...call);
  };
  assert.equal((await getComparativas()).length, 1);
  assert.equal(f.data(1).companySnapshot, undefined);
  f.core.invoke = invoke;
  await getComparativas();
  assert.equal(f.data(1).companySnapshot?.logo, logoA);
});

test('si el navegador no entrega el logotipo se espera a la recuperación sin recurrir al archivo antiguo', async t => {
  const f = setup(t);
  f.sql.exec("DELETE FROM ajustes WHERE clave='company_logo'");
  f.legacy(1);
  localStorage.setItem('company_logo', logoB);
  const read = t.mock.method(localStorage, 'getItem', () => {
    throw new Error('No disponible');
  });
  assert.equal((await getComparativas()).length, 1);
  assert.equal(f.data(1).companySnapshot, undefined);
  read.mock.restore();
  await getComparativas();
  assert.equal(f.data(1).companySnapshot?.logo, logoB);
  assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_logo'").get()?.valor, logoB);
});

for (const encrypted of [true, false]) {
  test(
    'un logotipo que el navegador no puede decodificar queda pendiente · ' +
      (encrypted ? 'SQLite' : 'archivo anterior'),
    async t => {
      const f = setup(t);
      if (!encrypted) f.sql.exec("DELETE FROM ajustes WHERE clave='company_logo'");
      f.legacy(1);
      let broken = true;
      class Decoder {
        src = '';
        async decode() {
          if (broken || this.src !== logoA) throw new Error('Imagen dañada');
        }
      }
      mockGlobals(t, { Image: Decoder });
      assert.equal((await getComparativas()).length, 1);
      assert.equal(f.data(1).companySnapshot, undefined);
      assert.equal(
        f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_logo'").get()?.valor,
        encrypted ? logoA : undefined,
      );
      broken = false;
      await getComparativas();
      assert.equal(f.data(1).companySnapshot?.logo, logoA);
    },
  );
}

test('un ajuste nulo que impide migrar un archivo existente no confirma la ausencia de logotipo', async t => {
  const f = setup(t);
  f.legacy(1);
  f.sql.exec("UPDATE ajustes SET valor='null' WHERE clave='company_logo'");
  assert.equal((await getComparativas()).length, 1);
  assert.equal(f.data(1).companySnapshot, undefined);
  assert.equal(f.sql.prepare("SELECT valor FROM ajustes WHERE clave='company_logo'").get()?.valor, 'null');
  f.sql.exec("DELETE FROM ajustes WHERE clave='company_logo'");
  await getComparativas();
  assert.equal(f.data(1).companySnapshot?.logo, logoA);
});

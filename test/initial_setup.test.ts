import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setup } from '../test-support/company_settings.ts';
import { testCore } from '../test-support/environment.ts';
import { connectWithSchema } from '../test-support/sqlite.ts';
import { initInitialSetup as start } from '../src/js/views/wizard.ts';

async function installation(t: TestContext) {
  const { get, local } = await setup(t, {
    includeWizard: true,
    extraControls: [
      'wizard-backup-path-input',
      'dialog-initial-agent-setup',
      'form-initial-agent-setup',
      'table-agents-body',
      'search-agents-input',
    ],
  });
  local.clear();
  const sql = connectWithSchema(t);
  const bridge = testCore();
  const invoke = bridge.invoke;
  const folders: string[] = [];
  bridge.invoke = async (...call) => {
    const [command] = call;
    if (command === 'get_company_config') return {};
    if (command === 'preview_backup_directory' || command === 'setup_backup_directory') {
      folders.push(command);
      return 'C:\\Prueba\\Comparetica_backups';
    }
    return invoke(...call);
  };
  const dialogs = () => ({
    wizard: get('dialog-welcome-wizard').classList.contains('active'),
    agent: get('dialog-initial-agent-setup').classList.contains('active'),
  });
  return { sql, local, folders, dialogs, get };
}

test('desbloquear una base configurada desde otro origen no vuelve a pedir la configuración', async t => {
  const { sql, folders, dialogs, get } = await installation(t);
  sql.exec(`INSERT INTO ajustes(clave, valor) VALUES ('company_config', '{"consultora_nombre":"Consultora anterior"}');
            INSERT INTO agentes(nombre) VALUES ('Comercial original');`);
  sql.exec('PRAGMA query_only = ON');
  await start();
  assert.deepEqual(dialogs(), { wizard: false, agent: false });
  assert.deepEqual(folders, []);
  assert.equal(get('wizard-form').onsubmit, undefined);
  assert.equal(get('toast-container').children.length, 0);
});

test('una base nueva muestra el asistente aunque el navegador recuerde una base anterior', async t => {
  const { local, folders, dialogs } = await installation(t);
  local.set('first_run_completed', 'true');
  await start();
  assert.deepEqual(dialogs(), { wizard: true, agent: false });
  assert.deepEqual(folders, ['preview_backup_directory']);
});

test('un comercial activo basta para no repetir el asistente en una copia antigua', async t => {
  const { sql, dialogs, folders } = await installation(t);
  sql.exec("INSERT INTO agentes(nombre) VALUES ('Comercial anterior')");
  await start();
  assert.deepEqual(dialogs(), { wizard: false, agent: false });
  assert.deepEqual(folders, []);
});

test('finalizar en una base nueva no depende de poder escribir en el almacenamiento web', async t => {
  const { sql, get, dialogs, folders } = await installation(t);
  localStorage.setItem = () => {
    throw new Error('Almacenamiento web lleno');
  };
  await start();
  assert.deepEqual(dialogs(), { wizard: true, agent: false });
  await get('wizard-form').submit();
  assert.deepEqual(dialogs(), { wizard: false, agent: false });
  assert.deepEqual(folders, ['preview_backup_directory', 'setup_backup_directory']);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM agentes').get()?.n, 1);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM ajustes WHERE clave='company_config'").get()?.n, 1);
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast success');
});

test('la configuración anterior de la consultora se reconoce antes de abrir el asistente', async t => {
  const { local, dialogs, sql } = await installation(t);
  local.set('company_config', JSON.stringify({ consultora_nombre: 'Consultora anterior' }));
  await start();
  assert.deepEqual(dialogs(), { wizard: false, agent: true });
  assert.equal(
    sql.prepare("SELECT valor FROM ajustes WHERE clave='company_config'").get()?.valor,
    local.get('company_config'),
  );
});

for (const [source, insert] of [
  ['una consultora guardada', `INSERT INTO ajustes(clave,valor) VALUES ('company_config','{"name":"Anterior"}')`],
  ['un comercial inactivo', "INSERT INTO agentes(nombre,activo) VALUES ('Anterior',0)"],
  ['clientes sin asignar', "INSERT INTO clientes(nombre_empresa,cif) VALUES ('Cliente','CIF-1')"],
]) {
  test(`si ya hay ${source} y falta el comercial activo se pide únicamente el comercial`, async t => {
    const { sql, dialogs, folders } = await installation(t);
    sql.exec(insert);
    await start();
    assert.deepEqual(dialogs(), { wizard: false, agent: true });
    assert.deepEqual(folders, []);
  });
}

test('un fallo de lectura no se interpreta como una base nueva', async t => {
  const { sql, dialogs, folders, get } = await installation(t);
  sql.exec('DROP TABLE ajustes');
  await start();
  assert.deepEqual(dialogs(), { wizard: false, agent: false });
  assert.deepEqual(folders, []);
  assert.equal(get('toast-container').children.at(-1)?.className, 'm3-toast error');
});

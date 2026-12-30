import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { initAgentsView } from '../src/js/views/agents.ts';
import { initClientsView } from '../src/js/views/clients.ts';

function setup(t: Parameters<typeof connectSqlite>[0]) {
  const sql = connectSqlite(t);
  sql.exec(`CREATE TABLE agentes(id INTEGER PRIMARY KEY,nombre TEXT,telefono TEXT,email TEXT,activo INTEGER);
 CREATE TABLE clientes(id INTEGER PRIMARY KEY,nombre_empresa TEXT,cif TEXT,agente_id INTEGER,estado TEXT,creado_en TEXT,cups TEXT,bloqueado_en TEXT,bloqueado_hasta TEXT);
 CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
 CREATE TABLE comparativas(cliente_nombre TEXT,datos_cliente_json TEXT,estado TEXT,fecha TEXT,estado_cambiado_en TEXT, estado_contrato TEXT, estado_cobro TEXT, fecha_cobro TEXT);
 CREATE TABLE renovaciones(cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE,fecha_firma TEXT DEFAULT '',fecha_vencimiento TEXT);
 CREATE TABLE ajustes(clave TEXT PRIMARY KEY,valor TEXT);
 INSERT INTO ajustes VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":30}');
 INSERT INTO agentes VALUES (1,'Principal',NULL,NULL,1);
 INSERT INTO clientes(id,nombre_empresa,cif,agente_id,estado,creado_en,cups) VALUES (1,'Casa','B12345674',1,'inactivo',NULL,'ES0031000000000002AB');`);
  type Item = { innerText?: string };
  type Listener = (e: { preventDefault(): void }) => void;
  const nodes = new Map<string, ReturnType<typeof element>>();
  function element() {
    const events = new Map<string, Listener[]>(),
      classes = new Set<string>();
    return {
      innerText: '',
      value: '',
      dataset: {},
      children: [] as Item[],
      style: {},
      classList: {
        add: (name: string) => classes.add(name),
        remove: (name: string) => classes.delete(name),
        contains: (name: string) => classes.has(name),
      },
      addEventListener(type: string, fn: Listener) {
        events.set(type, [...(events.get(type) ?? []), fn]);
      },
      async fire(type: string) {
        await Promise.all((events.get(type) || []).map(fn => fn({ preventDefault() {} })));
      },
      getAttribute(key: string) {
        return key === 'data-id' ? '1' : null;
      },
      setAttribute() {},
      appendChild(item: Item) {
        this.children.push(item);
      },
      reset() {},
      remove() {},
      querySelector(selector: string): Item {
        return get(selector);
      },
      querySelectorAll(selector: string): Item[] {
        if (selector === '.delete-client-btn') return [get('delete')];
        return selector === '.edit-client-btn' ? [get('edit')] : [];
      },
    };
  }
  function get(id: string) {
    const node = nodes.get(id) ?? element();
    nodes.set(id, node);
    return node;
  }
  mockGlobals(t, {
    document: {
      getElementById: (id: string) => (id === 'dialog-confirm' ? null : get(id)),
      createElement: element,
      querySelector: get,
      querySelectorAll: () => [],
      addEventListener() {},
    },
  });
  return { sql, get };
}

test('dos inicializaciones y dos envíos de agente solo registran una ficha', async t => {
  const { sql, get } = setup(t);
  await initAgentsView();
  await initAgentsView();
  get('dialog-agent-name').value = 'Nueva';
  const save = () => get('dialog-agent-form').fire('submit');
  await Promise.all([save(), save()]);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM agentes WHERE nombre='Nueva'").get()?.n, 1);
});
test('un fallo de lectura de suministros impide editar una ficha incompleta', async t => {
  const { get } = setup(t);
  t.mock.method(console, 'error', () => {});
  await initClientsView();
  await get('edit').fire('click');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get('dialog-client').classList.contains('active'), false);
  assert.match(get('toast-container').children.at(-1)?.innerText || '', /suministro|ficha/i);
});

function deletionView(t: Parameters<typeof setup>[0]) {
  const { sql, get } = setup(t);
  sql.exec(`
    CREATE TABLE puntos_suministro(cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE);
    INSERT INTO puntos_suministro VALUES (1),(1);
    INSERT INTO renovaciones VALUES (1,'','2020-01-01');
    INSERT INTO comparativas (cliente_nombre,datos_cliente_json,estado,fecha) VALUES ('Casa','{"clientId":1}','Rechazada',datetime('now')),
      ('Casa','{"clientId":1}','Pendiente de aceptación',datetime('now')),
      ('Casa','{"clientId":1}',NULL,datetime('now'));
    UPDATE comparativas SET estado_cambiado_en=fecha WHERE estado='Rechazada';
  `);
  const remove = () => get('delete').fire('click');
  const message = () => get('toast-container').children.at(-1)?.innerText ?? '';
  return { sql, remove, message };
}

test('la confirmación del borrado detalla el alcance y permite cancelar antes de volver a intentarlo', async t => {
  const { sql, remove, message } = deletionView(t);
  const prompts: string[] = [];
  mockGlobals(t, { confirm: (text: string) => prompts.push(text) === 2 });
  await initClientsView();
  await remove();
  assert.match(prompts[0], /Casa.*B12345674/s);
  assert.match(
    prompts[0],
    /2 puntos de suministro.*1 contrato vencido.*3 comparativas.*pendientes.*rechazadas.*sin estado/s,
  );
  assert.match(prompts[0], /no se puede deshacer/i);
  assert.match(prompts[0], /conservación.*bloqueo/i);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM comparativas').get()?.n, 3);
  assert.ok(sql.prepare('SELECT id FROM clientes').get());
  await remove();
  assert.match(message(), /eliminado correctamente/);
  assert.equal(sql.prepare('SELECT id FROM clientes').get(), undefined);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM comparativas').get()?.n, 0);
});

test('la vista avisa del cambio durante la confirmación y después explica el contrato protegido sin volver a preguntar', async t => {
  const { sql, remove, message } = deletionView(t);
  let prompts = 0;
  mockGlobals(t, {
    confirm: () => {
      prompts++;
      sql.exec("UPDATE renovaciones SET fecha_vencimiento=date('now','+1 year')");
      return true;
    },
  });
  await initClientsView();
  await remove();
  assert.match(message(), /cambiad/i);
  await remove();
  assert.match(message(), /contrato/i);
  assert.equal(prompts, 1);
  assert.ok(sql.prepare('SELECT id FROM clientes').get());
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM comparativas').get()?.n, 3);
});

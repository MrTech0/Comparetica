import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { initAgentsView } from '../src/js/views/agents.ts';
import { initClientsView } from '../src/js/views/clients.ts';

function setup(t: Parameters<typeof connectSqlite>[0]) {
  const sql = connectSqlite(t);
  sql.exec(`CREATE TABLE agentes(id INTEGER PRIMARY KEY,nombre TEXT,telefono TEXT,email TEXT,activo INTEGER);
 CREATE TABLE clientes(id INTEGER PRIMARY KEY,nombre_empresa TEXT,cif TEXT,agente_id INTEGER,estado TEXT,creado_en TEXT,cups TEXT);
 CREATE TABLE comparativas(cliente_nombre TEXT,datos_cliente_json TEXT,estado TEXT,fecha TEXT);
 CREATE TABLE renovaciones(cliente_id INTEGER,fecha_firma TEXT DEFAULT '',fecha_vencimiento TEXT);
 CREATE TABLE ajustes(clave TEXT PRIMARY KEY,valor TEXT);
 INSERT INTO ajustes VALUES ('client_inactivity_params','{"mesesNuevo":3,"diasVencimiento":30}');
 INSERT INTO agentes VALUES (1,'Principal',NULL,NULL,1);
 INSERT INTO clientes VALUES (1,'Casa','B12345674',1,'inactivo',NULL,'ES0031000000000002AB');`);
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
      getElementById: get,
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

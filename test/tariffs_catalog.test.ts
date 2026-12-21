import { mockGlobals } from '../test-support/environment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { connectSqlite } from '../test-support/sqlite.ts';
import { initTariffsView } from '../src/js/views/tariffs.ts';
import * as db from '../src/js/db.ts';

function catalog(t: Parameters<typeof connectSqlite>[0]) {
  const sql = connectSqlite(t);
  sql.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE comercializadoras(id INTEGER PRIMARY KEY, nombre TEXT UNIQUE, creado_en TEXT);
    CREATE TABLE tarifas_luz(id INTEGER PRIMARY KEY, comercializadora_id INTEGER REFERENCES comercializadoras(id) ON DELETE CASCADE,
      nombre TEXT, tipo_tarifa TEXT, potencia_p1 REAL, potencia_p2 REAL, potencia_p3 REAL, potencia_p4 REAL, potencia_p5 REAL, potencia_p6 REAL,
      energia_p1 REAL, energia_p2 REAL, energia_p3 REAL, energia_p4 REAL, energia_p5 REAL, energia_p6 REAL, excedente REAL,
      comision_tramos_consumo TEXT, comision_tramos_potencia TEXT, notas TEXT, UNIQUE(comercializadora_id, nombre));
    CREATE TABLE tarifas_gas(id INTEGER PRIMARY KEY, comercializadora_id INTEGER REFERENCES comercializadoras(id) ON DELETE CASCADE,
      nombre TEXT, tipo_tarifa TEXT, termino_fijo REAL, termino_variable REAL, comision_tramos_consumo TEXT, notas TEXT,
      UNIQUE(comercializadora_id, nombre));
    INSERT INTO comercializadoras VALUES(1, 'Inicial', NULL), (2, 'Destino', NULL);
  `);
  return sql;
}

async function mount(t: Parameters<typeof connectSqlite>[0]) {
  type Row = { querySelector: (key: string) => { value: string } };
  class Field {
    value = '';
    style = {};
    classList = { add() {}, remove() {} };
    declare submit: (event: { preventDefault(): void }) => Promise<void>;
    addEventListener(type: string, fn: EventListener) {
      Object.assign(this, { [type]: fn });
    }
    querySelector() {
      return null;
    }
    querySelectorAll(): Row[] {
      return [];
    }
    appendChild() {}
  }
  const nodes = new Map<string, Field>();
  const get = (id: string) => {
    const field = nodes.get(id) ?? new Field();
    nodes.set(id, field);
    return field;
  };
  const find = (id: string) => (id.includes('date-range') ? null : get(id));
  mockGlobals(t, { document: { getElementById: find, querySelector: find, createElement: () => ({}) } });
  await initTariffsView();
  const submit = (key: string, fields: Record<string, string | number>) => {
    for (const [name, value] of Object.entries(fields)) get('dialog-' + key + '-' + name).value = String(value);
    return get('dialog-' + key + '-form').submit({ preventDefault() {} });
  };
  return Object.assign(submit, { get });
}

test('el formulario de gas cambia de comercializadora sin perder el identificador ni el precio', async t => {
  catalog(t);
  const submit = await mount(t);
  const values = { com: 1, name: 'Gas', 'tariff-type': 'RL.6', fixed: 12.45, var: 0.0123456789, notes: ' Tarifa gas ' };
  await submit('gas', values);
  const [first] = await db.getTarifasGas(1);
  assert.equal(first.termino_variable, 0.0123456789);
  await submit('gas', { id: first.id, com: 2 });
  const [second] = await db.getTarifasGas(2);
  assert.equal(second?.id, first.id);
  assert.equal(second.comercializadora_nombre, 'Destino');
  assert.equal(second.termino_fijo, 12.45);
  assert.equal(second.tipo_tarifa, 'RL.6');
  assert.equal(second.notas, 'Tarifa gas');
  assert.deepEqual(await db.getTarifasGas(1), []);
});

test('la tarifa de seis periodos conserva los precios anuales y permite reasignar la comercializadora', async t => {
  catalog(t);
  const submit = await mount(t);
  const values: Record<string, string | number> = { com: 1, name: 'Luz', 'tariff-type': '3.0TD', excedente: 0.087 };
  for (let i = 1; i <= 6; i++) {
    values['p' + i + '-pot'] = i / 1000;
    values['p' + i + '-ene'] = i / 100;
  }
  await submit('light', values);
  const [first] = await db.getTarifasLuz(1);
  for (const i of [1, 2, 3, 4, 5, 6] as const) {
    assert.equal(first[`potencia_p${i}`], (i / 1000) * 365);
    assert.equal(first[`energia_p${i}`], i / 100);
  }
  await submit('light', { id: first.id, com: 2 });
  const [second] = await db.getTarifasLuz(2);
  assert.equal(second?.id, first.id);
  assert.equal(second.excedente, 0.087);
  assert.equal(second.potencia_p6, first.potencia_p6);
  await db.deleteComercializadora(2);
  assert.deepEqual(await db.getTarifasLuz(), []);
});

test('un tramo de potencia conserva el límite decimal y la comisión con céntimos', async t => {
  catalog(t);
  const submit = await mount(t);
  const fields: Record<string, string> = { '.tramo-tipo': 'desde', '.tramo-desde': '4.6', '.tramo-comision': '21.55' };
  const row = { querySelector: (key: string) => ({ value: fields[key] }) };
  submit.get('dialog-light-tramos-potencia-container').querySelectorAll = () => [row];
  await submit('light', {
    com: 1,
    name: 'Doméstica',
    'tariff-type': '2.0TD',
    'p1-pot': 0.1,
    'p2-pot': 0.02,
    'p1-ene': 0.14,
    'p2-ene': 0.11,
    'p3-ene': 0.07,
  });
  const [tariff] = await db.getTarifasLuz();
  assert.equal(tariff.potencia_p3, 0);
  assert.ok(tariff.comision_tramos_potencia);
  assert.deepEqual(JSON.parse(tariff.comision_tramos_potencia), [
    { tipo: 'desde', desde: 4.6, unidad: 'kW', comision: 21.55 },
  ]);
  const wrongUnit = '[{"tipo":"desde","desde":4.6,"unidad":"kWh","comision":90}]';
  await assert.rejects(db.updateTarifaLuz(tariff.id, { ...tariff, comision_tramos_potencia: wrongUnit }), /comisión/);
  assert.equal((await db.getTarifasLuz())[0].comision_tramos_potencia, tariff.comision_tramos_potencia);
});

test('una colisión al editar no borra ninguna tarifa ni cambia su proveedor', async t => {
  catalog(t);
  const base = {
    comercializadora_id: 1,
    nombre: 'Estable',
    tipo_tarifa: 'RL.1' as const,
    termino_fijo: 6,
    termino_variable: 0.1,
    comision_tramos_consumo: null,
    notas: null,
  };
  await db.addTarifaGas(base);
  const second = await db.addTarifaGas({ ...base, comercializadora_id: 2 });
  await assert.rejects(db.updateTarifaGas(second.lastInsertId, base), /UNIQUE/);
  assert.equal((await db.getTarifasGas(2))[0].id, second.lastInsertId);
  await db.deleteTarifaGas(second.lastInsertId);
  assert.equal((await db.getTarifasGas()).length, 1);
});

test('SQLite no guarda grupos dañados ni reemplaza la comisión previa al fallar la edición', async t => {
  catalog(t);
  const old = '[{"hasta":1234.5,"comision":21.55,"extra":{"version":1}}]';
  const base = {
    comercializadora_id: 1,
    nombre: 'Gas',
    tipo_tarifa: 'RL.1' as const,
    termino_fijo: 10,
    termino_variable: 0.1,
    comision_tramos_consumo: old,
    notas: null,
  };
  await assert.rejects(db.addTarifaGas({ ...base, comision_tramos_consumo: '[{' }), /comisión/);
  assert.deepEqual(await db.getTarifasGas(), []);
  const { lastInsertId } = await db.addTarifaGas(base);
  const invalid = '[{"hasta":100,"comision":2},{"tipo":"desde","desde":100,"comision":"0x20"}]';
  await assert.rejects(
    db.updateTarifaGas(lastInsertId, { ...base, nombre: 'Cambio', comision_tramos_consumo: invalid }),
    /comisión/,
  );
  const [saved] = await db.getTarifasGas();
  assert.equal(saved.nombre, 'Gas');
  assert.equal(saved.comision_tramos_consumo, old);
});

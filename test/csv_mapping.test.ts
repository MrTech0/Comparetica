import { autoMatchColumns, mapRecords } from '../src/js/csv/mapping.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCsvImporter } from '../src/js/csv_importer.ts';

import { setupCsv } from '../test-support/csv.ts';

test('CSV mapping separates company and agent names, ignores empty headers and prefers exact matches', async t => {
  let csv = '';
  const { get, drop } = setupCsv(t, () => new TextEncoder().encode(csv));
  const cases: { name: string; csv: string; expected: Record<string, string> }[] = [
    {
      name: 'Nombre is only the company name',
      csv: fs.readFileSync(new URL('fixtures/clientes-sin-agente.csv', import.meta.url), 'utf8'),
      expected: { nombre_empresa: '0', cif: '1', representante: '2', email: '3' },
    },
    {
      name: 'Agente is mapped to the agent',
      csv: fs.readFileSync(new URL('fixtures/clientes-con-agente.csv', import.meta.url), 'utf8'),
      expected: { nombre_empresa: '0', cif: '1', agente_nombre: '2', representante: '3', email: '4' },
    },
    {
      name: 'Comercial is mapped to the agent',
      csv: 'Nombre;CIF;Comercial\nEmpresa;B12345674;Ana López',
      expected: { nombre_empresa: '0', cif: '1', agente_nombre: '2' },
    },
    {
      name: 'empty headers do not match any CRM field',
      csv: ';Nombre;CIF\n;Empresa;B12345674',
      expected: { nombre_empresa: '1', cif: '2' },
    },
    {
      name: 'an exact synonym takes precedence over an earlier partial match',
      csv: 'Cliente nombre empresa;Nombre;CIF\nAnterior;Empresa;B12345674',
      expected: { nombre_empresa: '1', cif: '2' },
    },
    {
      name: 'short contract date headers remain recognized',
      csv: 'Nombre;CIF;Firma;Vencimiento\nEmpresa;B12345674;2026-09-01;2027-09-01',
      expected: { nombre_empresa: '0', cif: '1', fecha_firma: '2', fecha_vencimiento: '3' },
    },
  ];

  await initCsvImporter();
  for (const scenario of cases) {
    csv = scenario.csv;
    get('btn-csv-reset').onclick();
    await drop();
    const selects = get('csv-mapping-rows').children.map(row => row.children[1].children[0]);
    for (const select of selects) {
      const selected = select.children.find(option => option.selected)?.value || '-1';
      assert.equal(
        selected,
        scenario.expected[select.dataset.crmColumn] || '-1',
        `${scenario.name}: ${select.dataset.crmColumn}`,
      );
    }
  }
});

test('una renovación con solo vencimiento no recibe como firma el día de la importación', () => {
  const data = {
    headers: ['Nombre', 'CIF', 'CUPS Gas', 'Vencimiento'],
    rows: [['Gas', 'B12345674', 'ES0031000000000002AB', '31/01/2025']],
  };
  const [record] = mapRecords(data, autoMatchColumns(data.headers));
  assert.equal(record.tipo_energia, 'GAS');
  assert.equal(record.fecha_vencimiento, '2025-01-31');
  assert.equal(record.fecha_firma, '');
});
test('un mismo origen no se puede asignar al nombre del cliente y al comercial', () => {
  const data = { headers: ['Nombre', 'CIF'], rows: [['Casa', 'B12345674']] };
  assert.throws(() => mapRecords(data, { ...autoMatchColumns(data.headers), agente_nombre: 0 }), /columna/);
});

test('el CSV conserva el siglo de la firma y avisa si el vencimiento requiere más de cuatro cifras', () => {
  const headers = ['Nombre', 'CIF', 'Firma'];
  const parse = (day: string) => mapRecords({ headers, rows: [['Prueba', 'X', day]] }, autoMatchColumns(headers));
  assert.equal(parse('0099-04-15')[0].fecha_vencimiento, '0100-04-15');
  assert.throws(() => parse('9999-12-31'), /vencimiento.*fuera.*registro 1/i);
  assert.equal(parse('2028-02-29')[0].fecha_vencimiento, '2029-02-28');
});

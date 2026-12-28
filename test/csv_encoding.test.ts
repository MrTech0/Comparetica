import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCsvImporter } from '../src/js/csv_importer.ts';

import { setupCsv } from '../test-support/csv.ts';

test('CSV drop and file selection preserve encoding, multiline records and reject malformed quoting', async t => {
  const utf8 = fs.readFileSync(new URL('fixtures/clientes-utf8.csv', import.meta.url));
  const windows1252 = fs.readFileSync(new URL('fixtures/clientes-windows1252.csv', import.meta.url));
  let droppedBytes = utf8;
  const { get, drop, select } = setupCsv(t, () => droppedBytes);

  const assertPreview = () => {
    const cells = get('csv-preview-tbody').children[0]?.children;
    assert.ok(cells, 'CSV data must reach the preview');
    const headings = get('csv-preview-thead').children[0].children.map(cell => cell.textContent);
    assert.equal(cells[headings.indexOf('Nombre / Empresa')].textContent, 'Consultoría Muñoz');
    assert.equal(cells[headings.indexOf('Representante')].textContent, 'José Núñez');
    assert.ok(get('csv-step-1').classList.contains('hidden'));
  };
  await initCsvImporter();
  await drop();
  assertPreview();
  assert.ok(!get('dialog-csv-encoding').classList.contains('active'), 'UTF-8 must not ask for conversion');

  get('btn-csv-reset').onclick();
  droppedBytes = windows1252;
  await drop();
  assert.ok(get('dialog-csv-encoding').classList.contains('active'), 'Windows-1252 must offer conversion');
  assert.ok(!get('csv-step-1').classList.contains('hidden'), 'preview must wait for confirmation');
  get('btn-csv-encoding-cancel').onclick();
  assert.ok(!get('dialog-csv-encoding').classList.contains('active'));
  assert.ok(!get('csv-step-1').classList.contains('hidden'));

  await drop();
  await get('btn-csv-encoding-convert').onclick();
  assertPreview();

  get('btn-csv-reset').onclick();
  const multiline = fs.readFileSync(new URL('fixtures/clientes-multilinea.csv', import.meta.url));
  const newline = multiline.toString('utf8').includes('\r\n') ? '\r\n' : '\n';
  await select(multiline);
  const headings = get('csv-preview-thead').children[0].children.map(cell => cell.textContent);
  const preview = get('csv-preview-tbody').children;
  assert.equal(preview.length, 2);
  assert.match(get('csv-file-info').textContent, /2 filas encontradas/);
  assert.equal(preview[0].children[headings.indexOf('Nombre / Empresa')].textContent, 'Consultoría "Muñoz"');
  assert.equal(preview[0].children[headings.indexOf('Representante')].textContent, `José${newline}Núñez`);
  assert.equal(preview[1].children[headings.indexOf('Nombre / Empresa')].textContent, 'Luz, Gas y Servicios; S.L.');

  get('btn-csv-reset').onclick();
  await select(windows1252);
  assert.ok(get('dialog-csv-encoding').classList.contains('active'), 'file selection must also offer conversion');
  await get('btn-csv-encoding-convert').onclick();
  assertPreview();

  get('btn-csv-reset').onclick();
  droppedBytes = fs.readFileSync(new URL('fixtures/clientes-comillas-sin-cerrar.csv', import.meta.url));
  await drop();
  assert.ok(!get('csv-step-1').classList.contains('hidden'), 'an invalid CSV must not reach the preview');
  assert.ok(get('csv-step-2').classList.contains('hidden'));
  assert.ok(
    !get('dialog-csv-encoding').classList.contains('active'),
    'invalid quoting must not be treated as an encoding problem',
  );
  assert.match(get('toast-container').children.at(-1)?.innerText || '', /comillas sin cerrar/);

  droppedBytes = Buffer.from('Nombre;CIF\nÁngel;B12345674', 'utf16le');
  await drop();
  assert.ok(get('dialog-csv-encoding-invalid').classList.contains('active'));
  assert.ok(get('csv-step-2').classList.contains('hidden'));
  get('btn-csv-encoding-invalid-close').onclick();

  droppedBytes = utf8;
  await drop();
  assertPreview();
});

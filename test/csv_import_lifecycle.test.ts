import { testCore } from '../test-support/environment.ts';
import { setupCsv, type ImportBatch } from '../test-support/csv.ts';
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { initCsvImporter } from '../src/js/csv_importer.ts';

async function importerFixture(
  t: TestContext,
  importBatch: ImportBatch,
  csv = 'Nombre;CIF\nEmpresa de prueba;B12345674',
) {
  const bytes = new TextEncoder().encode(csv);
  const { get, drop, select } = setupCsv(t, () => bytes, importBatch);
  for (const id of ['csv-step-2', 'csv-step-3', 'csv-progress-container']) get(id).classList.add('hidden');
  get('btn-csv-process-import').innerHTML = '<span>Iniciar Importación Masiva</span>';
  await initCsvImporter();
  return {
    get,
    async load(source: 'selection' | 'drop' = 'selection') {
      if (source === 'drop') await drop();
      else await select(bytes);
      assert.match(get('csv-file-info').textContent, /clientes.csv/);
      assert.equal(get('csv-preview-tbody').children.length, 1);
    },
    process: () => get('btn-csv-process-import').onclick(),
  };
}

function assertReadyForNewFile(get: ReturnType<typeof setupCsv>['get']) {
  assert.equal(get('csv-file-input').value, '');
  assert.equal(get('csv-file-input').files.length, 0);
  assert.equal(get('csv-file-info').textContent, '');
  for (const id of ['csv-mapping-rows', 'csv-preview-thead', 'csv-preview-tbody']) {
    assert.equal(get(id).children.length, 0, `${id} must release the previous file's content`);
  }
  assert.equal(get('csv-step-1').classList.contains('hidden'), false);
  for (const id of ['csv-step-2', 'csv-step-3', 'csv-progress-container']) {
    assert.equal(get(id).classList.contains('hidden'), true, id);
  }
  assert.equal(get('csv-progress-percent').textContent, '0%');
  assert.equal(get('csv-progress-bar').style.width, '0%');
  assert.equal(get('btn-csv-process-import').disabled, false);
  assert.equal(get('btn-csv-process-import').innerHTML, '<span>Iniciar Importación Masiva</span>');
  assert.match(
    get('toast-container').children.at(-1)?.innerText ?? '',
    /Importación completada: 1 creados, 0 actualizados/,
  );
}

for (const source of ['selection', 'drop'] as const) {
  test(`successful CSV import clears the ${source} and allows importing the same file again`, async t => {
    let batches = 0;
    const { get, load, process } = await importerFixture(t, args => {
      assert.equal(get('csv-step-2').classList.contains('hidden'), false, 'keep the file until the backend completes');
      assert.equal(get('btn-csv-process-import').disabled, true);
      assert.equal(args.rows.length, 1);
      assert.equal(args.rows[0].nombre_empresa, 'Empresa de prueba');
      assert.equal(args.rows[0].cif, 'B12345674');
      batches++;
      return [1, 0, 0];
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      await load(source);
      await process();
      assertReadyForNewFile(get);
    }
    assert.equal(batches, 2);
  });
}

test('actualizar duplicados requiere una selección explícita en cada importación', async t => {
  const decisions: boolean[] = [];
  const { get, load, process } = await importerFixture(t, ({ updateExisting }) => {
    decisions.push(updateExisting);
    return [0, 0, 1];
  });
  const update = get('csv-duplicate-update');
  await load();
  await process();
  await load();
  update.checked = true;
  await process();
  await load('drop');
  await process();
  assert.deepEqual(decisions, [false, true, false]);
});

test('failed CSV import keeps the selected file and mappings so it can be retried', async t => {
  t.mock.method(console, 'error', () => {});
  let attempts = 0;
  const { get, load, process } = await importerFixture(t, args => {
    assert.equal(args.updateExisting, true);
    if (++attempts === 1) throw new Error('La base de datos no está disponible');
    return [1, 0, 0];
  });
  await load();
  get('csv-duplicate-update').checked = true;
  const mapping = get('csv-mapping-rows').children[0];
  const preview = get('csv-preview-tbody').children[0];
  await process();
  assert.equal(get('csv-file-input').files.length, 1);
  assert.match(get('csv-file-input').value, /clientes.csv/);
  assert.equal(get('csv-mapping-rows').children[0], mapping);
  assert.equal(get('csv-preview-tbody').children[0], preview);
  assert.equal(get('csv-step-2').classList.contains('hidden'), false);
  assert.equal(get('btn-csv-process-import').disabled, false);
  assert.match(get('toast-container').children.at(-1)?.innerText ?? '', /Error durante la importación/);
  await process();
  assertReadyForNewFile(get);
  assert.equal(attempts, 2);
});

test('un CSV con firma y agente envía una única operación con fechas y documento normalizados', async t => {
  let sent: Parameters<ImportBatch>[0] | undefined;
  const { load, process } = await importerFixture(
    t,
    args => {
      sent = args;
      return [1, 0, 0];
    },
    'Nombre;CIF;Agente;Firma;CUPS\nCasa; b-12345674 ;María;29/02/2028;es0031 000000000002ab',
  );
  await load();
  await process();
  assert.ok(sent);
  assert.deepEqual(sent.rows, [
    {
      nombre_empresa: 'Casa',
      cif: 'B12345674',
      agente_nombre: 'María',
      fecha_firma: '2028-02-29',
      fecha_vencimiento: '2029-02-28',
      cups: 'ES0031000000000002AB',
    },
  ]);
});
test('una fecha inexistente no llega a la base y deja corregir el mapeo', async t => {
  let calls = 0;
  const { get, load, process } = await importerFixture(
    t,
    () => {
      calls++;
      return [1, 0, 0];
    },
    'Nombre;CIF;Firma\nCasa;B12345674;31/02/2027',
  );
  await load();
  await process();
  assert.equal(calls, 0);
  assert.match(get('toast-container').children.at(-1)?.innerText ?? '', /fecha|firma/i);
  assert.equal(get('csv-step-2').classList.contains('hidden'), false);
});
test('durante la importación un segundo clic y el reinicio no descartan la vista previa', async t => {
  let calls = 0;
  const pending = Promise.withResolvers<Awaited<ReturnType<ImportBatch>>>();
  const { get, load, process } = await importerFixture(t, () => {
    calls++;
    return pending.promise;
  });
  await load();
  const first = process();
  const second = process();
  get('btn-csv-reset').onclick();
  const count = get('csv-preview-tbody').children.length;
  pending.resolve([1, 0, 0]);
  await Promise.all([first, second]);
  assert.equal(count, 1);
  assert.equal(calls, 1);
  assertReadyForNewFile(get);
});

test('un resumen incoherente avisa y retira el CSV ya enviado para evitar una segunda escritura', async t => {
  let calls = 0;
  const { get, load, process } = await importerFixture(t, () => {
    calls++;
    return [1, 0, 1];
  });
  await load();
  await process();
  await process();
  assert.equal(calls, 1);
  assert.equal(get('csv-file-input').value, '');
  assert.equal(get('csv-preview-tbody').children.length, 0);
  const toast = get('toast-container').children.at(-1);
  assert.equal(toast?.className, 'm3-toast warning');
  assert.match(toast?.innerText ?? '', /revisa los clientes/i);
});

test('la lectura nativa del CSV no convierte bytes inválidos en un archivo importable', async t => {
  const { get, drop } = setupCsv(t, () => new Uint8Array());
  await initCsvImporter();
  const [first, ...rest] = new TextEncoder().encode('Nombre;CIF\nEmpresa;A');
  let result: unknown;
  t.mock.method(testCore(), 'invoke', async () => result);
  for (const value of [first + 256, first - 256, first + 0.1, String(first), null, NaN, undefined]) {
    result = [value, ...rest];
    await drop();
    assert.equal(get('csv-file-info').textContent, '');
    assert.match(get('toast-container').children.at(-1)?.innerText ?? '', /Error al leer el archivo CSV/);
  }
  result = Uint8Array.from([first, ...rest]);
  await drop();
  assert.equal(get('csv-file-info').textContent, '');
});

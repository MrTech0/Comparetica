import test from 'node:test';
import assert from 'node:assert/strict';
import { setupLogoConverter } from '../test-support/pdf_logo.js';
import { generatePDFReport } from '../src/js/pdf.ts';
import { createReportActions } from '../src/js/views/history/reports.ts';

const record = {
  id: 101,
  cliente_nombre: 'Demo',
  cliente_email: 'demo@example.invalid',
  tipo_energia: 'GAS',
  ahorro_gas_anual: 100,
  datos_cliente_json: JSON.stringify({
    companySnapshot: { config: { consultora_nombre: 'Demo' }, logo: null },
    currentGasCost: 600,
  }),
};
const protectedData = Buffer.from('PDF protegido de prueba').toString('base64');

function history(t, password, fail = false) {
  setupLogoConverter(t, {
    password,
    pngData:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC',
  });
  const calls = [];
  const errors = [];
  const invoke = async (command, args) => {
    calls.push({ command, args });
    if (command === 'encrypt_pdf') {
      if (fail) throw new Error('Error de prueba');
      return protectedData;
    }
  };
  globalThis.window.__TAURI__.core.invoke = invoke;
  const actions = createReportActions(globalThis.window, {
    generatePDFReport,
    invoke,
    showToast: (message, type) => {
      if (type === 'error') errors.push(message);
    },
  });
  return { ...actions, calls, errors };
}

test('descarga y correo reciben exclusivamente el resultado del cifrado nativo', async t => {
  const password = 'Contraseña 2026';
  const f = history(t, password);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(f.errors, []);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['encrypt_pdf', 'save_pdf', 'encrypt_pdf', 'open_email_with_attachment'],
  );
  for (const { args } of [f.calls[0], f.calls[2]]) {
    assert.equal(args.password, password);
    const input = Buffer.from(args.base64Data, 'base64').toString('latin1');
    assert.match(input, /^%PDF-/);
    assert.doesNotMatch(input, /\/Encrypt\b/);
  }
  assert.deepEqual(f.calls[1].args, { filename: 'comparativa_demo.pdf', base64Data: protectedData });
  assert.deepEqual(f.calls[3].args, {
    recipient: record.cliente_email,
    pdfFilename: 'comparativa_demo.pdf',
    pdfBase64: protectedData,
  });
  assert.equal(globalThis.document.querySelector('#pdf-password-input').value, '');
});

test('si falla el cifrado se cancelan la descarga y el borrador', async t => {
  const f = history(t, 'prueba', true);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['encrypt_pdf', 'encrypt_pdf'],
  );
});

test('sin el componente de escritorio no se descarga ni se adjunta una copia en claro', async t => {
  const f = history(t, 'prueba');
  const { window } = globalThis;
  const PDF = window.jspdf.jsPDF;
  const save = t.mock.fn();
  const open = t.mock.method(window, 'open');
  window.jspdf.jsPDF = class {
    constructor(options) {
      const doc = new PDF(options);
      doc.save = save;
      return doc;
    }
  };
  delete window.__TAURI__;
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(f.errors, []);
  assert.equal(save.mock.callCount(), 0);
  assert.equal(open.mock.callCount(), 0);
});

test('cancelar o perder el diálogo de contraseña impide exportar', async t => {
  const f = history(t, null);
  await f.reprint(record, false);
  await f.draft(record);
  globalThis.document.getElementById = () => null;
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(
    f.calls.map(c => c.command),
    [],
  );
});

test('la vista previa no pide contraseña y solo una elección en blanco exporta sin cifrar', async t => {
  const f = history(t, '');
  await f.reprint(record, true);
  assert.equal(globalThis.document.querySelector('#pdf-password-input').value, undefined);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['save_pdf', 'open_email_with_attachment'],
  );
  for (const data of [f.calls[0].args.base64Data, f.calls[1].args.pdfBase64]) {
    const pdf = Buffer.from(data, 'base64').toString('latin1');
    assert.match(pdf, /^%PDF-/);
    assert.doesNotMatch(pdf, /\/Encrypt\b/);
  }
});

import { comparison } from '../test-support/history.ts';
import { invoke } from '../src/js/ipc.ts';
import { testCore } from '../test-support/environment.ts';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupLogoConverter } from '../test-support/pdf_logo.ts';
import { generatePDFReport } from '../src/js/pdf.ts';
import { createReportActions } from '../src/js/views/history/reports.ts';

const record = comparison({
  id: 101,
  cliente_nombre: 'Demo',
  cliente_email: 'demo@example.invalid',
  tipo_energia: 'GAS',
  ahorro_gas_anual: 100,
  datos_cliente_json: JSON.stringify({
    companySnapshot: { config: { consultora_nombre: 'Demo' }, logo: null },
    clientId: 1,
    currentGasCost: 600,
  }),
});
const protectedData = Buffer.from('PDF protegido de prueba').toString('base64');

function history(
  t: Parameters<typeof setupLogoConverter>[0],
  password: string | null,
  fail = false,
  restrictOnEncryption = false,
) {
  const { passwordInput, window: host } = setupLogoConverter(t, {
    password,
    pngData:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC',
  });
  type PdfCommand = 'save_comparison_pdf' | 'encrypt_pdf' | 'open_email_with_attachment';
  const calls: { command: PdfCommand; args: TauriCommands[PdfCommand]['args'] }[] = [];
  const errors: string[] = [];
  let restricted = false;
  testCore().invoke = async (...[command, args]) => {
    assert.ok(
      command === 'save_comparison_pdf' || command === 'encrypt_pdf' || command === 'open_email_with_attachment',
    );
    calls.push({ command, args });
    if (command === 'encrypt_pdf') {
      if (fail) throw new Error('Error de prueba');
      restricted = restrictOnEncryption;
      return protectedData;
    }
    return null;
  };
  const actions = createReportActions(globalThis.window, {
    requireComparisonAccess: async item => {
      if (restricted) throw new Error('Bloqueo');
      return { comparisonId: item.id, clientId: 1 };
    },
    getComparisonRecipient: async item => item.cliente_email,
    generatePDFReport,
    invoke,
    showToast: (message, type) => {
      if (type === 'error') errors.push(message);
    },
  });
  return { ...actions, passwordInput, host, calls, errors };
}

test('el bloqueo durante el cifrado impide guardar el PDF y abrir el correo', async t => {
  const f = history(t, 'clave de prueba', false, true);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['encrypt_pdf'],
  );
});

test('descarga y correo reciben exclusivamente el resultado del cifrado nativo', async t => {
  const password = 'Contraseña 2026';
  const f = history(t, password);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(f.errors, []);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['encrypt_pdf', 'save_comparison_pdf', 'encrypt_pdf', 'open_email_with_attachment'],
  );
  for (const { args } of [f.calls[0], f.calls[2]]) {
    assert.ok('password' in args);
    assert.equal(args.password, password);
    const input = Buffer.from(args.base64Data, 'base64').toString('latin1');
    assert.match(input, /^%PDF-/);
    assert.doesNotMatch(input, /\/Encrypt\b/);
  }
  assert.deepEqual(f.calls[1].args, {
    comparisonId: 101,
    clientId: 1,
    filename: 'comparativa_demo.pdf',
    base64Data: protectedData,
  });
  assert.deepEqual(f.calls[3].args, {
    comparisonId: 101,
    clientId: 1,
    recipient: record.cliente_email,
    pdfFilename: 'comparativa_demo.pdf',
    pdfBase64: protectedData,
  });
  assert.equal(f.passwordInput.value, '');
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
  const window = f.host;
  const PDF = window.jspdf.jsPDF;
  const save = t.mock.fn();
  const open = t.mock.method(window, 'open');
  window.jspdf.jsPDF = new Proxy(PDF, {
    construct(target, args) {
      const doc = Reflect.construct(target, args);
      doc.save = save;
      return doc;
    },
  });
  Reflect.deleteProperty(window, '__TAURI__');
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
  assert.equal(f.passwordInput.value, undefined);
  await f.reprint(record, false);
  await f.draft(record);
  assert.deepEqual(
    f.calls.map(c => c.command),
    ['save_comparison_pdf', 'open_email_with_attachment'],
  );
  assert.ok('base64Data' in f.calls[0].args && 'pdfBase64' in f.calls[1].args);
  for (const data of [f.calls[0].args.base64Data, f.calls[1].args.pdfBase64]) {
    const pdf = Buffer.from(data, 'base64').toString('latin1');
    assert.match(pdf, /^%PDF-/);
    assert.doesNotMatch(pdf, /\/Encrypt\b/);
  }
});

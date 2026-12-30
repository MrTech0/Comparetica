import test from 'node:test';
import assert from 'node:assert/strict';
import { readCommands } from '../scripts/tauri-contract.ts';
import { comparison, HistoryNode, mountHistory } from '../test-support/history.ts';
import type { Comparativa } from '../src/js/comparison_status.ts';
import type { Report } from '../src/js/pdf/model.ts';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import { generatePDFReport } from '../src/js/pdf.ts';
import { setupLogoConverter, reportAccess } from '../test-support/pdf_logo.ts';

const registeredCommands = new Map(readCommands().map(cmd => [cmd.name, cmd]));
const registeredEmail = registeredCommands.get('open_email_with_attachment');
assert.ok(registeredEmail);
const emailArguments = registeredEmail.args.map(arg => arg.key);

test('el borrador antiguo usa el coste actual guardado y resta el ahorro al calcular la propuesta', async () => {
  const f = await mount();
  await f.click();
  const { data } = f.reports[0];
  assert.equal(data.currentCost, 600);
  assert.equal(data.proposedCost, 500);
  assert.equal(data.ahorro, 100);
});

test('dos clics simultáneos solo preparan un borrador y permiten uno nuevo al terminar', async () => {
  const f = await mount();
  await Promise.all([f.click(), f.click()]);
  assert.equal(f.calls.length, 1);
  await f.click();
  assert.equal(f.calls.length, 2);
});

test('un PDF antiguo con totales parciales omite el desglose y los precios desconocidos', async t => {
  const f = await mount({
    recordData: {
      datos_cliente_json: JSON.stringify({
        companySnapshot: { config: { consultora_nombre: 'Asesoría histórica' }, logo: null },
        currentGasCostDetail: { annual: { total: 612 } },
        proposedCostDetail: { annual: { total: 512 } },
        proposedTariffSnapshot: { nombre: 'Gas parcial', termino_fijo: 12 },
      }),
    },
  });
  await f.click();
  setupLogoConverter(t, {
    pngData:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC',
  });
  const result = await generatePDFReport(f.reports[0].data, false, true, reportAccess);
  assert.ok(typeof result === 'string');
  const pdf = Buffer.from(result, 'base64').toString('latin1');
  assert.match(pdf, /612,00/);
  assert.match(pdf, /512,00/);
  assert.match(pdf, /Desglose no disponible/);
  assert.match(pdf, /Precios unitarios no disponibles/);
  assert.doesNotMatch(pdf, /NaN|undefined|Variable:/);
});

test('una comparativa dual conserva la oferta de luz guardada al borrar la tarifa del catálogo', async () => {
  const f = await mount({
    recordData: {
      tipo_energia: 'DUAL',
      tarifa_luz_propuesta_id: null,
      ahorro_luz_anual: 75,
      ahorro_gas_anual: 0,
      datos_cliente_json: JSON.stringify({
        currentLightCost: 720,
        currentGasCost: 0,
        proposedTariffSnapshot: { nombre: 'Seis periodos', tipo_tarifa: '3.0TD', potencia_p1: 31 },
      }),
    },
  });
  await f.preview();
  const { data } = f.reports[0];
  assert.equal(data.energyType, 'LUZ');
  assert.equal(data.proposedCost, 645);
  assert.equal(data.hasTariffPrices, false);
});

const pdfBase64 = Buffer.from('%PDF-1.7\nPDF de prueba').toString('base64');

type EmailArgs = TauriCommands['open_email_with_attachment']['args'];

async function mount({
  email = 'cliente@example.invalid',
  cancel = false,
  failOpening = false,
  companySnapshot,
  recordData,
  nextRecord,
  currentRecipient,
}: {
  email?: string | null;
  cancel?: boolean;
  failOpening?: boolean;
  companySnapshot?: Report['companySnapshot'];
  recordData?: Partial<Comparativa>;
  nextRecord?: Partial<Comparativa>;
  currentRecipient?: () => string | null;
} = {}) {
  const tbody = new HistoryNode();
  const calls: { command: string; args: EmailArgs }[] = [];
  const toasts: { message: string; type?: string }[] = [];
  const reports: { data: Report; preview?: boolean; base64?: boolean }[] = [];
  const record = comparison({
    id: 1,
    cliente_nombre: 'Cliente de prueba',
    cliente_email: email,
    cliente_cups: 'ES003100001AB',
    tipo_energia: 'GAS',
    fecha: '2026-10-02',
    ahorro_luz_anual: 0,
    ahorro_gas_anual: 100,
    comision_total: 10,
    datos_cliente_json: JSON.stringify({ currentGasCost: 600, companySnapshot }),
    ...recordData,
  });
  const services = {
    document: {
      getElementById: () => null,
      createElement: () => new HistoryNode(),
      querySelectorAll: () => [],
      addEventListener() {},
      querySelector: (selector: string) => (selector === '#table-history tbody' ? tbody : null),
    },
    window: { __TAURI__: {}, addEventListener() {} },
    getComparativas: async () => (nextRecord ? [record, comparison({ ...record, id: 2, ...nextRecord })] : [record]),
    getComparisonRecipient: async (item: Comparativa) => (currentRecipient ? currentRecipient() : item.cliente_email),
    generatePDFReport: async (data: Report, preview?: boolean, base64?: boolean) => {
      reports.push({ data, preview, base64 });
      return cancel ? null : pdfBase64;
    },
    showToast: (message: string, type?: string) => toasts.push({ message, type }),
    invoke: async (command: 'open_email_with_attachment', args: EmailArgs) => {
      calls.push({ command, args: structuredClone(args) });
      if (!registeredCommands.has(command)) throw new Error(`Command ${command} not found`);
      for (const name of emailArguments)
        assert.equal(
          typeof Reflect.get(args, name),
          name.endsWith('Id') ? 'number' : 'string',
          `missing native argument: ${name}`,
        );
      if (failOpening) throw new Error('No hay una aplicación asociada para abrir el correo');
      return 'Correo abierto correctamente';
    },
  };
  const view = mountHistory(services.document, services.window, services);
  await view.init();
  assert.equal(tbody.children.length, nextRecord ? 2 : 1);
  return {
    calls,
    reports,
    toasts,
    click: (index = 0) => tbody.children[index].required('.btn-email-history').onclick(),
    preview: () => tbody.children[0].required('.btn-preview-history').onclick(),
    print: () => tbody.children[0].required('.btn-print-history').onclick(),
  };
}

test('un informe con datos dañados no genera adjuntos ni impide preparar el de la siguiente fila', async t => {
  t.mock.method(console, 'error', () => {});
  const f = await mount({
    recordData: {
      datos_cliente_json: JSON.stringify({ currentGasCost: 600, companySnapshot: { logo: { dato: 'PRIVADO' } } }),
    },
    nextRecord: { datos_cliente_json: '{"currentGasCost":420}' },
  });
  await f.preview();
  await f.click();
  assert.equal(f.reports.length, 0);
  assert.equal(f.calls.length, 0);
  assert.equal(f.toasts.at(-1)?.type, 'error');
  assert.doesNotMatch(JSON.stringify(f.toasts), /PRIVADO/);
  await f.click(1);
  assert.equal(f.reports[0]?.data.currentCost, 420);
  assert.equal(f.calls.length, 1);
});

test('el adjunto de una factura antigua conserva los totales sin inventar precios ni desglose', async t => {
  const snapshot = { config: { consultora_nombre: 'Consultora original' }, logo: null };
  const f = await mount({ companySnapshot: snapshot });
  await f.click();
  setupLogoConverter(t, {
    width: 8,
    height: 8,
    pngData:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC',
  });
  const result = await generatePDFReport(f.reports[0].data, false, true, reportAccess);
  assert.ok(typeof result === 'string');
  const pdf = Buffer.from(result, 'base64').toString('latin1');
  assert.match(pdf, /^%PDF/);
  assert.match(pdf, /600,00/);
  assert.match(pdf, /500,00/);
  assert.doesNotMatch(pdf, /700,00|NaN|undefined|Variable:|Hidrocarburos/);
  assert.match(pdf, /no disponible/i);
});

test('una tarifa antigua incompleta conserva el nombre guardado y recupera la comercializadora disponible', async () => {
  const f = await mount({
    recordData: {
      comercializadora_gas_nombre: 'Gas de prueba',
      datos_cliente_json: JSON.stringify({
        currentGasCost: 600,
        proposedTariffSnapshot: { nombre: 'Tarifa anterior' },
      }),
    },
  });
  await f.click();
  const { tariffDetails } = f.reports[0].data;
  assert.equal(tariffDetails.nombre, 'Tarifa anterior');
  assert.equal(tariffDetails.comercializadora_nombre, 'Gas de prueba');
});

test('un borrador de luz usa los datos y precios originales del registro seleccionado', async () => {
  const f = await mount({
    recordData: {
      tipo_energia: 'LUZ',
      ahorro_luz_anual: 70,
      ahorro_gas_anual: 0,
      datos_cliente_json: JSON.stringify({
        lightInput: { dias: 31 },
        currentLightCostDetail: { annual: { total: 950 } },
        proposedCostDetail: { annual: { total: 880 } },
        proposedTariffSnapshot: {
          nombre: 'Fija',
          comercializadora_nombre: 'Luz de prueba',
          tipo_tarifa: '2.0TD',
          potencia_p1: 28,
          potencia_p2: 15,
          energia_p1: 0.13,
          energia_p2: 0.09,
          energia_p3: 0.08,
        },
      }),
    },
  });
  await f.click();
  const { data } = f.reports[0];
  assert.equal(data.energyType, 'LUZ');
  assert.equal(data.currentCost, 950);
  assert.equal(data.proposedCost, 880);
  assert.equal(data.ahorro, 70);
  assert.equal(data.inputDetails?.dias, 31);
  assert.equal(data.tariffDetails.energia_p3, 0.08);
  assert.equal(data.costDetail?.annual?.total, 880);
  assert.equal(data.hasTariffPrices, true);
});

test('all historical PDF actions pass the saved branding including a default logo', async () => {
  const snapshot = { config: { consultora_nombre: 'Consultora original' }, logo: null };
  const f = await mount({ companySnapshot: snapshot });
  f.preview();
  f.print();
  await f.click();
  assert.equal(f.reports.length, 3);
  for (const report of f.reports) {
    assert.ok(report.data.companySnapshot, 'history must pass the saved branding to PDF generation');
    assert.deepEqual(JSON.parse(JSON.stringify(report.data.companySnapshot)), snapshot);
  }
});

test('history email opens the registered native command with the recipient and generated PDF', async () => {
  const f = await mount();
  await f.click();
  assert.deepEqual(f.calls, [
    {
      command: 'open_email_with_attachment',
      args: {
        comparisonId: 1,
        clientId: 1,
        recipient: 'cliente@example.invalid',
        pdfFilename: 'comparativa_cliente_de_prueba.pdf',
        pdfBase64,
      },
    },
  ]);
  assert.equal(f.reports.length, 1);
  assert.equal(f.reports[0].data.clientName, 'Cliente de prueba');
  assert.equal(f.reports[0].data.energyType, 'GAS');
  assert.equal(f.reports[0].preview, false);
  assert.equal(f.reports[0].base64, true);
  assert.equal(f.toasts.at(-1)?.type, 'success');
  assert.match(f.toasts.at(-1)?.message ?? '', /borrador.*PDF adjunto/i);
  assert.doesNotMatch(f.toasts.at(-1)?.message ?? '', /enviado/i);
});

test('cancelling the PDF password prompt does not open a draft or report success', async () => {
  const f = await mount({ cancel: true });
  await f.click();
  assert.equal(f.calls.length, 0);
  assert.equal(
    f.toasts.some(toast => toast.type === 'success'),
    false,
  );
});

test('a client without an email address does not generate a PDF or open a draft', async () => {
  const f = await mount({ email: null });
  await f.click();
  assert.equal(f.reports.length, 0);
  assert.equal(f.calls.length, 0);
  assert.match(f.toasts.at(-1)?.message ?? '', /no tiene un correo/);
});

test('failure to open the mail app displays an error without reporting success', async () => {
  const f = await mount({ failOpening: true });
  await f.click();
  assert.equal(f.calls[0].command, 'open_email_with_attachment');
  assert.equal(f.toasts.at(-1)?.type, 'error');
  assert.match(f.toasts.at(-1)?.message ?? '', /No hay una aplicación asociada/);
  assert.equal(
    f.toasts.some(toast => toast.type === 'success'),
    false,
  );
});

test('si cambia el contacto mientras se prepara el PDF no se abre el borrador con ninguna dirección', async () => {
  for (const email of [null, 'otro@example.invalid']) {
    const f = await mount({ currentRecipient: () => email });
    await f.click();
    assert.equal(f.calls.length, 0);
    assert.equal(f.toasts.at(-1)?.type, 'error');
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { setupLogoConverter } from '../test-support/pdf_logo.js';
import { generatePDFReport, generateLopdCertificatePdf } from '../src/js/pdf.ts';
import { jsPDF } from 'jspdf';

// Real 8x8 RGBA PNG with a translucent red pixel; only canvas encoding is doubled.
const translucentLogo =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC';

test('el encabezado del informe respeta las columnas y los márgenes con nombres largos', async t => {
  const blocks = [];
  class MeasurePdf {
    constructor(options) {
      const doc = new jsPDF(options);
      const text = doc.text.bind(doc);
      doc.text = (value, x, y, options) => {
        const lines = Array.isArray(value) ? value : [value];
        if (y < 65) {
          const width = Math.max(...lines.map(line => doc.getTextWidth(line)));
          const left = options?.align === 'right' ? x - width : x;
          blocks.push({ content: lines.join(' '), left, right: left + width, lines: lines.length });
        }
        return text(value, x, y, options);
      };
      return doc;
    }
  }
  setupLogoConverter(t, { PDF: MeasurePdf });
  const company = 'Consultoría de Eficiencia Energética y Servicios del Mediterráneo';
  const client = 'Cooperativa de Productores y Distribuidores de la Región Central';
  const name = 'Plan de ahorro para pequeñas y medianas empresas';
  await generatePDFReport(
    {
      companySnapshot: { config: { consultora_nombre: company }, logo: translucentLogo },
      energyType: 'GAS',
      clientName: client,
      currentCost: 612,
      proposedCost: 512,
      ahorro: 100,
      tariffDetails: { nombre: name, comercializadora_nombre: 'Comercializadora del Norte' },
    },
    false,
    true,
  );
  const find = s => blocks.find(b => b.content.includes(s));
  assert.ok(find(company).right < find('Fecha:').left);
  assert.ok(find(client).right < find(name).left);
  assert.ok(blocks.every(b => b.right <= 195.01 && b.lines <= 2));
});

for (const mode of ['preview', 'download', 'email']) {
  for (const logo of [translucentLogo, null]) {
    test(`${mode} PDF keeps the captured ${logo ? 'custom' : 'default'} logo and company after settings change`, async t => {
      const images = [];
      let output;
      let settingsReads = 0;
      class ReportPdf {
        constructor(options) {
          const doc = new jsPDF(options);
          const addImage = doc.addImage;
          doc.addImage = function (image, ...args) {
            images.push(image);
            return addImage.call(this, image, ...args);
          };
          const originalOutput = doc.output;
          doc.output = function (...args) {
            output = originalOutput.call(this);
            return originalOutput.apply(this, args);
          };
          return doc;
        }
      }
      const { canvases } = setupLogoConverter(t, {
        PDF: ReportPdf,
        width: 8,
        height: 8,
        pngData: translucentLogo,
        config: { consultora_nombre: 'Consultora modificada' },
        logo: logo ? null : translucentLogo,
        onRead: () => settingsReads++,
      });
      await generatePDFReport(
        {
          companySnapshot: {
            config: { consultora_nombre: 'Consultora original', consultora_email: 'original@example.invalid' },
            logo,
          },
          energyType: 'GAS',
          clientName: 'Cliente de prueba',
          currentCost: 600,
          proposedCost: 500,
          ahorro: 100,
          tariffDetails: {
            comercializadora_nombre: 'Demo',
            nombre: 'Tarifa Demo',
            termino_fijo: 10,
            termino_variable: 0.05,
          },
          inputDetails: { dias: 30 },
          costDetail: { annual: { fijo: 100, variable: 300, hidrocarburos: 10, alquiler: 5, impuestos: 85 } },
        },
        mode === 'preview',
        mode === 'email',
      );
      assert.equal(settingsReads, 0, 'historical reports must not consult mutable branding settings');
      assert.equal(canvases.length, logo ? 0 : 1, 'a captured null logo means the default bulb');
      assert.equal(images.length, 1);
      if (logo) assert.equal(images[0], translucentLogo);
      assert.match(output, /Consultora original/);
      assert.match(output, /original@example\.invalid/);
      assert.doesNotMatch(output, /Consultora modificada/);
    });
  }
}

test('stored optimized PNG is passed directly to the PDF without a canvas conversion', async t => {
  const { convert, canvases } = setupLogoConverter(t);
  assert.equal(await convert(translucentLogo), translucentLogo);
  assert.equal(await convert(translucentLogo), translucentLogo);
  assert.equal(canvases.length, 0, 'PDF generation must not rasterize an optimized attachment again');
});

for (const kind of ['report', 'certificate']) {
  for (const corrupted of [false, true]) {
    test(`${kind} embeds ${corrupted ? 'the default bulb for a corrupted stored PNG' : 'the optimized logo'} with lossless compression`, async t => {
      t.mock.method(console, 'error', () => {});
      t.mock.method(console, 'warn', () => {});

      let savedBase64;
      const { canvases } = setupLogoConverter(t, {
        width: 8,
        height: 8,
        pngData: translucentLogo,
        config: { consultora_nombre: 'Consultora de prueba', consultora_email: 'prueba@example.invalid' },
        logo: corrupted
          ? 'data:image/png;base64,' +
            Buffer.from(translucentLogo.split(',')[1], 'base64').subarray(0, 33).toString('base64')
          : translucentLogo,
        onSave: args => {
          savedBase64 = args.base64Data;
        },
      });
      if (kind === 'report') {
        savedBase64 = await generatePDFReport(
          {
            energyType: 'GAS',
            clientName: 'Cliente de prueba',
            currentCost: 600,
            proposedCost: 500,
            ahorro: 100,
            tariffDetails: {
              comercializadora_nombre: 'Demo',
              nombre: 'Tarifa Demo',
              termino_fijo: 10,
              termino_variable: 0.05,
            },
            inputDetails: { dias: 30 },
            costDetail: { annual: { fijo: 100, variable: 300, hidrocarburos: 10, alquiler: 5, impuestos: 85 } },
          },
          false,
          true,
        );
      } else {
        await generateLopdCertificatePdf({ nombre_empresa: 'Cliente de prueba', cif: 'B12345674' });
      }
      const pdf = Buffer.from(savedBase64, 'base64').toString('latin1');
      if (kind === 'certificate') {
        assert.ok(pdf.includes('Consultora de prueba'), 'El certificado usa la consultora de Ajustes');
        assert.ok(pdf.includes('prueba@example.invalid'), 'El certificado muestra su correo');
      }
      const imageHeaders = pdf.match(/<<\n\/Type \/XObject\n\/Subtype \/Image[\s\S]*?>>\nstream/g) ?? [];
      assert.equal(imageHeaders.length, 2, 'the PDF must contain the logo color and transparency streams');
      assert.ok(
        imageHeaders.every(header => header.includes('/Filter /FlateDecode')),
        'logo color and transparency streams must be compressed in the PDF',
      );
      assert.equal(canvases.length, corrupted ? 1 : 0, 'only the fallback should create a canvas');
    });
  }
}

for (const [name, width, height, expectedWidth, expectedHeight] of [
  ['large square logo', 3840, 3840, 512, 512],
  ['wide logo', 2000, 1000, 512, 256],
  ['tall logo', 1000, 2000, 256, 512],
  ['small logo without enlarging it', 120, 60, 120, 60],
  ['very narrow logo without a zero width', 1, 4096, 1, 512],
]) {
  test(`PDF rasterizes a ${name} at bounded dimensions`, async t => {
    const { convert, canvases } = setupLogoConverter(t, { width, height });
    await convert('data:image/webp;base64,fixture');
    assert.equal(canvases.length, 1);
    const canvas = canvases[0];
    assert.equal(canvas.width, expectedWidth);
    assert.equal(canvas.height, expectedHeight);
    assert.equal(canvas.draws.length, 1);
    assert.equal(canvas.draws[0].image.source, 'data:image/webp;base64,fixture');
    assert.deepEqual(Array.from(canvas.draws[0].coordinates), [0, 0, expectedWidth, expectedHeight]);
  });
}

test('PDF still draws the default bulb when no custom logo is stored', async t => {
  const { convert, canvases } = setupLogoConverter(t);
  const result = await convert(null);
  assert.match(result, /^data:image\/png;/);
  assert.equal(canvases[0].width, 128);
  assert.equal(canvases[0].height, 128);
});

test('an unreadable logo still falls back to the default bulb', async t => {
  const { convert, canvases } = setupLogoConverter(t, { broken: true });
  const result = await convert('data:image/webp;base64,broken');
  assert.match(result, /^data:image\/png;/);
  assert.equal(canvases[0].width, 128);
  assert.equal(canvases[0].height, 128);
});

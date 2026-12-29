import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { build, createLogger, createServer, resolveConfig } from 'vite';
import { html as sourcePage } from '../test-support/page.ts';
import { mockGlobals } from '../test-support/environment.ts';

const read = (file: string) => readFileSync(file, 'utf8');
const { build: tauri } = JSON.parse(read('src-tauri/tauri.conf.json'));
const { scripts } = JSON.parse(read('package.json'));

function checkPage(page: string) {
  const ids = (text: string) => Array.from(text.matchAll(/\sid="([^"]+)"/g), match => match[1]);
  assert.doesNotMatch(page, /<!--\s*include\b/);
  assert.deepEqual(ids(page), ids(sourcePage));
}

test('el servidor de desarrollo entrega la página completa en el mismo orden', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => server.close());
  checkPage(await server.transformIndexHtml('/', read('src/index.html')));
});

test('Tauri espera al servidor local de Vite en un puerto fijo', async () => {
  assert.equal(tauri.beforeDevCommand, 'pnpm dev');
  assert.equal(scripts.dev, 'vite');
  const { server } = await resolveConfig({}, 'serve');
  assert.equal(server.host, '127.0.0.1');
  assert.equal(server.strictPort, true);
  assert.equal(tauri.devUrl, `http://${server.host}:${server.port}`);
});

test('el servidor de desarrollo no consulta el canal de actualizaciones del MSI', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => server.close());
  const updates = await server.ssrLoadModule('/js/views/updates.ts');
  let checks = 0;
  const auto = { checked: true, disabled: false, addEventListener() {} };
  const check = { disabled: false, addEventListener() {} };
  mockGlobals(t, {
    window: {
      __TAURI__: {
        updater: {
          check: async () => {
            checks++;
            return null;
          },
        },
      },
    },
    localStorage: { getItem: () => null },
    document: {
      getElementById(id: string) {
        if (id === 'settings-auto-update-checkbox') return auto;
        if (id === 'settings-check-update-btn') return check;
        return null;
      },
    },
  });
  await updates.initStartupUpdateCheck();
  updates.setupUpdates();
  assert.equal(checks, 0);
  assert.equal(auto.checked, false);
  assert.ok(auto.disabled && check.disabled);
});

test('la compilación previa de Tauri solo invoca Vite y entrega los archivos a frontendDist', async () => {
  assert.equal(tauri.beforeBuildCommand, 'pnpm build:frontend');
  assert.equal(scripts['build:frontend'], 'vite build');
  assert.equal(scripts.build, 'node scripts/build.ts');
  const config = await resolveConfig({}, 'build');
  assert.equal(resolve(config.root, config.build.outDir), resolve('src-tauri', tauri.frontendDist));
  assert.equal(resolve('src-tauri', tauri.frontendDist), resolve('dist'));
});

test('el empaquetado local mueve el MSI y su firma sin tocar archivos ajenos ni ejecutar Tauri al importar', async t => {
  const { collectInstallers } = await import('../scripts/build.ts');
  const root = mkdtempSync(join(tmpdir(), 'comparetica-local-build-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bundle = join(root, 'msi');
  const downloads = join(root, 'Downloads');
  mkdirSync(bundle);
  mkdirSync(downloads);
  for (const suffix of ['.msi', '.msi.sig', '.txt']) {
    writeFileSync(join(bundle, 'Demo_en-US' + suffix), 'ficticio' + suffix);
  }
  collectInstallers(bundle, downloads);
  for (const suffix of ['.msi', '.msi.sig']) {
    assert.equal(read(join(bundle, 'Demo' + suffix)), 'ficticio' + suffix);
    assert.equal(read(join(downloads, 'Demo' + suffix)), 'ficticio' + suffix);
  }
  assert.deepEqual(readdirSync(bundle).sort(), ['Demo.msi', 'Demo.msi.sig', 'Demo_en-US.txt']);
  assert.deepEqual(readdirSync(downloads).sort(), ['Demo.msi', 'Demo.msi.sig']);
});

test('Vite empaqueta los recursos necesarios para trabajar sin conexión', async t => {
  const outDir = mkdtempSync(join(tmpdir(), 'comparetica-frontend-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const logger = createLogger('warn');
  await build({ customLogger: logger, build: { outDir } });
  assert.equal(logger.hasWarned, false, 'La compilación del frontend emitió advertencias');
  const html = read(join(outDir, 'index.html'));
  checkPage(html);

  function readAsset(src: string) {
    assert.doesNotMatch(src, /^(?:[a-z]+:|\/\/)/i, `El recurso debe estar disponible sin red: ${src}`);
    const url = new URL(src, 'http://tauri.localhost/');
    const bytes = readFileSync(join(outDir, url.pathname));
    assert.ok(bytes.length > 0, `Recurso vacío: ${src}`);
    return bytes;
  }

  await t.test('los scripts y la biblioteca de PDF se cargan desde el paquete', () => {
    const scripts = [...html.matchAll(/<script\b[^>]*\ssrc=["']([^"']+)["']/gi)].map(match => match[1]);
    assert.ok(scripts.length >= 2);
    assert.doesNotMatch(html, /\bjs\/app\.js\b|\/@vite\/client/);
    const files = new Map(scripts.map(src => [src, readAsset(src)]));
    const pdf = scripts.find(src => src.endsWith('/jspdf.umd.min.js'));
    assert.ok(pdf);
    assert.ok(files.get(pdf)?.equals(readFileSync('src/assets/lib/jspdf.umd.min.js')));
  });

  await t.test('se incluyen los estilos del tema y de los diálogos', () => {
    const links = html.matchAll(/<link\b(?=[^>]*\srel=["']stylesheet["'])[^>]*\shref=["']([^"']+)["']/gi);
    const css = Array.from(links, ([, href]) => readAsset(href).toString('utf8')).join('\n');
    assert.doesNotMatch(css, /@import\s+(?:url\()?["']?\.{1,2}\//, 'Quedan importaciones CSS locales');
    assert.match(css, /--color-primary\s*:/, 'Faltan los colores del tema');
    assert.match(css, /\.m3-dialog-overlay\b/, 'Faltan los estilos de los diálogos');
  });

  await t.test('los logotipos del acceso y del menú están disponibles sin red', async () => {
    // El SVG incrustado por Vite puede contener comillas simples dentro de src.
    const logos = (html.match(/<img\b[^>]*>/gi) ?? []).filter(tag => /\salt=["'][^"']*logo/i.test(tag));
    assert.ok(logos.length >= 2, 'Falta el logotipo del acceso o del menú');
    for (const tag of logos) {
      const src = tag.match(/\ssrc=(["'])(.*?)\1/i)?.[2];
      assert.ok(src, 'El logotipo necesita una ruta o una imagen incrustada');
      const svg = src.startsWith('data:image/svg+xml')
        ? await (await fetch(src)).text()
        : readAsset(src).toString('utf8');
      assert.match(svg, /<svg\b/i);
    }
  });
});

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { build, createLogger, resolveConfig } from 'vite';

const read = file => readFileSync(file, 'utf8');
const { build: tauri } = JSON.parse(read('src-tauri/tauri.conf.json'));
const { scripts } = JSON.parse(read('package.json'));

test('Tauri espera al servidor local de Vite en un puerto fijo', async () => {
  assert.equal(tauri.beforeDevCommand, 'pnpm dev');
  assert.equal(scripts.dev, 'vite');
  const { server } = await resolveConfig({}, 'serve');
  assert.equal(server.host, '127.0.0.1');
  assert.equal(server.strictPort, true);
  assert.equal(tauri.devUrl, `http://${server.host}:${server.port}`);
});

test('la compilación previa de Tauri solo invoca Vite y entrega los archivos a frontendDist', async () => {
  assert.equal(tauri.beforeBuildCommand, 'pnpm build:frontend');
  assert.equal(scripts['build:frontend'], 'vite build');
  assert.equal(scripts.build, 'node scripts/build.js');
  const config = await resolveConfig({}, 'build');
  assert.equal(resolve(config.root, config.build.outDir), resolve('src-tauri', tauri.frontendDist));
  assert.equal(resolve('src-tauri', tauri.frontendDist), resolve('dist'));
});

test('Vite empaqueta la entrada y conserva la biblioteca local de PDF', async t => {
  const outDir = mkdtempSync(join(tmpdir(), 'comparetica-frontend-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const logger = createLogger('warn');
  await build({ customLogger: logger, build: { outDir } });
  assert.equal(logger.hasWarned, false, 'La compilación del frontend emitió advertencias');
  const html = read(join(outDir, 'index.html'));
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
  assert.ok(scripts.length >= 2);
  assert.doesNotMatch(html, /\bjs\/app\.js\b|\/@vite\/client/);
  for (const src of scripts) {
    assert.doesNotMatch(src, /^(?:[a-z]+:|\/\/)/i);
    assert.ok(readFileSync(join(outDir, src)).length > 0);
  }
  const pdf = scripts.find(src => src.endsWith('/jspdf.umd.min.js'));
  assert.ok(pdf);
  assert.ok(readFileSync(join(outDir, pdf)).equals(readFileSync('src/assets/lib/jspdf.umd.min.js')));
});

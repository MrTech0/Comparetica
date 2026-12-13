import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { format } from 'oxfmt';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const html = read('src/index.html');

test('la página principal se analiza sin errores de sintaxis HTML', async () => {
  const { errors } = await format('src/index.html', html, { embeddedLanguageFormatting: 'off' });
  assert.deepEqual(errors, []);
});

test('la hoja de estilos principal se analiza sin errores de sintaxis CSS', async () => {
  const file = 'src/styles/main.css';
  const { errors } = await format(file, read(file));
  assert.deepEqual(errors, []);
});

test('el PDF sin conexión se genera con la misma biblioteca que se prueba en Node', () => {
  const dist = dirname(createRequire(import.meta.url).resolve('jspdf'));
  const bundle = 'jspdf.umd.min.js';
  assert.ok(html.includes('src="assets/lib/' + bundle + '"'));
  assert.ok(
    read('src/assets/lib/' + bundle) === read(join(dist, bundle)),
    'Actualiza src/assets/lib/jspdf.umd.min.js con la copia de node_modules/jspdf/dist',
  );
});

test('las versiones de la aplicación coinciden en los tres manifiestos', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version, version);
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)[1], version);
});

test('los comandos invocados desde las vistas están registrados en Tauri', () => {
  const registered = read('src-tauri/src/lib.rs')
    .match(/generate_handler!\[([\s\S]*?)\]/)[1]
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);
  const invoked = new Set();
  for (const file of readdirSync('src/js', { recursive: true })) {
    if (!file.endsWith('.js')) continue;
    for (const [, name] of read(join('src/js', file)).matchAll(/\binvoke\(['"]([a-z_]+)['"]/g)) {
      invoked.add(name);
    }
  }
  assert.deepEqual(invoked, new Set(registered));
});

test('el comparador permite relanzar el cálculo y no necesita scripts en línea', () => {
  assert.match(html, /<button\b(?=[^>]*\btype="submit")(?=[^>]*\bid="calc-submit-btn")/);
  assert.doesNotMatch(html, /\son\w+\s*=/i);
  const { csp } = JSON.parse(read('src-tauri/tauri.conf.json')).app.security;
  assert.match(csp, /script-src 'self';/);
});

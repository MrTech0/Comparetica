import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';
import test from 'node:test';
import { assemblePage } from '../scripts/html.ts';
import { html } from '../test-support/page.ts';

const read = (file: string) => readFileSync(file, 'utf8');
const files = (pattern: string) =>
  globSync(pattern)
    .map(file => file.split(sep).join('/'))
    .sort();

test('la página incluye todos los fragmentos una sola vez, también en vistas con paneles', () => {
  const included: string[] = [];
  const page = assemblePage(read('src/index.html'), name => {
    included.push('src/html/' + name);
    return read('src/html/' + name);
  });
  assert.equal(page, html);
  assert.doesNotMatch(html, /<!--\s*include\b/);
  assert.ok(included.includes('src/html/views/home.html'));
  assert.ok(included.includes('src/html/views/settings/security.html'));
  assert.deepEqual(included.sort(), files('src/html/**/*.html'));
});

test('la composición conserva el orden, la sangría y el texto literal con ambos saltos de línea', () => {
  const parts: Record<string, string> = {
    'menu.html': '<nav>\r\n  <!-- include item.html -->\r\n</nav>\r\n',
    'item.html': '<a>$&</a>\n',
  };
  const page = assemblePage('  <!-- include menu.html -->\r\n<main></main>', name => parts[name]);
  assert.equal(page, '  <nav>\n    <a>$&</a>\n  </nav>\n<main></main>');
});

test('fallan las inclusiones no válidas, ausentes, repetidas o circulares', () => {
  for (const name of ['../otro.html', '/absoluto.html', 'archivo.js', 'carpeta\\otro.html', '']) {
    assert.throws(() => assemblePage('<!-- include ' + name + ' -->', () => 'no leer'), /inválid/);
  }
  assert.throws(() => assemblePage('<!-- include inexistente.html -->'), /inexistente\.html/);
  const marker = '<!-- include menu.html -->';
  assert.throws(() => assemblePage(marker + '\n' + marker, () => '<nav></nav>'), /repetid/);
  assert.throws(() => assemblePage(marker, () => marker), /repetid/);
});

test('las vistas y diálogos comparten identificadores únicos y referencias de etiquetas y accesibilidad válidas', () => {
  const ids = new Set<string>();
  for (const [, id] of html.matchAll(/\sid=["']([^"']+)["']/g)) {
    assert.ok(!ids.has(id), 'Identificador duplicado ' + id);
    ids.add(id);
  }
  assert.ok(ids.has('app-container') && ids.has('auth-overlay'));
  for (const [, names] of html.matchAll(/\s(?:for|aria-controls|aria-labelledby|aria-describedby)=["']([^"']+)["']/g)) {
    for (const name of names.split(/\s+/)) assert.ok(ids.has(name), 'Falta el destino ' + name);
  }
});

test('la casilla de duplicados del CSV tiene un indicador pulsable y empieza desmarcada', () => {
  const label = html.match(/<label\b[^>]*\bfor="csv-duplicate-update"[^>]*>([\s\S]*?)<\/label>/)?.[1];
  assert.ok(label, 'Falta la etiqueta de la regla de duplicados');
  const input = label.match(/<input\b[^>]*\bid="csv-duplicate-update"[^>]*>/)?.[0];
  assert.ok(input, 'La etiqueta debe incluir la casilla y el indicador que la activa');
  assert.match(input, /\btype="checkbox"/);
  assert.doesNotMatch(input, /\s(?:checked|disabled|hidden)\b/);
  // El componente muestra el estado del input en su hermano inmediato.
  assert.match(label.slice(label.indexOf(input) + input.length), /^\s*<span\b[^>]*\bclass="m3-checkbox-control"/);
});

test('los diálogos cerrados no reciben el foco y los dos diálogos compartidos se abren como modales nativos', () => {
  const css = read('src/styles/components/dialogs.css');
  assert.match(css, /\.m3-dialog-overlay\s*\{[^}]*visibility:\s*hidden\b/);
  assert.match(css, /\.m3-dialog-overlay\.active\s*\{[^}]*visibility:\s*visible\b/);
  for (const id of ['dialog-confirm', 'dialog-backup-password']) {
    const tag = html.match(new RegExp('<dialog\\b[^>]*\\bid="' + id + '"[^>]*>'))?.[0];
    assert.ok(tag, 'Se necesita un diálogo nativo para ' + id);
    assert.doesNotMatch(tag, /\sopen(?:\s|=|>)/);
    assert.ok(tag.includes('aria-labelledby="' + id + '-title"'));
    assert.ok(tag.includes('aria-describedby="' + id + '-message"'));
  }
});

test('las hojas de entrada enlazan todos los estilos locales una sola vez', () => {
  const entries = Array.from(
    html.matchAll(/<link rel="stylesheet" href="(styles\/[^"]+)"/g),
    match => 'src/' + match[1],
  );
  assert.deepEqual(entries, ['src/styles/main.css', 'src/styles/components.css']);
  const linked = entries.flatMap(file =>
    Array.from(read(file).matchAll(/@import ['"]\.\/([^'"]+)['"];/g), match => 'src/styles/' + match[1]),
  );
  assert.ok(linked.includes('src/styles/components/dialogs.css'));
  assert.deepEqual([...entries, ...linked].sort(), files('src/styles/**/*.css'));
});

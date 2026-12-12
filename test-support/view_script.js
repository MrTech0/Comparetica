import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { parse } from 'acorn';

export function loadViewScript(filename) {
  const url = new URL('../src/js/views/' + filename, import.meta.url);
  return compileViewScript(readFileSync(url, 'utf8'), filename);
}

// Cada contexto de prueba aporta las dependencias de la vista como variables globales.
export function compileViewScript(source, filename) {
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module', sourceFile: filename });
  const parts = [];
  let cursor = 0;

  for (const node of body) {
    if (node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration') continue;

    // Conservar la declaración exportada y las posiciones originales de los errores.
    const end = node.declaration?.start ?? node.end;
    parts.push(source.slice(cursor, node.start), source.slice(node.start, end).replace(/./g, ' '));
    cursor = end;
  }

  parts.push(source.slice(cursor));
  return new Script(parts.join(''), { filename });
}

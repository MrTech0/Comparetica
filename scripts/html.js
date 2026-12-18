import { readFileSync } from 'node:fs';

const readPart = name => readFileSync(new URL('../src/html/' + name, import.meta.url), 'utf8');

// Los fragmentos son estáticos y comparten identificadores en un único documento.
export function assemblePage(source, read = readPart) {
  const included = new Set();

  function expand(text) {
    return text.replaceAll('\r\n', '\n').replace(/^([ \t]*)<!--\s*include\b(.*)$/gm, (_, indent, directive) => {
      const match = directive.match(/^\s+([a-z0-9-]+(?:\/[a-z0-9-]+)*\.html)\s+-->\s*$/);
      if (!match) throw new Error('Inclusión HTML inválida ' + directive);
      const name = match[1];
      if (included.has(name)) throw new Error('Fragmento HTML repetido o circular ' + name);
      included.add(name);
      const content = expand(read(name).replace(/\r?\n$/, ''));
      return content.replace(/^(?=.)/gm, indent);
    });
  }

  return expand(source);
}

import { readFileSync } from 'node:fs';

const readPart = (name: string) => readFileSync(new URL('../src/html/' + name, import.meta.url), 'utf8');

// Los fragmentos son estáticos y comparten identificadores en un único documento.
export function assemblePage(source: string, read = readPart) {
  const included = new Set<string>();

  function expand(text: string): string {
    return text
      .replaceAll('\r\n', '\n')
      .replace(/^([ \t]*)<!--\s*include\b(.*)$/gm, (_, indent: string, directive: string) => {
        const match = directive.match(/^\s+([a-z0-9-]+(?:\/[a-z0-9-]+)*\.html)\s+-->\s*$/);
        const name = match?.[1];
        if (!name) throw new Error('Inclusión HTML inválida ' + directive);
        if (included.has(name)) throw new Error('Fragmento HTML repetido o circular ' + name);
        included.add(name);
        const content = expand(read(name).replace(/\r?\n$/, ''));
        return content.replace(/^(?=.)/gm, indent);
      });
  }

  return expand(source);
}

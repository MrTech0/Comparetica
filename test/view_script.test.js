import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from 'node:vm';
import { compileViewScript } from '../test-support/view_script.js';

test('la vista usa las dependencias del contexto con importaciones multilínea y saltos de Windows', () => {
  const source = [
    'import {',
    '  cliente,',
    '  suministro,',
    '} from "./datos.js";',
    'export function resumen() { return cliente + " - " + suministro; }',
  ].join('\r\n');
  const browser = createContext({ cliente: 'Ana', suministro: 'Gas' });
  compileViewScript(source, 'resumen.js').runInContext(browser);

  assert.equal(browser.resumen(), 'Ana - Gas');
});

test('la vista conserva el texto de las plantillas que parece código de un módulo', () => {
  const source = `export function ejemplo() {
    return \`<pre>
import { tarifa } from "./datos.js";
export const precio = tarifa;
</pre>\`;
  }`;
  const browser = createContext();
  compileViewScript(source, 'ejemplo.js').runInContext(browser);

  assert.equal(browser.ejemplo(), '<pre>\nimport { tarifa } from "./datos.js";\nexport const precio = tarifa;\n</pre>');
});

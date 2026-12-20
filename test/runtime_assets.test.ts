import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import { globSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseSync, Visitor, type ESTree } from 'vite';
import { readCommands, renderContract } from '../scripts/tauri-contract.ts';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { format } from 'oxfmt';

const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

test('todo el código del frontend se comprueba con TypeScript estricto', () => {
  const { compilerOptions, include } = JSON.parse(read('tsconfig.json'));
  assert.equal(compilerOptions.strict, true);
  assert.ok(!compilerOptions.allowJs);
  assert.ok(!compilerOptions.noCheck);
  assert.ok(include.includes('src/js/**/*.ts'));
  assert.ok(include.includes('test-support/types/**/*.ts'));
  const scripts = globSync('src/js/**/*.{js,mjs,cjs,jsx,tsx,mts,cts}');
  assert.deepEqual(scripts, []);
  for (const file of globSync('src/js/**/*.ts')) {
    assert.doesNotMatch(read(file), /@ts-(?:ignore|nocheck|expect-error)\b/, file);
  }
});

type CompilerConfig = { files: string[]; compilerOptions: Record<string, unknown> };
const configs = new Map<string, CompilerConfig>();
function compilerConfig(project: string): CompilerConfig {
  const cached = configs.get(project);
  if (cached) return cached;
  const manifest = createRequire(import.meta.url).resolve('typescript/package.json');
  const { bin, version } = JSON.parse(read(manifest));
  assert.equal(version, JSON.parse(read('package.json')).devDependencies.typescript);
  const tsc = join(dirname(manifest), bin.tsc);
  const result = JSON.parse(
    execFileSync(process.execPath, [tsc, '--project', project, '--showConfig'], { encoding: 'utf8' }),
  );
  const files: unknown = result.files;
  assert.ok(Array.isArray(files) && files.every((file: unknown) => typeof file === 'string'));
  const compilerOptions: Record<string, unknown> = result.compilerOptions;
  const config = { files, compilerOptions };
  configs.set(project, config);
  return config;
}

test('todo el código propio pertenece a un único proyecto TypeScript', () => {
  const sources: string[] = [];
  const ignored = new Set(['.git', 'node_modules', '.pnpm-store']);
  const generated = new Set(['dist', 'dist-ssr', 'src-tauri/target', 'src-tauri/gen']);
  function visit(folder: string) {
    for (const entry of readdirSync(folder || '.', { withFileTypes: true })) {
      const file = folder ? folder + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        if (!generated.has(file) && !ignored.has(entry.name)) visit(file);
      } else if (entry.isFile() && file !== 'src/assets/lib/jspdf.umd.min.js' && /\.[cm]?[jt]sx?$/i.test(file)) {
        sources.push(file);
      }
    }
  }
  visit('');
  assert.deepEqual(
    sources.filter(file => !file.endsWith('.ts')),
    [],
  );
  const projects = ['tsconfig.json', 'tsconfig.tools.json', 'tsconfig.tests.json'];
  const checked = projects.flatMap(project => {
    const { compilerOptions, files } = compilerConfig(project);
    assert.equal(compilerOptions.strict, true, project);
    assert.ok(!compilerOptions.allowJs && !compilerOptions.noCheck, project);
    return files.map(file => resolve(file));
  });
  assert.deepEqual(checked.sort(), sources.map(file => resolve(file)).sort());
  for (const file of sources) {
    if (!file.startsWith('test-support/types/'))
      assert.doesNotMatch(read(file), /@ts-(?:ignore|nocheck|expect-error)\b/, file);
  }
});

test('Node y Vite se comprueban en modo estricto sin añadir los globales de Node a la aplicación', () => {
  const { compilerOptions, files } = compilerConfig('tsconfig.tools.json');
  assert.equal(compilerOptions.strict, true);
  assert.equal(compilerOptions.erasableSyntaxOnly, true);
  assert.equal(compilerOptions.noEmit, true);
  assert.equal(compilerOptions.noUncheckedIndexedAccess, true);
  assert.equal(compilerOptions.exactOptionalPropertyTypes, true);
  assert.deepEqual(compilerOptions.types, ['node']);
  assert.deepEqual(compilerConfig('tsconfig.json').compilerOptions.types, []);
  assert.ok(Array.isArray(compilerOptions.lib) && !compilerOptions.lib.includes('dom'));
  const scripts = globSync(['vite.config.{js,mjs,cjs}', 'scripts/**/*.{js,mjs,cjs,jsx,tsx,mts,cts}']);
  assert.deepEqual(scripts, []);
  const expected = ['vite.config.ts', ...globSync('scripts/**/*.ts')];
  assert.deepEqual(files.map(file => resolve(file)).sort(), expected.map(file => resolve(file)).sort());
  assert.ok(JSON.parse(read('package.json')).scripts.typecheck.includes('tsconfig.tools.json'));
});

test('el proyecto de pruebas incluye los auxiliares TypeScript y mantiene aislado el frontend', () => {
  const { compilerOptions, files } = compilerConfig('tsconfig.tests.json');
  assert.equal(compilerOptions.strict, true);
  assert.equal(compilerOptions.erasableSyntaxOnly, true);
  assert.equal(compilerOptions.noEmit, true);
  assert.ok(!compilerOptions.allowJs && !compilerOptions.noCheck);
  assert.deepEqual(compilerOptions.types, ['node']);
  assert.ok(Array.isArray(compilerOptions.lib) && compilerOptions.lib.includes('dom'));
  const checked = new Set(files.map(file => resolve(file)));
  const frontend = new Set(compilerConfig('tsconfig.json').files.map(file => resolve(file)));
  assert.deepEqual(globSync('test-support/**/*.{js,mjs,cjs,jsx,tsx,mts,cts}'), []);
  for (const file of globSync(['test-support/**/*.ts', 'test/**/*.ts'], { exclude: ['test-support/types/**'] })) {
    assert.ok(checked.has(resolve(file)), 'El compilador omite ' + file);
    assert.ok(!frontend.has(resolve(file)), 'El frontend incluye ' + file);
    assert.doesNotMatch(read(file), /@ts-(?:ignore|nocheck|expect-error)\b/, file);
  }
  assert.ok(JSON.parse(read('package.json')).scripts.typecheck.includes('tsconfig.tests.json'));
});

test('el compilador local incluye todos los módulos de la aplicación y las pruebas de tipos', () => {
  const { compilerOptions, files } = compilerConfig('tsconfig.json');
  const checked = new Set(files.map(file => resolve(file)));
  for (const file of globSync(['src/js/**/*.ts', 'test-support/types/**/*.ts'])) {
    assert.ok(checked.has(resolve(file)), 'El compilador omite ' + file);
  }
  assert.equal(compilerOptions.noEmit, true);
  assert.equal(compilerOptions.noImplicitReturns, true);
  assert.equal(compilerOptions.erasableSyntaxOnly, true);
});

test('la página principal se analiza sin errores de sintaxis HTML', async () => {
  const { errors } = await format('src/index.html', html, { embeddedLanguageFormatting: 'off' });
  assert.deepEqual(errors, []);
});

test('las hojas de estilo se analizan sin errores de sintaxis CSS', async () => {
  for (const file of globSync('src/styles/**/*.css')) {
    const { errors } = await format(file, read(file));
    assert.deepEqual(errors, [], file);
  }
});

test('el PDF sin conexión se genera con la misma biblioteca que se prueba en Node', () => {
  const dist = dirname(createRequire(import.meta.url).resolve('jspdf'));
  const bundle = 'jspdf.umd.min.js';
  assert.ok(html.includes('src="/' + bundle + '"'));
  assert.ok(
    read('src/assets/lib/' + bundle) === read(join(dist, bundle)),
    'Actualiza src/assets/lib/jspdf.umd.min.js con la copia de node_modules/jspdf/dist',
  );
});

test('las versiones de la aplicación coinciden en los tres manifiestos', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version, version);
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)?.[1], version);
});

test('el contrato resuelve el módulo registrado y conserva los nombres de los comandos', () => {
  const sources: Record<string, string> = {
    session: '#[tauri::command]\npub(crate) async fn db_login(password: String) -> Result<(), String> {',
    files: '#[tauri::command]\npub(crate) fn save_pdf(base64_data: String) -> Result<String, String> {',
  };
  const registry = (names: string) => 'tauri::generate_handler![' + names + ']';
  const load = (name: string) => sources[name];
  const commands = readCommands(registry('commands::files::save_pdf, commands::session::db_login,'), load);
  assert.deepEqual(
    commands.map(({ name }) => name),
    ['save_pdf', 'db_login'],
  );
  assert.equal(commands[0].args[0].key, 'base64Data');
  assert.throws(() => readCommands(registry('commands::files::db_login'), load), /db_login/);
  assert.throws(
    () => readCommands(registry('commands::files::save_pdf, commands::files::save_pdf'), load),
    /duplicado/,
  );
  assert.throws(() => readCommands(registry('commands::..::db_login'), load), /Ruta/);
});

test('el contrato TypeScript coincide con las firmas y estructuras de Rust', async () => {
  assert.equal(
    read('src/js/tauri_commands.ts'),
    await renderContract(),
    'Regenera los tipos con node scripts/tauri-contract.ts',
  );
});

// El árbol sintáctico permite exigir nombres de comando literales y detectar claves adicionales.
type Commands = ReadonlyMap<string, ReturnType<typeof readCommands>[number]>;
function checkCalls(file: string, source: string, commands: Commands) {
  const { program, errors } = parseSync(file, source);
  assert.deepEqual(errors, [], file);
  const names: string[] = [];
  new Visitor({
    CallExpression(call) {
      if (call.callee.type !== 'Identifier' || call.callee.name !== 'invoke') return;
      const line = source.slice(0, call.start).split('\n').length;
      names.push(checkCall(call, commands, file + ':' + line));
    },
  }).visit(program);
  return names;
}

function checkCall(call: ESTree.CallExpression, commands: Commands, location: string) {
  const [command, args] = call.arguments;
  assert.ok(
    command?.type === 'Literal' && typeof command.value === 'string',
    'Comando no registrado o dinámico en ' + location,
  );
  const name = command.value;
  const signature = commands.get(name);
  assert.ok(signature, 'Comando no registrado o dinámico en ' + location);
  assert.ok(call.arguments.length <= 2 && (!args || args.type === 'ObjectExpression'), location);
  const keys = new Set<string>();
  for (const prop of args?.properties ?? []) {
    assert.ok(prop.type === 'Property' && !prop.computed, 'Argumentos dinámicos en ' + location);
    const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.type === 'Literal' ? prop.key.value : null;
    assert.ok(typeof key === 'string', 'Argumento dinámico en ' + location);
    assert.ok(
      signature.args.some(field => field.key === key),
      'Argumento desconocido ' + key + ' en ' + location,
    );
    keys.add(key);
  }
  for (const field of signature.args) {
    assert.ok(field.optional || keys.has(field.key), 'Falta ' + field.key + ' en ' + location);
  }
  return name;
}

test('los comandos invocados y sus argumentos coinciden con el registro de Tauri', () => {
  const commands = new Map(readCommands().map(cmd => [cmd.name, cmd]));
  const invoked = new Set<string>();
  for (const file of readdirSync('src/js', { recursive: true, encoding: 'utf8' })) {
    if (!/\.[jt]s$/.test(file)) continue;
    for (const name of checkCalls(file, read(join('src/js', file)), commands)) invoked.add(name);
  }
  assert.deepEqual(invoked, new Set(commands.keys()));
});

test('la comprobación detecta argumentos incorrectos incluso si el comando ya se utiliza bien', () => {
  const commands = new Map(readCommands().map(cmd => [cmd.name, cmd]));
  const check = (source: string) => checkCalls('ejemplo.js', source, commands);
  assert.doesNotThrow(() => check("invoke('db_select', { query }); invoke('import_backup');"));
  assert.doesNotThrow(() => check("invoke('db_select', { 'query': sql });"));
  assert.throws(() => check('invoke(command, { query });'), /dinámico/);
  assert.throws(() => check("invoke('db_select', { [key]: sql });"), /dinámicos/);
  assert.throws(() => check("invoke('db_login', { password }); invoke('db_login');"), /Falta password/);
  assert.throws(() => check("invoke('save_pdf', { filename, base64_data });"), /Argumento desconocido base64_data/);
  assert.throws(() => check("invoke('db_select', { query, state });"), /Argumento desconocido state/);
});

test('el comparador permite relanzar el cálculo y no necesita scripts en línea', () => {
  assert.match(html, /<button\b(?=[^>]*\btype="submit")(?=[^>]*\bid="calc-submit-btn")/);
  assert.doesNotMatch(html, /\son\w+\s*=/i);
  const { csp } = JSON.parse(read('src-tauri/tauri.conf.json')).app.security;
  assert.match(csp, /script-src 'self';/);
});

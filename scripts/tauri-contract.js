// Solo se interpretan las firmas y estructuras de Serde que usa este proyecto.
// Un tipo o atributo nuevo debe revisarse antes de ampliar el contrato.
import { readFileSync, writeFileSync } from 'node:fs';
import { format } from 'oxfmt';

const read = path => readFileSync(path, 'utf8');
const destination = 'src/js/tauri_commands.ts';

const types = new Map([
  ['()', 'null'],
  ['String', 'string'],
  ['bool', 'boolean'],
  ['usize', 'number'],
  ['i64', 'number'],
  ['i32', 'number'],
  ['u32', 'number'],
  ['u8', 'number'],
  ['serde_json::Value', 'JsonValue'],
  ['(usize, usize, usize)', '[added: number, updated: number, skipped: number]'],
]);

// serde_json::Value no describe las claves que construye Rust en tiempo de ejecución.
const jsonResponses = {
  db_select: 'Record<string, string | number | null>[]',
  db_execute: '{ rowsAffected: number; lastInsertId: number }',
  get_about_info:
    '{ app_version: string; node_version: string | null; rust_version: string | null; tauri_version: string }',
  get_company_config: 'Record<string, JsonValue>',
};

function tsType(rust) {
  if (types.has(rust)) return types.get(rust);
  const container = /^(Vec|Option)<(.+)>$/.exec(rust);
  if (container) {
    const inner = tsType(container[2]);
    return container[1] === 'Option' ? `${inner} | null` : `Array<${inner}>`;
  }
  if (/^db::(DbStatus|ClienteImportRow|RenovacionImportRow|SqlStatement)$/.test(rust)) return rust.slice(4);
  throw new Error('Tipo de Tauri sin traducir: ' + rust);
}

function fields(body, command) {
  const members = [];
  // Tauri inyecta el estado, la ventana y el manejador. No son argumentos del frontend.
  const source = command ? body.replace(/tauri::State<[^>]+>/g, 'tauri::State') : body;
  for (const field of source
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)) {
    const match = /^(?:pub\s+)?(\w+)\s*:\s*(.+)$/.exec(field);
    if (!match) throw new Error('Campo de Tauri no reconocido: ' + field);
    const [, name, type] = match;
    if (command && ['tauri::Window', 'tauri::State', 'tauri::AppHandle'].includes(type)) continue;
    const key = command ? name.replace(/_([a-z])/g, (_, c) => c.toUpperCase()) : name;
    members.push({ key, optional: type.startsWith('Option<'), type: tsType(type) });
  }
  return members;
}

function objectType(members) {
  return '{' + members.map(({ key, optional, type }) => key + (optional ? '?: ' : ': ') + type).join('; ') + '}';
}

function moduleSignatures(source) {
  const signatures = new Map();
  for (const match of source.matchAll(
    /#\[tauri::command\]\s*pub\(crate\)\s+(?:async\s+)?fn\s+(\w+)\s*\(([^)]*)\)\s*(?:->\s*([^{]+))?\{/g,
  )) {
    const [, name, args, response] = match;
    const result = response?.trim().match(/^Result<(.+),\s*String>$/)?.[1] ?? response?.trim() ?? '()';
    const returnsJson = result === 'serde_json::Value' || result === 'Vec<serde_json::Value>';
    const output = returnsJson ? jsonResponses[name] : tsType(result);
    if (!output) throw new Error('Falta describir la respuesta JSON de ' + name);
    if (signatures.has(name)) throw new Error('Comando duplicado ' + name);
    signatures.set(name, { name, args: fields(args, true), output });
  }
  return signatures;
}

const readModule = name => read('src-tauri/src/commands/' + name + '.rs');

export function readCommands(rust = read('src-tauri/src/lib.rs'), load = readModule) {
  const registered = rust.match(/tauri::generate_handler!\s*\[([^\]]+)\]/)?.[1];
  if (!registered) throw new Error('No se encontró el registro de comandos de Tauri');
  const modules = new Map();
  const commands = new Map();
  for (const path of registered
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)) {
    const match = /^commands::([a-z_]\w*)::([a-z_]\w*)$/.exec(path);
    if (!match) throw new Error('Ruta de comando no reconocida ' + path);
    const [, module, name] = match;
    if (commands.has(name)) throw new Error('Comando duplicado ' + name);
    if (!modules.has(module)) modules.set(module, moduleSignatures(load(module)));
    const signature = modules.get(module).get(name);
    if (!signature) throw new Error('Firma de Tauri no reconocida: ' + path);
    commands.set(name, signature);
  }
  return [...commands.values()];
}

export async function renderContract() {
  const db = read('src-tauri/src/db.rs');
  const commands = readCommands();
  const declarations = [
    '// Generado con node scripts/tauri-contract.js a partir de src-tauri/src/{lib.rs,db.rs,commands/}.',
    '// Los argumentos de las órdenes usan camelCase. Las estructuras de Serde conservan sus nombres.',
    'type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };',
    'type Command<Args, Result> = {args: Args; result: Result};',
  ];
  for (const name of ['DbStatus', 'ClienteImportRow', 'RenovacionImportRow', 'SqlStatement']) {
    const body = db.match(new RegExp('pub struct ' + name + '\\s*\\{([^}]+)\\}'))?.[1];
    if (!body) throw new Error('Falta la estructura de Rust ' + name);
    declarations.push('export interface ' + name + ' ' + objectType(fields(body, false)));
  }
  declarations.push('export interface TauriCommands {');
  for (const { name, args, output } of commands) {
    const input = args.length ? objectType(args) : 'never';
    declarations.push(name + ': Command<' + input + ', ' + output + '>;');
  }
  declarations.push('}');
  const config = JSON.parse(read('.oxfmtrc.json'));
  const { code, errors } = await format(destination, declarations.join('\n'), config);
  if (errors.length) throw new Error(JSON.stringify(errors));
  return code;
}

if (import.meta.main) {
  writeFileSync(destination, await renderContract());
}

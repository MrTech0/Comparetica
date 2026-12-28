import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import type { NativeEvents } from '../src/js/ipc.ts';
import { mockGlobals, type Invocation } from './environment.ts';
import { initSettingsView } from '../src/js/views/settings.ts';

export const previousLogo = 'data:image/png;base64,bG9nbyBhbnRlcmlvcg==';
export const newLogo =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFUlEQVR4nGN85WzawIAHMOGTHD4KAPZYAfKVaiJXAAAAAElFTkSuQmCC';

type Dimensions = { width: number; height: number };
type OnWrite = () => void | Promise<void>;
interface SettingsOptions {
  failNative?: boolean;
  extension?: string;
  includeCsv?: boolean;
  includeWizard?: boolean;
  extraControls?: string[];
  readLogo?: () => Promise<number[]>;
  saveConfig?: OnWrite;
  deleteLogo?: OnWrite;
  imageDimensions?: Dimensions | null | ((source: string) => Dimensions | null | Promise<Dimensions | null>);
}

type SettingsCall = Invocation<
  | 'read_dropped_logo_file'
  | 'read_text_file'
  | 'db_select'
  | 'db_execute'
  | 'delete_company_logo'
  | 'get_company_logo'
  | 'preview_backup_directory'
  | 'setup_backup_directory'
  | 'save_company_logo'
>;
type EventName = keyof NativeEvents;
type Listener = (event: { payload: NativeEvents[EventName] }) => void | Promise<void>;

class Control {
  value = '';
  children: Control[] = [];
  style: Record<string, string> = {};
  files: File[] = [];
  dataset: Record<string, string> = {};
  visible = true;
  declare textContent?: string;
  declare disabled?: boolean;
  declare innerText?: string;
  declare className?: string;
  declare src?: string;
  private readonly classes = new Set<string>();
  readonly classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    contains: (name: string) => this.classes.has(name),
  };

  getClientRects() {
    return this.visible ? [this.getBoundingClientRect()] : [];
  }
  getBoundingClientRect() {
    return { left: 100, top: 100, right: 400, bottom: 200 };
  }
  declare querySelector?: (selector: string) => Control;
  declare reset?: () => void;
  declare onsubmit?: (event: { preventDefault(): void }) => Promise<void>;
  declare onchange?: (event?: { target: Control }) => void | Promise<void>;
  declare oninput?: (event: { target: Control }) => void;
  declare onclick?: () => void | Promise<void>;
  declare ondrop?: (event: {
    dataTransfer: { files: File[] };
    preventDefault(): void;
    stopPropagation(): void;
  }) => Promise<void>;
  click() {
    assert.ok(this.onclick);
    return this.onclick();
  }
  change(event?: { target: Control }) {
    assert.ok(this.onchange);
    return this.onchange(event);
  }
  submit() {
    assert.ok(this.onsubmit);
    return this.onsubmit({ preventDefault() {} });
  }
  drop(event: Parameters<NonNullable<Control['ondrop']>>[0]) {
    assert.ok(this.ondrop);
    return this.ondrop(event);
  }

  addEventListener(type: string, callback: EventListener) {
    Object.defineProperty(this, 'on' + type, { value: callback, writable: true, configurable: true });
  }
  appendChild(child: Control) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...children: Control[]) {
    this.children = children;
  }
  remove() {}
}

export async function setup(
  t: TestContext,
  {
    failNative = false,
    extension = 'svg',
    includeCsv = false,
    includeWizard = false,
    extraControls = [],
    readLogo,
    saveConfig,
    deleteLogo,
    imageDimensions = { width: 128, height: 128 },
  }: SettingsOptions = {},
) {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});

  const nodes = new Map<string, Control>();
  for (const id of [
    ...extraControls,
    'settings-company-form',
    'settings-company-logo',
    'settings-company-logo-preview',
    'settings-company-logo-dropzone',
    'settings-company-logo-clear-btn',
    'toast-container',
    ...(includeWizard
      ? [
          'dialog-welcome-wizard',
          'wizard-company-logo',
          'wizard-form',
          'wizard-submit-btn',
          ...['name', 'street', 'number', 'cp', 'city', 'province', 'web', 'email', 'phone'].map(
            field => `wizard-company-${field}`,
          ),
          'wizard-agent-name',
        ]
      : []),
    ...['name', 'street', 'number', 'cp', 'city', 'province', 'web', 'email', 'phone'].map(
      field => `settings-company-${field}`,
    ),
  ]) {
    nodes.set(id, new Control());
  }
  const find = (id: string) => {
    if (includeCsv && /^(csv-|btn-csv-|btn-select-csv-|dialog-csv-)/.test(id) && !nodes.has(id)) {
      const node = new Control();
      node.visible = false;
      nodes.set(id, node);
    }
    return nodes.get(id) || null;
  };
  const get = (id: string) => {
    const node = find(id);
    assert.ok(node, 'Control de prueba ausente: ' + id);
    return node;
  };
  for (const logoInput of [get('settings-company-logo'), find('wizard-company-logo')]) {
    if (!logoInput) continue;
    let selectedFiles: File[] = [];
    Object.defineProperties(logoInput, {
      files: {
        get: () => selectedFiles,
        set: (files: File[]) => {
          selectedFiles = files;
        },
      },
      value: {
        get: () => (selectedFiles[0] ? `C:\\fakepath\\${selectedFiles[0].name}` : ''),
        set: (value: string) => {
          assert.equal(value, '');
          selectedFiles = [];
        },
      },
    });
  }
  if (includeWizard) {
    get('wizard-company-name').value = 'Consultora Demo';
    get('wizard-agent-name').value = 'Agente Demo';
  }
  const submitButton = new Control();
  get('settings-company-form').querySelector = selector => {
    assert.equal(selector, 'button[type="submit"]');
    return submitButton;
  };
  const settings = new Map([
    ['company_config', JSON.stringify({ consultora_nombre: 'Consultora Demo' })],
    ['company_logo', previousLogo],
    ['renewal_thresholds', JSON.stringify({ critical: 30, warning: 60, radar: 90 })],
    ['client_inactivity_params', JSON.stringify({ mesesNuevo: 3, diasVencimiento: 30 })],
  ]);
  const local = new Map([['company_logo', previousLogo]]);
  const localStorage = {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => local.set(key, value),
    removeItem: (key: string) => local.delete(key),
  };
  const conversions: Dimensions[] = [];
  const document = {
    getElementById: find,
    createElement: (tag: string) => {
      if (tag !== 'canvas') return new Control();
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage() {} }),
        toDataURL: (type: string) => {
          assert.equal(type, 'image/png');
          conversions.push({ width: canvas.width, height: canvas.height });
          return newLogo;
        },
      };
      return canvas;
    },
    querySelectorAll: () => [],
    documentElement: { setAttribute() {} },
  };
  const nativeEvents = new Map<EventName, Listener[]>();
  const reads: string[] = [];
  const window = {
    devicePixelRatio: 2,
    __TAURI__: {
      core: {
        invoke: async (...[command, args]: SettingsCall) => {
          if (command === 'read_dropped_logo_file') {
            reads.push(command);
            assert.match(args.path, /^C:\\Temp\\[^\\]+$/);
            return readLogo ? await readLogo() : Array.from(new TextEncoder().encode('logo nuevo'));
          }
          if (command === 'read_text_file') {
            reads.push(command);
            return Array.from(
              new TextEncoder().encode(
                'Nombre;CIF;Representante;Email\nConsultoría Muñoz;B12345674;José Núñez;prueba@example.com',
              ),
            );
          }
          if (command === 'db_select') {
            if (args.query.startsWith('SELECT id FROM comparativas')) return [];
            assert.match(args.query, /SELECT valor FROM ajustes/);
            const [key] = args.params ?? [];
            assert.ok(typeof key === 'string');
            if (key === 'company_logo' && !settings.has(key)) return [];
            const value = settings.get(key);
            assert.ok(value !== undefined);
            return [{ valor: value }];
          }
          if (command === 'db_execute') {
            if (args.query === "DELETE FROM ajustes WHERE clave = 'company_logo';") {
              if (deleteLogo) await deleteLogo();
              settings.delete('company_logo');
            } else {
              assert.match(args.query, /INSERT INTO ajustes/);
              const [key, value] = args.params ?? [];
              assert.ok(typeof key === 'string' && typeof value === 'string');
              if (key === 'company_config' && saveConfig) await saveConfig();
              settings.set(key, value);
            }
            return { rowsAffected: 1, lastInsertId: 0 } satisfies TauriCommands['db_execute']['result'];
          }
          if (command === 'delete_company_logo' || command === 'get_company_logo') return null;
          if (command === 'preview_backup_directory' || command === 'setup_backup_directory') {
            return 'C:\\Temp\\Comparetica_backups';
          }
          if (command === 'save_company_logo') {
            assert.equal(args.base64Data, newLogo.split(',')[1]);
            assert.equal(args.extension, 'png');
            if (failNative) throw new Error('No se puede escribir el archivo de logotipo');
            if (extension === 'txt') throw new Error('Formato de imagen no soportado');
            return 'logo.png';
          }
          throw new Error(`Unexpected command: ${command}`);
        },
      },
      event: {
        listen: async (name: EventName, callback: Listener) => {
          const listeners = nativeEvents.get(name) ?? [];
          listeners.push(callback);
          nativeEvents.set(name, listeners);
          return () => {};
        },
      },
    },
  };
  class DataTransfer {
    files: File[] = [];
    items = { add: (file: File) => this.files.push(file) };
  }
  class FileReader {
    result: string | null = null;
    declare onload: () => void;

    readAsDataURL() {
      this.result = newLogo;
      queueMicrotask(() => this.onload());
    }
  }
  class Image {
    naturalWidth = 0;
    naturalHeight = 0;
    declare onload: () => void;
    declare onerror: () => void;
    set src(value: string) {
      queueMicrotask(async () => {
        const dimensions = typeof imageDimensions === 'function' ? await imageDimensions(value) : imageDimensions;
        if (!dimensions) {
          this.onerror();
          return;
        }
        this.naturalWidth = dimensions.width;
        this.naturalHeight = dimensions.height;
        this.onload();
      });
    }
  }
  mockGlobals(t, { confirm: () => true, localStorage, document, window, DataTransfer, FileReader, Image });
  await initSettingsView();
  await new Promise(resolve => setImmediate(resolve));
  get('settings-company-logo').files = [new File(['logo nuevo'], `nuevo.${extension}`, { type: 'image/svg+xml' })];
  return {
    get,
    settings,
    local,
    submitButton,
    reads,
    conversions,
    emitNative: <K extends EventName>(name: K, payload: NativeEvents[K]) =>
      Promise.all((nativeEvents.get(name) || []).map(callback => callback({ payload }))),
    submit: () => {
      const form = get('settings-company-form');
      assert.ok(form.onsubmit);
      return form.onsubmit({ preventDefault() {} });
    },
  };
}

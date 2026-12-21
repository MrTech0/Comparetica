import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { NativeEvents } from '../src/js/ipc.ts';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import { mockGlobals, type Invocation } from './environment.ts';

type Batch = TauriCommands['db_import_clientes_batch'];
export type ImportBatch = (args: Batch['args']) => Batch['result'] | Promise<Batch['result']>;
type CsvCall = Invocation<'read_text_file' | 'db_select' | 'db_import_clientes_batch'>;
type CsvFile = { name: string; bytes: Uint8Array };

class CsvControl {
  children: CsvControl[] = [];
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  files: CsvFile[] = [];
  declare selected?: boolean;
  declare checked?: boolean;
  declare disabled?: boolean;
  declare className: string;
  declare innerText: string;
  declare textContent: string;
  declare onclick: () => void | Promise<void>;
  declare onchange: (event: { target: { files: CsvFile[] } }) => void;
  private currentValue = '';
  private markup = '';
  private readonly classes = new Set<string>();
  readonly classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    contains: (name: string) => this.classes.has(name),
  };

  get value() {
    return this.currentValue;
  }
  set value(value: string) {
    this.currentValue = value;
    if (value === '') this.files = [];
  }
  get innerHTML() {
    return this.markup;
  }
  set innerHTML(value: string) {
    this.markup = value;
    this.children = [];
  }
  getClientRects() {
    return [{ left: 0, top: 0, right: 500, bottom: 500 }];
  }
  getBoundingClientRect() {
    return this.getClientRects()[0];
  }
  addEventListener(type: string, callback: EventListener) {
    Object.defineProperty(this, 'on' + type, { value: callback, writable: true, configurable: true });
  }
  appendChild(child: CsvControl) {
    this.children.push(child);
    return child;
  }
  remove() {}
  querySelectorAll() {
    return [];
  }
}

export function setupCsv(t: TestContext, read: () => Uint8Array, importBatch?: ImportBatch) {
  const nodes = new Map<string, CsvControl>();
  function get(id: string) {
    const node = nodes.get(id) ?? new CsvControl();
    nodes.set(id, node);
    return node;
  }
  const document = { getElementById: get, createElement: () => new CsvControl(), addEventListener() {} };
  type Drop = (event: { payload: NativeEvents['tauri://drag-drop'] }) => Promise<void>;
  let onDrop: Drop | undefined;
  const window = {
    __TAURI__: {
      core: {
        async invoke(...[command, args]: CsvCall) {
          if (command === 'read_text_file') return Array.from(read());
          assert.ok(importBatch, 'Comando inesperado en la vista previa: ' + command);
          if (command === 'db_select')
            return args.query.includes('FROM ajustes') ? [{ valor: '{"critical":30,"warning":60,"radar":90}' }] : [];
          assert.equal(command, 'db_import_clientes_batch');
          return importBatch(args);
        },
      },
      event: {
        async listen(name: keyof NativeEvents, callback: Drop) {
          if (name === 'tauri://drag-drop') onDrop = callback;
          return () => {};
        },
      },
    },
  };
  let fileRead: void | Promise<void>;
  class FileReader {
    declare onload: (event: { target: { result: Uint8Array } }) => void | Promise<void>;
    readAsArrayBuffer(file: CsvFile) {
      fileRead = this.onload({ target: { result: file.bytes } });
    }
  }
  mockGlobals(t, { document, window, FileReader });
  return {
    get,
    drop() {
      assert.ok(onDrop);
      return onDrop({ payload: { paths: ['C:\\Temp\\clientes.csv'], position: { x: 100, y: 100 } } });
    },
    async select(bytes: Uint8Array) {
      const input = get('csv-file-input');
      input.value = 'C:\\fakepath\\clientes.csv';
      input.files = [{ name: 'clientes.csv', bytes }];
      input.onchange({ target: input });
      await fileRead;
    },
  };
}

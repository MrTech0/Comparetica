import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { jsPDF, type jsPDFOptions } from 'jspdf';
import type { Company } from '../src/js/domain/company.ts';
import type { TauriCommands } from '../src/js/tauri_commands.ts';
import { mockGlobals, type Invocation } from './environment.ts';
import { loadAndConvertLogo } from '../src/js/pdf/logo.ts';

interface LogoOptions {
  onCreate?: (doc: jsPDF) => void;
  password?: string | null;
  config?: Company;
  logo?: string | null;
  onRead?: (key: 'company_config' | 'company_logo') => void;
  onSave?: (args: TauriCommands['save_pdf']['args']) => void;
  width?: number;
  height?: number;
  broken?: boolean;
  pngData?: string;
}

export const reportAccess = { source: { comparisonId: 101, clientId: 1 }, verify: async () => {} };
type PdfCall = Invocation<'db_select' | 'get_company_logo' | 'save_pdf' | 'save_comparison_pdf'>;

// Se importa el código real. Se sustituyen el DOM, la codificación de píxeles y el transporte de Tauri.
export function setupLogoConverter(
  t: TestContext,
  {
    onCreate,
    password = '',
    config = {},
    logo = null,
    onRead = () => {},
    onSave = () => {},
    width = 3840,
    height = 3840,
    broken = false,
    pngData = 'data:image/png;base64,test',
  }: LogoOptions = {},
) {
  class BrowserImage {
    naturalWidth = width;
    naturalHeight = height;
    source = '';
    declare onload: () => void;
    declare onerror: () => void;
    set src(value: string) {
      this.source = value;
      queueMicrotask(() => (broken ? this.onerror() : this.onload()));
    }
  }
  type Draw = { image: BrowserImage; coordinates: [number, number, number, number] };
  const canvases: { width: number; height: number; draws: Draw[] }[] = [];
  const passwordInput: EventTarget & { value?: string } = new EventTarget();
  const cancel = new EventTarget();
  const submit = new EventTarget();
  const dialog = {
    classList: {
      add() {
        queueMicrotask(() => {
          passwordInput.value = password ?? '';
          (password === null ? cancel : submit).dispatchEvent(new Event('click'));
        });
      },
      remove() {},
      contains: () => false,
    },
  };
  const document = {
    querySelector(selector: string) {
      if (selector === '#pdf-preview-iframe') return { src: '' };
      return selector === '#pdf-password-input' ? passwordInput : null;
    },
    getElementById(id: string) {
      if (id === 'dialog-pdf-preview') return { classList: { add() {} } };
      if (id === 'dialog-pdf-password') return dialog;
      if (id === 'btn-pdf-password-cancel') return cancel;
      if (id === 'btn-pdf-password-submit') return submit;
      return null;
    },
    createElement(tag: string) {
      assert.equal(tag, 'canvas');
      const draws: Draw[] = [];
      const context = {
        drawImage(
          image: BrowserImage,
          x: number,
          y: number,
          targetWidth = image.naturalWidth,
          targetHeight = image.naturalHeight,
        ) {
          draws.push({ image, coordinates: [x, y, targetWidth, targetHeight] });
        },
        ...Object.fromEntries(
          ['clearRect', 'beginPath', 'arc', 'fill', 'rect', 'moveTo', 'lineTo', 'stroke'].map(name => [name, () => {}]),
        ),
      };
      const canvas = {
        width: 300,
        height: 150,
        draws,
        getContext(kind: string) {
          assert.equal(kind, '2d');
          return context;
        },
        toDataURL(kind: string) {
          assert.equal(kind, 'image/png');
          return pngData;
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  };

  const window = {
    jspdf: {
      jsPDF: function (options: jsPDFOptions) {
        const doc = new jsPDF(options);
        onCreate?.(doc);
        return doc;
      },
    },
    open() {},
    __TAURI__: {
      core: {
        async invoke(...[command, args]: PdfCall) {
          if (command === 'db_select') {
            const [key] = args.params ?? [];
            assert.ok(key === 'company_config' || key === 'company_logo');
            onRead(key);
            return [{ valor: JSON.stringify(key === 'company_config' ? config : logo) }];
          }
          if (command === 'get_company_logo') return null;
          assert.ok(command === 'save_pdf' || command === 'save_comparison_pdf');
          onSave(args);
          return 'synthetic.pdf';
        },
      },
    },
  };
  mockGlobals(t, { Image: BrowserImage, document, window });
  t.mock.method(URL, 'createObjectURL', () => 'blob:test-preview');
  return { convert: loadAndConvertLogo, canvases, passwordInput, window };
}

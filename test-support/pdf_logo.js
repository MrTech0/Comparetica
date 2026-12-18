import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import { loadAndConvertLogo } from '../src/js/pdf/logo.ts';

// Se importa el código real. Se sustituyen el DOM, la codificación de píxeles y el transporte de Tauri.
export function setupLogoConverter(
  t,
  {
    PDF = jsPDF,
    password = '',
    config = {},
    logo = null,
    onRead = () => {},
    onSave = () => {},
    width = 3840,
    height = 3840,
    broken = false,
    pngData = 'data:image/png;base64,test',
  } = {},
) {
  const canvases = [];
  class BrowserImage {
    naturalWidth = width;
    naturalHeight = height;
    set src(value) {
      this.source = value;
      queueMicrotask(() => (broken ? this.onerror() : this.onload()));
    }
  }
  const passwordInput = new EventTarget();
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
    querySelector(selector) {
      return selector === '#pdf-password-input' ? passwordInput : null;
    },
    getElementById(id) {
      if (id === 'dialog-pdf-password') return dialog;
      if (id === 'btn-pdf-password-cancel') return cancel;
      if (id === 'btn-pdf-password-submit') return submit;
      return null;
    },
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const draws = [];
      const context = {
        drawImage(image, x, y, targetWidth = image.naturalWidth, targetHeight = image.naturalHeight) {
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
        getContext(kind) {
          assert.equal(kind, '2d');
          return context;
        },
        toDataURL(kind) {
          assert.equal(kind, 'image/png');
          return pngData;
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  };

  const window = {
    jspdf: { jsPDF: PDF },
    open() {},
    __TAURI__: {
      core: {
        async invoke(command, args) {
          if (command === 'db_select') {
            const [key] = args.params;
            onRead(key);
            assert.ok(key === 'company_config' || key === 'company_logo');
            return [{ valor: JSON.stringify(key === 'company_config' ? config : logo) }];
          }
          if (command === 'get_company_logo') return null;
          assert.equal(command, 'save_pdf');
          onSave(args);
          return 'synthetic.pdf';
        },
      },
    },
  };
  for (const [key, value] of Object.entries({ Image: BrowserImage, document, window })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => (before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]));
    globalThis[key] = value;
  }
  t.mock.method(URL, 'createObjectURL', () => 'blob:test-preview');
  return { convert: loadAndConvertLogo, canvases };
}

import { mockGlobals } from '../test-support/environment.ts';
import { globSync, readFileSync } from 'node:fs';
import test, { describe, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import { invoke, listen } from '../src/js/ipc.ts';
import { setupFileDropzone } from '../src/js/utils/file_drop.ts';
import { APP_EVENTS, emitAppEvent, onAppEvent } from '../src/js/events.ts';
import { showToast, showActionToast, showConfirm } from '../src/js/ui.ts';

describe('Tauri IPC Module (src/js/ipc.ts)', () => {
  // Estos nombres ficticios ejercitan la delegación y los errores de transporte.
  const invokeTestCommand = invoke as (
    command: 'test_command' | 'another_command' | 'calculate_quote' | 'ping',
    args?: object,
  ) => Promise<unknown>;
  describe('contrato de Tauri 2', () => {
    test('distingue argumentos omitidos, nulos y valores válidos como cero', async t => {
      const calls: [string, object][] = [];
      mockGlobals(t, {
        window: {
          __TAURI__: {
            core: {
              invoke: async (name: string, args: object) => {
                calls.push([name, args]);
                return name === 'get_company_logo' ? null : 0;
              },
            },
          },
        },
      });
      assert.equal(await invoke('get_company_logo'), null);
      assert.equal(await invoke('set_backup_retention', { days: 0 }), 0);
      await invoke('setup_backup_directory', { parentPath: null });
      await invoke('setup_backup_directory');
      assert.deepEqual(calls, [
        ['get_company_logo', {}],
        ['set_backup_retention', { days: 0 }],
        ['setup_backup_directory', { parentPath: null }],
        ['setup_backup_directory', {}],
      ]);
    });

    test('conserva los datos opcionales y la tupla que devuelve una importación', async t => {
      const row = { nombre_empresa: 'Empresa', cif: 'A00000000', agente_id: null };
      const replies = new Map<string, unknown>([
        ['db_import_clientes_batch', [1, 0, 0]],
        ['db_select', [{ email: null }]],
        ['get_about_info', { app_version: '0.3.0', node_version: null, rust_version: null, tauri_version: '2' }],
      ]);
      mockGlobals(t, {
        window: {
          __TAURI__: {
            core: {
              invoke: async (name: string, args: object) => {
                if (name === 'db_import_clientes_batch') assert.deepEqual(args, { rows: [row], updateExisting: false });
                return replies.get(name);
              },
            },
          },
        },
      });
      assert.deepEqual(await invoke('db_import_clientes_batch', { rows: [row], updateExisting: false }), [1, 0, 0]);
      assert.deepEqual(await invoke('db_select', { query: 'SELECT NULL AS email' }), [{ email: null }]);
      assert.equal((await invoke('get_about_info')).node_version, null);
    });

    test('mantiene los errores originales de Rust, incluida la cancelación de un diálogo', async t => {
      const error = 'Cancelado por el usuario';
      mockGlobals(t, {
        window: {
          __TAURI__: {
            core: {
              invoke: async () => {
                throw error;
              },
            },
          },
        },
      });
      await assert.rejects(invoke('select_backup_directory'), reason => reason === error);
    });

    test('distingue la ausencia del servicio de eventos del rechazo de una suscripción', async t => {
      const event: { listen?: () => Promise<never> } = {};
      mockGlobals(t, { window: { __TAURI__: { event } } });
      const stop = await listen('tauri://drag-leave', () => {});
      assert.doesNotThrow(stop);
      event.listen = async () => {
        throw new Error('No autorizado');
      };
      await assert.rejects(
        listen('tauri://drag-leave', () => {}),
        /No autorizado/,
      );
    });

    test('la zona de carga solo entrega al consumidor rutas válidas del evento nativo', async t => {
      type DropHandler = (event: { payload: unknown }) => void | Promise<void>;
      const listeners = new Map<string, DropHandler>();
      const received: string[][] = [];
      mockGlobals(t, {
        window: {
          __TAURI__: {
            event: {
              listen: async (name: string, handler: DropHandler) => {
                listeners.set(name, handler);
                return () => listeners.delete(name);
              },
            },
          },
        },
      });
      const zone = {
        addEventListener() {},
        classList: { add() {}, remove() {} },
        getClientRects: () => [{}],
        getBoundingClientRect: () => ({ left: 0, right: 100, top: 0, bottom: 100 }),
      };
      await setupFileDropzone(zone as unknown as HTMLElement, {
        onFile: () => assert.fail('No se esperaba un archivo del navegador'),
        onPaths: paths => received.push(paths),
      });
      assert.deepEqual([...listeners.keys()].sort(), [
        'tauri://drag-drop',
        'tauri://drag-enter',
        'tauri://drag-leave',
        'tauri://drag-over',
      ]);
      const drop = listeners.get('tauri://drag-drop');
      assert.ok(drop);
      for (const payload of [
        undefined,
        null,
        {},
        [],
        ['antiguo.csv'],
        { paths: [] },
        { paths: 'texto' },
        { paths: [null] },
        { paths: [''] },
        { paths: ['fuera.csv'], position: { x: 100, y: 25 } },
      ]) {
        await drop({ payload });
      }
      await drop({ payload: { paths: ['dentro.csv'], position: { x: 25, y: 25 } } });
      assert.deepEqual(received, [['dentro.csv']]);
    });
  });

  describe('invoke()', () => {
    test('rechaza con error descriptivo cuando window.__TAURI__ está ausente', async t => {
      mockGlobals(t, { window: undefined });
      await assert.rejects(
        async () => {
          await invokeTestCommand('test_command', { key: 'val' });
        },
        {
          name: 'Error',
          message: "[Tauri IPC] Comando 'test_command' no disponible en este entorno.",
        },
      );
    });

    test('rechaza con error descriptivo cuando window existe pero __TAURI__ no está definido', async t => {
      mockGlobals(t, { window: {} });
      await assert.rejects(
        async () => {
          await invokeTestCommand('another_command');
        },
        {
          name: 'Error',
          message: "[Tauri IPC] Comando 'another_command' no disponible en este entorno.",
        },
      );
    });

    test('delega a window.__TAURI__.core.invoke cuando está disponible', async t => {
      let calledCmd = null;
      let calledArgs = null;

      mockGlobals(t, {
        window: {
          __TAURI__: {
            core: {
              invoke: async (cmd: string, args: object) => {
                calledCmd = cmd;
                calledArgs = args;
                return { success: true, count: 42 };
              },
            },
          },
        },
      });

      const result = await invokeTestCommand('calculate_quote', { tariffId: 'T1' });
      assert.strictEqual(calledCmd, 'calculate_quote');
      assert.deepStrictEqual(calledArgs, { tariffId: 'T1' });
      assert.deepStrictEqual(result, { success: true, count: 42 });
    });

    test('no usa el puente retirado de Tauri 1', async t => {
      mockGlobals(t, { window: { __TAURI__: { invoke: () => 'obsoleto' } } });
      await assert.rejects(invokeTestCommand('ping'), /no disponible/);
    });
  });

  describe('listen()', () => {
    test('devuelve una función no-op desuscriptora cuando window o __TAURI__ está ausente', async t => {
      mockGlobals(t, { window: undefined });
      const unlisten = await listen('tauri://drag-drop', () => {});
      assert.strictEqual(typeof unlisten, 'function');
      assert.doesNotThrow(() => unlisten());
    });

    test('delega a window.__TAURI__.event.listen cuando está presente', async t => {
      let registeredEvent = null;
      let registeredHandler = null;
      let unlistenCalled = false;

      const mockUnlisten = () => {
        unlistenCalled = true;
      };

      const testHandler = () => {};

      mockGlobals(t, {
        window: {
          __TAURI__: {
            event: {
              listen: async (event: string, handler: typeof testHandler) => {
                registeredEvent = event;
                registeredHandler = handler;
                return mockUnlisten;
              },
            },
          },
        },
      });

      const unlisten = await listen('tauri://drag-over', testHandler);
      assert.strictEqual(registeredEvent, 'tauri://drag-over');
      assert.strictEqual(registeredHandler, testHandler);
      assert.strictEqual(typeof unlisten, 'function');

      unlisten();
      assert.strictEqual(unlistenCalled, true);
    });
  });
});

describe('Application Event Bus Module (src/js/events.ts)', () => {
  describe('APP_EVENTS catalog', () => {
    test('es un objeto congelado (Object.isFrozen)', () => {
      assert.strictEqual(Object.isFrozen(APP_EVENTS), true);
    });

    test('contiene todos los eventos de dominio esperados con sus nombres canónicos', () => {
      assert.deepStrictEqual(APP_EVENTS, {
        COMPARISON_SAVED: 'comparison-saved',
        CLIENT_BLOCKED: 'client-blocked',
        CLIENTS_UPDATED: 'clients-updated',
        AGENTS_UPDATED: 'agents-updated',
        TARIFFS_UPDATED: 'tariffs-updated',
        SETTINGS_UPDATED: 'settings-updated',
      });
    });

    test('no permite mutación de valores ni adición de nuevas propiedades', () => {
      const mutable: Record<string, string> = APP_EVENTS;
      assert.throws(() => {
        mutable.COMPARISON_SAVED = 'modified';
      }, TypeError);
      assert.throws(() => {
        mutable.NEW_EVENT = 'new-event';
      }, TypeError);
    });
  });

  describe('emitAppEvent()', () => {
    test('emite un CustomEvent en window con el nombre y payload provistos', t => {
      let dispatchedEvent: unknown;
      mockGlobals(t, {
        window: {
          dispatchEvent: (event: Event) => {
            dispatchedEvent = event;
            return true;
          },
        },
      });

      const payload = { comparisonId: 'comp-123', total: 45.67 };
      emitAppEvent(APP_EVENTS.COMPARISON_SAVED, payload);

      assert.ok(dispatchedEvent instanceof CustomEvent);
      assert.strictEqual(dispatchedEvent.type, 'comparison-saved');
      assert.deepStrictEqual(dispatchedEvent.detail, payload);
    });

    test('emite un CustomEvent con detail = null cuando no se pasa payload', t => {
      let dispatchedEvent: unknown;
      mockGlobals(t, {
        window: {
          dispatchEvent: (event: Event) => {
            dispatchedEvent = event;
            return true;
          },
        },
      });

      emitAppEvent(APP_EVENTS.SETTINGS_UPDATED);

      assert.ok(dispatchedEvent instanceof CustomEvent);
      assert.strictEqual(dispatchedEvent.type, 'settings-updated');
      assert.strictEqual(dispatchedEvent.detail, null);
    });

    test('no lanza error si window es undefined', t => {
      mockGlobals(t, { window: undefined });
      assert.doesNotThrow(() => {
        emitAppEvent(APP_EVENTS.CLIENTS_UPDATED, { count: 5 });
      });
    });

    test('no lanza error si window existe pero dispatchEvent no es una función', t => {
      mockGlobals(t, { window: {} });
      assert.doesNotThrow(() => {
        emitAppEvent(APP_EVENTS.AGENTS_UPDATED);
      });
    });
  });

  describe('onAppEvent()', () => {
    test('suscribe un handler en window y lo desuscribe al invocar la función devuelta', t => {
      let addedEvent = null;
      let addedHandler = null;
      let removedEvent = null;
      let removedHandler = null;

      mockGlobals(t, {
        window: {
          addEventListener: (event: string, handler: EventListener) => {
            addedEvent = event;
            addedHandler = handler;
          },
          removeEventListener: (event: string, handler: EventListener) => {
            removedEvent = event;
            removedHandler = handler;
          },
        },
      });

      const handler = () => {};
      const unsubscribe = onAppEvent(APP_EVENTS.TARIFFS_UPDATED, handler);

      assert.strictEqual(addedEvent, 'tariffs-updated');
      assert.strictEqual(addedHandler, handler);
      assert.strictEqual(typeof unsubscribe, 'function');

      unsubscribe();

      assert.strictEqual(removedEvent, 'tariffs-updated');
      assert.strictEqual(removedHandler, handler);
    });

    test('retorna función no-op sin lanzar error cuando window es undefined', t => {
      mockGlobals(t, { window: undefined });
      const unsubscribe = onAppEvent(APP_EVENTS.CLIENTS_UPDATED, () => {});
      assert.strictEqual(typeof unsubscribe, 'function');
      assert.doesNotThrow(() => unsubscribe());
    });

    test('retorna función no-op sin lanzar error cuando addEventListener no está disponible', t => {
      mockGlobals(t, { window: {} });
      const unsubscribe = onAppEvent(APP_EVENTS.CLIENTS_UPDATED, () => {});
      assert.strictEqual(typeof unsubscribe, 'function');
      assert.doesNotThrow(() => unsubscribe());
    });

    test('flujo completo de broadcasting y desuscripción con EventTarget real', t => {
      const bus = new EventTarget();
      mockGlobals(t, { window: bus });

      const received: unknown[] = [];
      const handler = (event: Event) => {
        assert.ok(event instanceof CustomEvent);
        received.push(event.detail);
      };

      const unsubscribe = onAppEvent(APP_EVENTS.COMPARISON_SAVED, handler);

      emitAppEvent(APP_EVENTS.COMPARISON_SAVED, { id: 1 });
      emitAppEvent(APP_EVENTS.COMPARISON_SAVED, { id: 2 });
      assert.deepStrictEqual(received, [{ id: 1 }, { id: 2 }]);

      unsubscribe();

      emitAppEvent(APP_EVENTS.COMPARISON_SAVED, { id: 3 });
      assert.deepStrictEqual(received, [{ id: 1 }, { id: 2 }]);
    });
  });
});

describe('UI Notifications & Confirmation Module (src/js/ui.ts)', () => {
  type Listener = (event: { type: string; target: MockElement }) => void;
  class MockElement {
    private readonly classes = new Set<string>();
    private readonly listeners: Record<string, Listener[]> = {};
    private readonly registry?: Map<string, MockElement>;
    readonly tagName: string;
    constructor(tagName = 'div', registry?: Map<string, MockElement>) {
      this.tagName = tagName.toUpperCase();
      this.registry = registry;
    }
    id = '';
    value = '';
    open = false;
    innerText = '';
    children: MockElement[] = [];
    parentNode: MockElement | null = null;
    declare oncancel: ((event: Pick<Event, 'preventDefault'>) => void) | null;
    declare _replacedWith: MockElement;
    get className() {
      return [...this.classes].join(' ');
    }
    set className(value: string) {
      this.classes.clear();
      if (value)
        value
          .split(/\s+/)
          .filter(Boolean)
          .forEach(name => this.classes.add(name));
    }
    classList = {
      add: (cls: string) => this.classes.add(cls),
      remove: (cls: string) => this.classes.delete(cls),
      contains: (cls: string) => this.classes.has(cls),
    };
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
    }
    appendChild(child: MockElement) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    }
    remove() {
      const index = this.parentNode?.children.indexOf(this) ?? -1;
      if (index >= 0) this.parentNode?.children.splice(index, 1);
    }
    addEventListener(type: string, callback: Listener) {
      (this.listeners[type] ??= []).push(callback);
    }
    private fire(type: string) {
      this.listeners[type]?.forEach(callback => callback({ type, target: this }));
    }
    click() {
      this.fire('click');
    }
    triggerAnimationEnd() {
      this.fire('animationend');
    }
    cloneNode() {
      const clone = new MockElement(this.tagName, this.registry);
      clone.id = this.id;
      clone.innerText = this.innerText;
      clone.className = this.className;
      return clone;
    }
    replaceWith(next: MockElement) {
      this._replacedWith = next;
      if (this.id && this.registry?.has(this.id)) this.registry.set(this.id, next);
      const index = this.parentNode?.children.indexOf(this) ?? -1;
      if (this.parentNode && index >= 0) {
        this.parentNode.children[index] = next;
        next.parentNode = this.parentNode;
      }
    }
  }
  function setupDocument(t: TestContext, elements = new Map<string, MockElement>()) {
    mockGlobals(t, {
      document: {
        getElementById: (id: string) => elements.get(id) ?? null,
        createElement: (tag: string) => new MockElement(tag, elements),
      },
    });
  }
  function setupToast(t: TestContext) {
    const container = new MockElement();
    setupDocument(t, new Map([['toast-container', container]]));
    return container;
  }

  function setupModalDOM(t: TestContext) {
    const elements = new Map<string, MockElement>();
    const overlay = new MockElement('div', elements);
    overlay.id = 'dialog-confirm';
    const titleEl = new MockElement('h3', elements);
    titleEl.id = 'dialog-confirm-title';
    const msgEl = new MockElement('p', elements);
    msgEl.id = 'dialog-confirm-message';
    const btnCancel = new MockElement('button', elements);
    btnCancel.id = 'dialog-confirm-cancel';
    const btnAccept = new MockElement('button', elements);
    btnAccept.id = 'dialog-confirm-accept';

    const dialogBox = new MockElement('div', elements);
    dialogBox.appendChild(titleEl);
    dialogBox.appendChild(msgEl);
    dialogBox.appendChild(btnCancel);
    dialogBox.appendChild(btnAccept);
    overlay.appendChild(dialogBox);

    elements.set('dialog-confirm', overlay);
    elements.set('dialog-confirm-title', titleEl);
    elements.set('dialog-confirm-message', msgEl);
    elements.set('dialog-confirm-cancel', btnCancel);
    elements.set('dialog-confirm-accept', btnAccept);

    setupDocument(t, elements);

    return { overlay, titleEl, msgEl, btnCancel, btnAccept, elements };
  }

  function setupPasswordDOM(t: TestContext) {
    const elements = new Map<string, MockElement>();
    for (const id of [
      'dialog-backup-password',
      'dialog-backup-password-title',
      'dialog-backup-password-message',
      'dialog-backup-password-input',
      'dialog-backup-password-cancel',
      'dialog-backup-password-accept',
    ]) {
      const element = new MockElement('div', elements);
      element.id = id;
      elements.set(id, element);
    }
    setupDocument(t, elements);
    return (id: string) => {
      const element = elements.get(id);
      assert.ok(element, id);
      return element;
    };
  }

  describe('Exportaciones del módulo de interfaz', () => {
    test('exporta las funciones canónicas showToast, showActionToast y showConfirm', () => {
      assert.strictEqual(typeof showToast, 'function');
      assert.strictEqual(typeof showActionToast, 'function');
      assert.strictEqual(typeof showConfirm, 'function');
    });

    test('el módulo no añade funciones globales', async t => {
      mockGlobals(t, { window: {} });
      const path = '../src/js/ui.ts?moduleOnly';
      await import(path);
      assert.deepEqual(globalThis.window, {});
    });
  });

  describe('showToast()', () => {
    test('no produce excepciones en entorno headless cuando document es undefined', t => {
      mockGlobals(t, { document: undefined });
      assert.doesNotThrow(() => {
        showToast('Notificación sin DOM', 'info');
      });
    });

    test('no produce excepciones si document existe pero #toast-container no está presente', t => {
      setupDocument(t);
      assert.doesNotThrow(() => {
        showToast('Notificación sin contenedor', 'warning');
      });
    });

    test('crea el elemento toast en el contenedor con el tipo por defecto (success) y texto', t => {
      const toastContainer = setupToast(t);

      showToast('Operación exitosa');
      assert.strictEqual(toastContainer.children.length, 1);
      const toast = toastContainer.children[0];
      assert.strictEqual(toast.className, 'm3-toast success');
      assert.strictEqual(toast.innerText, 'Operación exitosa');
    });

    test('soporta tipos de toast explícitos: error, warning, info', t => {
      const toastContainer = setupToast(t);

      showToast('Fallo grave', 'error');
      showToast('Aviso importante', 'warning');
      showToast('Información', 'info');

      assert.strictEqual(toastContainer.children.length, 3);
      assert.strictEqual(toastContainer.children[0].className, 'm3-toast error');
      assert.strictEqual(toastContainer.children[1].className, 'm3-toast warning');
      assert.strictEqual(toastContainer.children[2].className, 'm3-toast info');
    });

    test('programa auto-fadeout a los 4000ms y auto-elimina en animationend', t => {
      t.mock.timers.enable({ apis: ['setTimeout'] });

      const toastContainer = setupToast(t);

      showToast('Auto remover', 'info');
      assert.strictEqual(toastContainer.children.length, 1);
      const toast = toastContainer.children[0];
      assert.strictEqual(toast.classList.contains('m3-toast-fadeout'), false);

      t.mock.timers.tick(4000);
      assert.strictEqual(toast.classList.contains('m3-toast-fadeout'), true);

      toast.triggerAnimationEnd();
      assert.strictEqual(toastContainer.children.length, 0);
    });
  });

  describe('showActionToast()', () => {
    test('no produce excepciones en entorno headless cuando document es undefined', t => {
      mockGlobals(t, { document: undefined });
      assert.doesNotThrow(() => {
        showActionToast('Mensaje de acción', [{ text: 'OK', callback: () => {} }]);
      });
    });

    test('no produce excepciones si document existe pero #toast-container no está presente', t => {
      setupDocument(t);
      assert.doesNotThrow(() => {
        showActionToast('Mensaje de acción', []);
      });
    });

    test('crea toast con texto descriptivo y botones de acción en el DOM', t => {
      const toastContainer = setupToast(t);

      showActionToast('Elemento borrado', [
        { text: 'Deshacer', class: 'btn-undo', callback: () => {} },
        { text: 'Cerrar', callback: () => {} },
      ]);

      assert.strictEqual(toastContainer.children.length, 1);
      const toast = toastContainer.children[0];
      assert.strictEqual(toast.className, 'm3-toast action-toast');

      const textSpan = toast.children[0];
      assert.strictEqual(textSpan.className, 'toast-text');
      assert.strictEqual(textSpan.innerText, 'Elemento borrado');

      const actionsDiv = toast.children[1];
      assert.strictEqual(actionsDiv.className, 'toast-actions');
      assert.strictEqual(actionsDiv.children.length, 2);
      assert.strictEqual(actionsDiv.children[0].innerText, 'Deshacer');
      assert.strictEqual(actionsDiv.children[0].className, 'btn-undo');
      assert.strictEqual(actionsDiv.children[1].innerText, 'Cerrar');
      assert.strictEqual(actionsDiv.children[1].className, '');
    });

    test('ejecuta el callback de acción al hacer clic y aplica clase de fadeout para auto-eliminación', t => {
      const toastContainer = setupToast(t);

      let actionExecuted = false;
      showActionToast('Actualización disponible', [
        {
          text: 'Instalar ahora',
          callback: () => {
            actionExecuted = true;
          },
        },
      ]);

      const toast = toastContainer.children[0];
      const button = toast.children[1].children[0];

      assert.strictEqual(actionExecuted, false);
      button.click();
      assert.strictEqual(actionExecuted, true);
      assert.strictEqual(toast.classList.contains('m3-toast-fadeout'), true);

      toast.triggerAnimationEnd();
      assert.strictEqual(toastContainer.children.length, 0);
    });
  });

  describe('showConfirm()', () => {
    test('en entorno headless sin document y sin confirm() global, no acepta la acción', async t => {
      mockGlobals(t, { document: undefined, confirm: undefined });

      const result = await showConfirm('¿Continuar sin confirm ni DOM?');
      assert.strictEqual(result, false);
    });

    test('en entorno headless sin document pero con confirm() global disponible, delega en confirm()', async t => {
      mockGlobals(t, { document: undefined });
      let requestedMsg = null;
      mockGlobals(t, {
        confirm: (msg: string) => {
          requestedMsg = msg;
          return false;
        },
      });

      const resultFalse = await showConfirm('¿Confirmar acción crítica?');
      assert.strictEqual(requestedMsg, '¿Confirmar acción crítica?');
      assert.strictEqual(resultFalse, false);

      globalThis.confirm = () => true;
      const resultTrue = await showConfirm('¿Confirmar?');
      assert.strictEqual(resultTrue, true);
    });

    test('recurre a confirm() si los elementos del diálogo modal están incompletos en el DOM', async t => {
      const elements = new Map<string, MockElement>();
      elements.set('dialog-confirm', new MockElement('div'));
      // Faltan el resto de elementos requeridos (title, message, buttons)
      setupDocument(t, elements);

      let confirmCalled = false;
      mockGlobals(t, {
        confirm: () => {
          confirmCalled = true;
          return true;
        },
      });

      const result = await showConfirm('¿Proceder con DOM incompleto?');
      assert.strictEqual(confirmCalled, true);
      assert.strictEqual(result, true);
    });

    test('en entorno modal DOM completo: inyecta título y mensaje, y activa overlay', async t => {
      const { overlay, titleEl, msgEl, btnAccept } = setupModalDOM(t);

      const promise = showConfirm('¿Desea restablecer los valores?', 'Restablecer fábrica');

      assert.strictEqual(titleEl.innerText, 'Restablecer fábrica');
      assert.strictEqual(msgEl.innerText, '¿Desea restablecer los valores?');
      assert.strictEqual(overlay.classList.contains('active'), true);

      // Limpiamos la promesa aceptando
      btnAccept._replacedWith.click();
      const result = await promise;
      assert.strictEqual(result, true);
    });

    test('el cierre nativo de la confirmación equivale a cancelar y admite volver a abrir', async t => {
      const { overlay } = setupModalDOM(t);
      for (let i = 0; i < 2; i++) {
        const answer = showConfirm('¿Continuar?');
        assert.equal(overlay.open, true);
        assert.ok(overlay.oncancel);
        overlay.oncancel({ preventDefault() {} });
        assert.equal(await answer, false);
        assert.equal(overlay.open, false);
        assert.equal(overlay.oncancel, null);
      }
    });

    test('al hacer clic en aceptar, remueve la clase active y resuelve la promesa a true', async t => {
      const { overlay, btnAccept } = setupModalDOM(t);

      const promise = showConfirm('¿Guardar cambios?');
      assert.strictEqual(overlay.classList.contains('active'), true);

      btnAccept._replacedWith.click();
      const result = await promise;

      assert.strictEqual(result, true);
      assert.strictEqual(overlay.classList.contains('active'), false);
    });

    test('al hacer clic en cancelar, remueve la clase active y resuelve la promesa a false', async t => {
      const { overlay, btnCancel } = setupModalDOM(t);

      const promise = showConfirm('¿Descartar cambios?');
      assert.strictEqual(overlay.classList.contains('active'), true);

      btnCancel._replacedWith.click();
      const result = await promise;

      assert.strictEqual(result, false);
      assert.strictEqual(overlay.classList.contains('active'), false);
    });

    test('reemplaza los botones con clones (replaceWith) para prevenir acumulación de listeners', async t => {
      const { btnCancel, btnAccept } = setupModalDOM(t);

      const p1 = showConfirm('Pregunta 1');
      const firstAccept = btnAccept._replacedWith;
      const firstCancel = btnCancel._replacedWith;
      assert.notStrictEqual(firstAccept, btnAccept);
      assert.notStrictEqual(firstCancel, btnCancel);
      firstAccept.click();
      assert.equal(await p1, true);

      const p2 = showConfirm('Pregunta 2');
      const secondAccept = firstAccept._replacedWith;
      const secondCancel = firstCancel._replacedWith;
      assert.notStrictEqual(secondAccept, firstAccept);
      assert.notStrictEqual(secondCancel, firstCancel);
      secondCancel.click();
      assert.equal(await p2, false);
    });
  });

  describe('showBackupPasswordPrompt()', () => {
    test('devuelve la contraseña introducida y borra el campo al aceptar', async t => {
      const get = setupPasswordDOM(t);
      const { showBackupPasswordPrompt } = await import('../src/js/ui.ts');
      const promise = showBackupPasswordPrompt();
      const overlay = get('dialog-backup-password');
      const input = get('dialog-backup-password-input');
      input.value = 'SourcePassword123';
      get('dialog-backup-password-accept').click();

      assert.strictEqual(await promise, 'SourcePassword123');
      assert.strictEqual(input.value, '');
      assert.strictEqual(overlay.classList.contains('active'), false);
    });

    test('al cancelar devuelve null y borra la contraseña', async t => {
      const get = setupPasswordDOM(t);
      const { showBackupPasswordPrompt } = await import('../src/js/ui.ts');
      const promise = showBackupPasswordPrompt();
      const input = get('dialog-backup-password-input');
      input.value = 'SourcePassword123';
      get('dialog-backup-password-cancel').click();

      assert.strictEqual(await promise, null);
      assert.strictEqual(input.value, '');
    });

    test('Escape desde los botones también descarta y limpia la contraseña', async t => {
      const get = setupPasswordDOM(t);
      const { showBackupPasswordPrompt } = await import('../src/js/ui.ts');
      const overlay = get('dialog-backup-password');
      const input = get('dialog-backup-password-input');
      const prompt = showBackupPasswordPrompt();
      input.value = 'prueba';
      assert.equal(overlay.open, true);
      assert.ok(overlay.oncancel);
      overlay.oncancel({ preventDefault() {} });
      assert.equal(await prompt, null);
      assert.equal(input.value, '');
      assert.equal(overlay.open, false);
    });

    test('permite dejar la contraseña vacía para una copia SQLite antigua', async t => {
      const get = setupPasswordDOM(t);
      const { showBackupPasswordPrompt } = await import('../src/js/ui.ts');
      const promise = showBackupPasswordPrompt();
      get('dialog-backup-password-input').value = '';
      get('dialog-backup-password-accept').click();
      assert.strictEqual(await promise, '');
    });
  });

  describe('Tipografía y salto de línea en notificaciones y alertas', () => {
    test('.m3-toast conserva los saltos normales entre palabras y no añade guiones', () => {
      const css = readFileSync('src/styles/components/toasts.css', 'utf8');

      const toastMatch = css.match(/\.m3-toast\s*\{([^}]+)\}/);
      assert.ok(toastMatch, 'Debe existir la regla .m3-toast');
      const toastRules = toastMatch[1];

      assert.ok(!toastRules.includes('word-break: break-all'), '.m3-toast NO debe contener word-break: break-all');
      assert.ok(toastRules.includes('word-break: normal'), '.m3-toast debe especificar word-break: normal');
      assert.ok(toastRules.includes('hyphens: none'), '.m3-toast debe especificar hyphens: none');
      // Verificación de sintaxis válida de 4 argumentos para la función de temporización cubic-bezier
      assert.ok(
        toastRules.includes('cubic-bezier(0.2, 0, 0, 1)'),
        '.m3-toast debe tener una curva bezier válida de 4 argumentos para animarse correctamente',
      );
    });

    test('#toast-container dispone de ancho responsivo y z-index tipificado mediante tokens', () => {
      const css = readFileSync('src/styles/components/toasts.css', 'utf8');

      const containerMatch = css.match(/#toast-container\s*\{([^}]+)\}/);
      assert.ok(containerMatch, 'Debe existir la regla #toast-container');
      const containerRules = containerMatch[1];

      assert.ok(
        containerRules.includes('max-width: min(540px, calc(100vw - 32px))'),
        '#toast-container debe tener un max-width flexible y amplio',
      );
      assert.ok(containerRules.includes('z-index: var(--z-toast);'), '#toast-container debe utilizar var(--z-toast)');
    });

    test('el sistema de capas z-index está normalizado con variables y sin números inflados ni !important', () => {
      const css = globSync('src/styles/**/*.css')
        .map(file => readFileSync(file, 'utf8'))
        .join('\n');

      // 1. Verificar tokens en :root
      const tokens = {
        sticky: parseInt(css.match(/--z-sticky:\s*(\d+)/)?.[1] ?? '', 10),
        dropdown: parseInt(css.match(/--z-dropdown:\s*(\d+)/)?.[1] ?? '', 10),
        modal: parseInt(css.match(/--z-modal:\s*(\d+)/)?.[1] ?? '', 10),
        modalPriority: parseInt(css.match(/--z-modal-priority:\s*(\d+)/)?.[1] ?? '', 10),
        auth: parseInt(css.match(/--z-auth:\s*(\d+)/)?.[1] ?? '', 10),
        toast: parseInt(css.match(/--z-toast:\s*(\d+)/)?.[1] ?? '', 10),
      };

      assert.ok(tokens.toast > tokens.auth, 'Toast debe estar por encima de Auth');
      assert.ok(tokens.auth > tokens.modalPriority, 'Auth debe estar por encima de Modal Priority');
      assert.ok(tokens.modalPriority > tokens.modal, 'Modal Priority debe estar por encima de Modal estándar');
      assert.ok(tokens.modal > tokens.dropdown, 'Modal debe estar por encima de Dropdown');
      assert.ok(tokens.dropdown > tokens.sticky, 'Dropdown debe estar por encima de Sticky');

      // 2. Ningún z-index debe llevar !important
      assert.ok(!css.match(/z-index:[^;]+!important/i), 'El CSS no debe contener !important en z-index');
      assert.ok(!html.match(/z-index:[^;"]+!important/i), 'index.html no debe contener !important en z-index');

      // 3. Ningún z-index numérico debe ser superior a 9999
      const allZIndexNumbers = [
        ...(css.match(/z-index:\s*(\d+)/g) || []),
        ...(html.match(/z-index:\s*(\d+)/g) || []),
      ].map(str => parseInt(str.replace(/\D/g, ''), 10));

      for (const num of allZIndexNumbers) {
        assert.ok(num <= 1100, `Ningún z-index numérico debe superar 1100 (encontrado: ${num})`);
      }
    });

    test('.m3-toast.warning define color de acento amber/amarillo', () => {
      const css = readFileSync('src/styles/components/toasts.css', 'utf8');

      const warningMatch = css.match(/\.m3-toast\.warning\s*\{([^}]+)\}/);
      assert.ok(warningMatch, 'Debe existir la regla .m3-toast.warning');
      assert.ok(
        warningMatch[1].includes('border-left-color: var(--color-warning, #f59e0b)'),
        'Debe definir el color de advertencia',
      );
    });

    test('.auth-alert no divide palabras a la mitad con overflow-wrap agresivo', () => {
      const css = readFileSync('src/styles/views/auth.css', 'utf8');

      const alertMatch = css.match(/\.auth-alert\s*\{([^}]+)\}/);
      assert.ok(alertMatch, 'Debe existir la regla .auth-alert');
      const alertRules = alertMatch[1];

      assert.ok(!alertRules.includes('overflow-wrap: anywhere'), '.auth-alert NO debe tener overflow-wrap: anywhere');
      assert.ok(alertRules.includes('word-break: normal'), '.auth-alert debe especificar word-break: normal');
      assert.ok(
        alertRules.includes('overflow-wrap: break-word'),
        '.auth-alert debe especificar overflow-wrap: break-word',
      );
      assert.ok(alertRules.includes('hyphens: none'), '.auth-alert debe especificar hyphens: none');
    });
  });
});

import { getTauri } from '../src/js/ipc.ts';
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { TauriCommands } from '../src/js/tauri_commands.ts';

// Conservar la relación entre cada comando y sus argumentos al simular core.invoke.
export type Invocation<Commands extends keyof TauriCommands> = {
  [K in Commands]: [command: K, args: TauriCommands[K]['args'] extends never ? object : TauriCommands[K]['args']];
}[Commands];

// Node puede definir propiedades mediante accesores, aunque al leerlas devuelvan undefined.
export function mockGlobals(t: TestContext, globals: Partial<Record<keyof typeof globalThis, unknown>>) {
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    if (value === undefined) Reflect.deleteProperty(globalThis, key);
    else Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}

// El puente de las pruebas admite respuestas parciales y errores inyectados.
export function testCore() {
  const core: { invoke(...call: Invocation<keyof TauriCommands>): Promise<unknown> } | undefined = getTauri()?.core;
  assert.ok(core, 'Falta el puente simulado de Tauri');
  return core;
}

export function elementsById<T extends object>(create: () => T) {
  const nodes = new Map<string, T>();
  return (id: string) => {
    const node = nodes.get(id) ?? create();
    nodes.set(id, node);
    return node;
  };
}

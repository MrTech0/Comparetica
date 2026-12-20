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
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}

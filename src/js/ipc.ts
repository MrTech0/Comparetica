import type { TauriCommands } from './tauri_commands.ts';

type CommandName = keyof TauriCommands;
type Arguments<Args> = [Args] extends [never] ? [] : {} extends Args ? [args?: Args] : [args: Args];

type Position = { x: number; y: number };
export interface NativeEvents {
  'tauri://drag-enter': { paths: string[]; position: Position };
  'tauri://drag-over': { position: Position };
  'tauri://drag-drop': { paths: string[]; position: Position };
  'tauri://drag-leave': null;
}

type EventName = keyof NativeEvents;
type Handler<Name extends EventName> = (event: { event: Name; id: number; payload: NativeEvents[Name] }) => void;
type Unlisten = () => void;

// Solo se describe la parte del objeto global que usa este módulo. En navegador y pruebas puede faltar.
type DownloadEvent =
  | { event: 'Started'; data: { contentLength?: number } }
  | { event: 'Progress'; data: { chunkLength: number } }
  | { event: 'Finished' };

interface AppUpdate {
  version: string;
  date?: string;
  body?: string;
  downloadAndInstall(onEvent?: (event: DownloadEvent) => void): Promise<void>;
}

interface TauriBridge {
  app?: { getVersion(): Promise<string> };
  updater?: { check(): Promise<AppUpdate | null> };
  core?: {
    invoke<Name extends CommandName>(name: Name, args: object): Promise<TauriCommands[Name]['result']>;
  };
  event?: {
    listen<Name extends EventName>(name: Name, handler: Handler<Name>): Promise<Unlisten>;
  };
}

export function getTauri(): TauriBridge | undefined {
  const host: Window & { __TAURI__?: TauriBridge } = globalThis.window;
  return host?.__TAURI__;
}

// Tauri rechaza la promesa con el error de Rust. Conservarlo permite distinguir una cancelación.
export async function invoke<Name extends CommandName>(
  cmd: Name,
  ...[args]: Arguments<TauriCommands[Name]['args']>
): Promise<TauriCommands[Name]['result']> {
  const core = getTauri()?.core;
  if (typeof core?.invoke !== 'function') {
    throw new Error(`[Tauri IPC] Comando '${cmd}' no disponible en este entorno.`);
  }
  return core.invoke(cmd, args ?? {});
}

export async function listen<Name extends EventName>(name: Name, handler: Handler<Name>): Promise<Unlisten> {
  const event = getTauri()?.event;
  if (typeof event?.listen !== 'function') return () => {};
  return event.listen(name, handler);
}

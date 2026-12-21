import { listen, type NativeEvents } from '../ipc.ts';

export function checkedFileBytes(bytes: number[]) {
  if (!Array.isArray(bytes)) throw new Error('Respuesta de archivo inválida.');
  // Uint8Array convierte cadenas y trunca números si no se comprueban antes.
  const result = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) throw new Error('Byte de archivo inválido.');
    result[i] = byte;
  }
  return result;
}

interface DropHandlers {
  onFile: (file: File) => void;
  onPaths: (paths: string[]) => void;
}

type DragPosition = NativeEvents['tauri://drag-over']['position'];

function isDropTarget(element: HTMLElement, position?: DragPosition): boolean {
  if (element.getClientRects().length === 0) return false;
  if (!position) return true;
  const scale = window.devicePixelRatio || 1;
  const x = position.x / scale;
  const y = position.y / scale;
  const rect = element.getBoundingClientRect();
  return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
}

export async function setupFileDropzone(element: HTMLElement | null, { onFile, onPaths }: DropHandlers): Promise<void> {
  if (!element) return;
  for (const eventName of ['dragenter', 'dragover']) {
    element.addEventListener(eventName, event => {
      event.preventDefault();
      event.stopPropagation();
      element.classList.add('drag-over');
    });
  }
  element.addEventListener('dragleave', () => element.classList.remove('drag-over'));
  element.addEventListener('drop', event => {
    event.preventDefault();
    event.stopPropagation();
    element.classList.remove('drag-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) return onFile(file);
  });

  try {
    const hover = (event: { payload: NativeEvents['tauri://drag-over'] }) => {
      if (isDropTarget(element, event.payload?.position)) element.classList.add('drag-over');
      else element.classList.remove('drag-over');
    };
    await listen('tauri://drag-enter', hover);
    await listen('tauri://drag-over', hover);
    await listen('tauri://drag-leave', () => element.classList.remove('drag-over'));
    await listen('tauri://drag-drop', async event => {
      element.classList.remove('drag-over');
      if (!isDropTarget(element, event.payload?.position)) return;
      const paths = event.payload?.paths;
      if (!Array.isArray(paths) || !paths.length || !paths.every(path => typeof path === 'string' && path.length))
        return;
      await onPaths(paths);
    });
  } catch (error) {
    console.warn('No se pudieron registrar eventos nativos de arrastre:', error);
  }
}

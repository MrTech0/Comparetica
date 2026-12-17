export const PDF_LOGO_MAX_SIDE = 512;
export const SVG_LOGO_FORMAT_ERROR =
  'Formato de logotipo no admitido. Solo se permiten archivos .svg. El archivo se ha retirado del campo.';

export function isSvgLogoFile(file: Pick<File, 'name'> | null | undefined) {
  return file?.name?.toLowerCase().endsWith('.svg') ?? false;
}

// SVG is decoded once, when attached. Persist only this bounded, transparent PNG.
export async function optimizeSvgLogo(file: File) {
  if (!isSvgLogoFile(file)) throw new Error(SVG_LOGO_FORMAT_ERROR);
  const imageFile = new Blob([file], { type: 'image/svg+xml' });
  const objectUrl = URL.createObjectURL(imageFile);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () =>
        reject(
          new Error('No se puede leer el SVG. Adjunta un archivo SVG válido. El archivo se ha retirado del campo.'),
        );
      image.src = objectUrl;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!(width > 0 && height > 0))
      throw new Error('El SVG no tiene dimensiones válidas. El archivo se ha retirado del campo.');
    const scale = Math.min(1, PDF_LOGO_MAX_SIDE / width, PDF_LOGO_MAX_SIDE / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se puede preparar la imagen del logotipo.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUri = canvas.toDataURL('image/png');
    const resized = Math.max(width, height) > PDF_LOGO_MAX_SIDE;
    const message = resized
      ? `El SVG de ${width} × ${height} px supera ${PDF_LOGO_MAX_SIDE} px. Se ha convertido a PNG de ${canvas.width} × ${canvas.height} px para mantener ligero el PDF. Al guardar, solo se conservará el PNG optimizado.`
      : 'SVG convertido a PNG para el PDF. Al guardar, solo se conservará el PNG optimizado.';
    return { dataUri, base64Data: dataUri.split(',')[1], extension: 'png', message, resized };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// Shared by Settings and the welcome wizard. Pending native reads and image
// decodes are versioned so a replaced/cleared selection cannot be saved later.
type Logo = Awaited<ReturnType<typeof optimizeSvgLogo>>;
interface Selection {
  file: File | null | undefined;
  reading: boolean;
  failed: boolean;
  promise: Promise<Logo | null> | null;
}
export function createLogoSelection(
  input: HTMLInputElement | null,
  notify: (message: string, type: 'warning' | 'info' | 'error') => void,
) {
  let current: Selection | null = null;
  const clear = () => {
    current = null;
    if (input) input.value = '';
  };
  const validate = (file?: Pick<File, 'name'> | null) => {
    if (!file || isSvgLogoFile(file)) return true;
    clear();
    notify(SVG_LOGO_FORMAT_ERROR, 'error');
    return false;
  };
  const select = (source: File | Promise<File | null> | null | undefined = input?.files?.[0], replaceInput = false) => {
    const initial = source instanceof Promise ? null : source;
    const record: Selection = {
      file: replaceInput ? null : initial,
      reading: replaceInput,
      failed: false,
      promise: null,
    };
    current = record;
    if (replaceInput && input) input.value = '';
    // Validate picker/drop names synchronously so invalid files disappear at once.
    if (!replaceInput && !validate(initial)) return Promise.resolve(null);
    record.promise = (async () => {
      try {
        const file = await source;
        if (current !== record) return null;
        record.reading = false;
        record.file = file;
        if (!validate(file) || !file) return null;
        if (replaceInput && input) {
          const transfer = new DataTransfer();
          transfer.items.add(file);
          input.files = transfer.files;
        }
        const logo = await optimizeSvgLogo(file);
        if (current !== record) return null;
        notify(logo.message, logo.resized ? 'warning' : 'info');
        return logo;
      } catch (error) {
        if (current === record) {
          record.failed = true;
          record.reading = false;
          if (input) input.value = '';
          notify(
            error instanceof Error && error.message
              ? error.message
              : 'Error al preparar el SVG. El archivo se ha retirado del campo.',
            'error',
          );
        }
        return null;
      }
    })();
    return record.promise;
  };
  const ready = async () => {
    for (;;) {
      if (current && !current.reading && input?.files?.[0] !== current.file) current = null;
      if (!current) {
        const file = input?.files?.[0];
        if (!validate(file)) return { ok: false, logo: null };
        if (!file) return { ok: true, logo: null };
        select(file);
      }
      const record = current;
      if (!record) return { ok: false, logo: null };
      const logo = await record.promise;
      if (current !== record) continue;
      return { ok: !record.failed && (!record.file || !!logo), logo };
    }
  };
  return { select, ready, validate, clear };
}

export function pngSize(dataUri: string | null) {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:image/png;base64,')) return null;
  try {
    const header = atob(dataUri.split(',')[1].slice(0, 44));
    if (!header.startsWith('\x89PNG\r\n\x1a\n') || header.slice(12, 16) !== 'IHDR') return null;
    const dimension = (offset: number) =>
      header.charCodeAt(offset) * 16777216 +
      (header.charCodeAt(offset + 1) << 16) +
      (header.charCodeAt(offset + 2) << 8) +
      header.charCodeAt(offset + 3);
    const width = dimension(16),
      height = dimension(20);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

import type { jsPDF } from 'jspdf';
import { PDF_LOGO_MAX_SIDE, pngSize } from '../utils/logo.ts';

// Solo la última conversión por documento. El PNG optimizado nunca se vuelve a codificar.
const cache = new WeakMap<Document, { source: string | null; png: Promise<string> }>();
export function loadAndConvertLogo(source: string | null): Promise<string> {
  const size = pngSize(source);
  if (source && size && Math.max(size.width, size.height) <= PDF_LOGO_MAX_SIDE) return Promise.resolve(source);
  const last = cache.get(document);
  if (last && last.source === source) return last.png;
  const png = rasterize(source);
  cache.set(document, { source, png });
  return png;
}

async function rasterize(source: string | null) {
  if (!source) return getDefaultLogoAsPng();
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Logotipo ilegible'));
      img.src = source;
    });
    const canvas = document.createElement('canvas');
    const width = img.naturalWidth || 200,
      height = img.naturalHeight || 200;
    const scale = Math.min(1, PDF_LOGO_MAX_SIDE / width, PDF_LOGO_MAX_SIDE / height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No hay lienzo disponible.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return getDefaultLogoAsPng();
  }
}

export async function drawLogo(doc: jsPDF, source: string | null, x: number, y: number) {
  if (typeof document === 'undefined') return;
  function draw(png: string) {
    const { width, height } = pngSize(png) ?? { width: 1, height: 1 };
    const ratio = 20 / Math.max(width, height);
    const w = width * ratio,
      h = height * ratio;
    doc.addImage(png, 'PNG', x + (20 - w) / 2, y + (20 - h) / 2, w, h, undefined, 'FAST');
  }
  try {
    draw(await loadAndConvertLogo(source));
  } catch (error) {
    console.warn('Se usará el logotipo predeterminado.', error);
    draw(getDefaultLogoAsPng());
  }
}

function getDefaultLogoAsPng() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (!ctx) throw new Error('No se pudo dibujar el logotipo de reserva.');
  ctx.clearRect(0, 0, 128, 128);

  // Dibujar círculo bombilla (amarillo suave)
  ctx.beginPath();
  ctx.arc(64, 52, 32, 0, Math.PI * 2);
  ctx.fillStyle = '#FFEB3B';
  ctx.fill();

  // Dibujar base (gris)
  ctx.beginPath();
  ctx.rect(52, 78, 24, 16);
  ctx.fillStyle = '#9E9E9E';
  ctx.fill();

  // Roscas
  ctx.fillStyle = '#757575';
  ctx.beginPath();
  ctx.rect(52, 83, 24, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.rect(52, 89, 24, 3);
  ctx.fill();

  // Filamento (naranja)
  ctx.beginPath();
  ctx.moveTo(56, 73);
  ctx.lineTo(60, 52);
  ctx.lineTo(68, 52);
  ctx.lineTo(72, 73);
  ctx.strokeStyle = '#FF9800';
  ctx.lineWidth = 3;
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

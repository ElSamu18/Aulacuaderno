import type { PageAnnotation } from '../types';

export interface CompressedBlobResult {
  previewUrl: string;
  blob: Blob;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('No se pudo generar la imagen JPEG.'));
            return;
          }
          resolve(blob);
        },
        'image/jpeg',
        quality
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        reject(
          new Error(
            'El navegador bloqueó la exportación de la imagen en el lienzo por políticas CORS (Tainted Canvas).'
          )
        );
        return;
      }
      reject(error);
    }
  });
}

/**
 * Carga una imagen estableciendo SIEMPRE crossOrigin="anonymous" antes de asignar src
 * para permitir su edición y exportación en <canvas> sin errores de Tainted Canvas.
 */
export function loadImageForCanvas(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (src.startsWith('http')) {
        reject(
          new Error(
            'No se pudo cargar la foto desde Supabase Storage para editarla en el lienzo. Verifica tu conexión o el acceso público del bucket.'
          )
        );
      } else {
        reject(new Error('No se pudo cargar la imagen seleccionada.'));
      }
    };
    img.src = src;
  });
}

/**
 * Redimensiona una foto en un <canvas> oculto a máximo 1000 px en su lado mayor
 * y la comprime en JPEG (~0.72) devolviendo un Blob listo para subir a Supabase Storage.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1000,
  quality = 0.72
): Promise<CompressedBlobResult> {
  const originalBytes = file.size;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageForCanvas(objectUrl);
    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;

    if (targetW > maxDimension || targetH > maxDimension) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH / targetW) * maxDimension);
        targetW = maxDimension;
      } else {
        targetW = Math.round((targetW / targetH) * maxDimension);
        targetH = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de compresión.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await canvasToJpegBlob(canvas, quality);
    const previewUrl = URL.createObjectURL(blob);

    return {
      previewUrl,
      blob,
      originalBytes,
      compressedBytes: blob.size,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface LogoBlobResult {
  previewUrl: string;
  blob: Blob;
  contentType: 'image/webp' | 'image/png' | 'image/jpeg';
  ext: 'webp' | 'png' | 'jpg';
  width: number;
  height: number;
  compressedBytes: number;
}

function canvasToBlobWithType(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg',
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Redimensiona y comprime el logo institucional en un <canvas> (máx. 400x400 px)
 * conservando transparencia en PNG/WebP.
 */
export async function compressLogoFile(
  file: File,
  maxDimension = 400
): Promise<LogoBlobResult> {
  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (file.type && !validTypes.includes(file.type) && !file.type.startsWith('image/')) {
    throw new Error('Selecciona una imagen PNG, JPG o WebP válida.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageForCanvas(objectUrl);
    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;

    if (targetW > maxDimension || targetH > maxDimension) {
      if (targetW >= targetH) {
        targetH = Math.max(1, Math.round((targetH / targetW) * maxDimension));
        targetW = maxDimension;
      } else {
        targetW = Math.max(1, Math.round((targetW / targetH) * maxDimension));
        targetH = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo para el logo.');
    }

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToBlobWithType(canvas, 'image/webp', 0.85);
    let contentType: LogoBlobResult['contentType'] = 'image/webp';
    let ext: LogoBlobResult['ext'] = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      if (file.type === 'image/png') {
        blob = await canvasToBlobWithType(canvas, 'image/png');
        contentType = 'image/png';
        ext = 'png';
      } else {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        blob = await canvasToBlobWithType(canvas, 'image/jpeg', 0.85);
        contentType = 'image/jpeg';
        ext = 'jpg';
      }
    }

    if (!blob) {
      throw new Error('No se pudo procesar el logo seleccionado.');
    }

    return {
      previewUrl: URL.createObjectURL(blob),
      blob,
      contentType,
      ext,
      width: targetW,
      height: targetH,
      compressedBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Rota una imagen local (ObjectURL/Blob) 90° en sentido horario antes de subirla.
 */
export async function rotatePreviewImage90(
  previewUrl: string,
  quality = 0.76
): Promise<{
  previewUrl: string;
  blob: Blob;
  width: number;
  height: number;
  compressedBytes: number;
}> {
  const img = await loadImageForCanvas(previewUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo rotar la imagen.');
  }

  ctx.translate(h / 2, w / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -w / 2, -h / 2);

  const blob = await canvasToJpegBlob(canvas, quality);
  const nextUrl = URL.createObjectURL(blob);

  return {
    previewUrl: nextUrl,
    blob,
    width: h,
    height: w,
    compressedBytes: blob.size,
  };
}

export function drawAnnotationsOnContext(
  ctx: CanvasRenderingContext2D,
  annotations: PageAnnotation[],
  canvasWidth: number,
  canvasHeight: number
): void {
  const scaleFactor = canvasWidth / 1000;

  for (const item of annotations) {
    if (item.kind === 'stroke') {
      if (item.points.length === 0) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(2, item.width * scaleFactor);
      if (item.tool === 'highlighter') {
        ctx.globalAlpha = 0.36;
      }

      ctx.beginPath();
      const first = item.points[0];
      ctx.moveTo(first.x * canvasWidth, first.y * canvasHeight);
      if (item.points.length === 1) {
        ctx.lineTo(first.x * canvasWidth + 0.5, first.y * canvasHeight + 0.5);
      } else {
        for (let i = 1; i < item.points.length; i++) {
          const p = item.points[i];
          ctx.lineTo(p.x * canvasWidth, p.y * canvasHeight);
        }
      }
      ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'stamp') {
      const cx = item.x * canvasWidth;
      const cy = item.y * canvasHeight;
      const radius = Math.max(16, 22 * scaleFactor);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle =
        item.symbol === 'check'
          ? 'rgba(5, 150, 105, 0.14)'
          : 'rgba(220, 38, 38, 0.14)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, 2.5 * scaleFactor);
      ctx.strokeStyle = item.symbol === 'check' ? '#059669' : '#dc2626';
      ctx.stroke();

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, 4 * scaleFactor);
      ctx.beginPath();
      if (item.symbol === 'check') {
        ctx.moveTo(cx - radius * 0.45, cy + radius * 0.05);
        ctx.lineTo(cx - radius * 0.1, cy + radius * 0.42);
        ctx.lineTo(cx + radius * 0.5, cy - radius * 0.35);
      } else {
        ctx.moveTo(cx - radius * 0.38, cy - radius * 0.38);
        ctx.lineTo(cx + radius * 0.38, cy + radius * 0.38);
        ctx.moveTo(cx + radius * 0.38, cy - radius * 0.38);
        ctx.lineTo(cx - radius * 0.38, cy + radius * 0.38);
      }
      ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'text') {
      const fontSize = Math.max(13, Math.round(18 * scaleFactor));
      const padX = Math.max(8, 12 * scaleFactor);
      const padY = Math.max(5, 8 * scaleFactor);
      ctx.save();
      ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;

      const textMetrics = ctx.measureText(item.text);
      const boxW = Math.min(canvasWidth * 0.75, textMetrics.width + padX * 2);
      const boxH = fontSize + padY * 2;

      let bx = item.x * canvasWidth;
      let by = item.y * canvasHeight;
      if (bx + boxW > canvasWidth - 8) bx = Math.max(8, canvasWidth - boxW - 8);
      if (by + boxH > canvasHeight - 8) by = Math.max(8, canvasHeight - boxH - 8);

      const r = Math.max(6, 8 * scaleFactor);
      ctx.fillStyle = '#fef2f2';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);

      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, r);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#991b1b';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.text, bx + padX, by + boxH / 2, boxW - padX * 2);
      ctx.restore();
    }
  }
}

export function drawRotatedBaseImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270
): { width: number; height: number } {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const swap = rotation === 90 || rotation === 270;
  const targetW = swap ? natH : natW;
  const targetH = swap ? natW : natH;

  if (ctx.canvas.width !== targetW || ctx.canvas.height !== targetH) {
    ctx.canvas.width = targetW;
    ctx.canvas.height = targetH;
  }

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  ctx.restore();

  return { width: targetW, height: targetH };
}

/**
 * Combina la foto remota (vía CORS) + rotación + marcas en un Blob JPEG listo para subir.
 */
export async function bakeCorrectedPageBlob(
  sourceUrl: string,
  rotation: 0 | 90 | 180 | 270,
  annotations: PageAnnotation[],
  quality = 0.78
): Promise<Blob> {
  const img = await loadImageForCanvas(sourceUrl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de exportación.');
  }

  const { width, height } = drawRotatedBaseImage(ctx, img, rotation);
  drawAnnotationsOnContext(ctx, annotations, width, height);
  return canvasToJpegBlob(canvas, quality);
}

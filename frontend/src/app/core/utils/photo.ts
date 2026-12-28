/** The server refuses anything larger (backend/internal/service/storage_photo.go). */
export const MAX_PHOTO_SIDE = 1600;
const TARGET_BYTES = 300_000;
const QUALITIES = [0.8, 0.65, 0.5, 0.35];

export const PHOTO_UNREADABLE =
  'Не удалось открыть этот файл. Выберите фото в формате JPG или PNG. Фото с iPhone (HEIC) сначала сохраните как JPG.';

/** Width and height that fit MAX_PHOTO_SIDE; a small photo is not enlarged. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Redraws the chosen photo as a JPEG of about 300 KB, turned the right way up. Only pixels are
 * copied, so the place and time stored in the original file don't leave the device.
 * Rejects when the browser can't open the file.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    Object.assign(canvas, fitPhoto(image.naturalWidth, image.naturalHeight));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    let photo: Blob | null = null;
    for (const quality of QUALITIES) {
      photo = await toJpeg(canvas, quality);
      if (photo && photo.size <= TARGET_BYTES) break;
    }
    if (!photo) throw new Error('canvas.toBlob returned nothing');
    return photo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

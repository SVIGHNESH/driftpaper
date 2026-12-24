import { maskSize, type Size } from './mask';

export const MAX_SIDE = 3840;

/** A still, normalised once: upright, even dimensions, at most 4K on its long side. */
export interface Picture {
  name: string;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Size every mask of this picture has. */
  maskSize: Size;
  /** RGBA at mask size, for the wand and for sampling colours. */
  pixels: Uint8ClampedArray;
  mime: 'image/jpeg' | 'image/png';
}

function context(width: number, height: number, read = false): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: read });
  if (!ctx) throw new Error('Not enough memory to open this picture.');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

export async function decode(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export async function loadPicture(source: Blob, name: string): Promise<Picture> {
  const url = URL.createObjectURL(source);
  try {
    const img = await decode(url).catch(() => {
      throw new Error(`${name} is not a picture Driftpaper can read. Try a JPEG, PNG or WebP.`);
    });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    // H.264 stores colour at half size, so both sides must be even.
    const width = Math.max(2, Math.round((img.naturalWidth * k) / 2) * 2);
    const height = Math.max(2, Math.round((img.naturalHeight * k) / 2) * 2);
    const ctx = context(width, height);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const small = maskSize({ width, height });
    const sctx = context(small.width, small.height, true);
    sctx.drawImage(ctx.canvas, 0, 0, small.width, small.height);
    return {
      name: name.replace(/\.[^.]+$/, '') || 'picture',
      canvas: ctx.canvas,
      width,
      height,
      maskSize: small,
      pixels: sctx.getImageData(0, 0, small.width, small.height).data,
      mime: source.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A mask as a greyscale PNG data URL. */
export function maskToUrl(mask: Uint8Array, size: Size): string {
  const ctx = context(size.width, size.height);
  const image = ctx.createImageData(size.width, size.height);
  for (let i = 0, o = 0; i < mask.length; i++, o += 4) {
    image.data[o] = image.data[o + 1] = image.data[o + 2] = mask[i];
    image.data[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return ctx.canvas.toDataURL('image/png');
}

export async function maskFromUrl(url: string, size: Size): Promise<Uint8Array> {
  const ctx = context(size.width, size.height, true);
  ctx.drawImage(await decode(url), 0, 0, size.width, size.height);
  const { data } = ctx.getImageData(0, 0, size.width, size.height);
  const mask = new Uint8Array(size.width * size.height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4] > 127 ? 255 : 0;
  return mask;
}

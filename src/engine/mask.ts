// Selections. A mask is one byte per pixel, 0 or 255, row 0 at the top.
// Tools edit that hard mask; soften() derives the smooth one the shader reads.

import type { Region } from './effects';

export interface Size {
  width: number;
  height: number;
}

export const MASK_LONG_SIDE = 1280;

export function maskSize(picture: Size): Size {
  const k = Math.min(1, MASK_LONG_SIDE / Math.max(picture.width, picture.height));
  return { width: Math.max(1, Math.round(picture.width * k)), height: Math.max(1, Math.round(picture.height * k)) };
}

/** Paints a round-ended stroke segment. */
export function stroke(mask: Uint8Array, size: Size, x0: number, y0: number, x1: number, y1: number, radius: number, value: number) {
  const { width, height } = size;
  const r = Math.max(0.5, radius);
  const left = Math.max(0, Math.floor(Math.min(x0, x1) - r));
  const right = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + r));
  const top = Math.max(0, Math.floor(Math.min(y0, y1) - r));
  const bottom = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + r));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const px = x + 0.5 - x0;
      const py = y + 0.5 - y0;
      const t = len2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / len2)) : 0;
      const ex = px - t * dx;
      const ey = py - t * dy;
      if (ex * ex + ey * ey <= r * r) mask[y * width + x] = value;
    }
  }
}

/** Fills a closed outline given as [x, y] points, even-odd rule. */
export function fillOutline(mask: Uint8Array, size: Size, points: readonly [number, number][], value: number) {
  if (points.length < 3) return;
  const { width, height } = size;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [, y] of points) {
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const from = Math.max(0, Math.floor(top));
  const to = Math.min(height - 1, Math.ceil(bottom));
  for (let y = from; y <= to; y++) {
    const cy = y + 0.5;
    const cuts: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[j];
      const [bx, by] = points[i];
      if (ay <= cy !== by <= cy) cuts.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      const start = Math.max(0, Math.ceil(cuts[c] - 0.5));
      const end = Math.min(width - 1, Math.floor(cuts[c + 1] - 0.5));
      for (let x = start; x <= end; x++) mask[y * width + x] = value;
    }
  }
}

/**
 * Selects the connected area of similar colour around a point. Small islands
 * enclosed by it (eyes in a face, stars in a sky) are taken along.
 * `pixels` is RGBA at mask size, `tolerance` is 0..1.
 */
export function floodSelect(pixels: Uint8ClampedArray, size: Size, x: number, y: number, tolerance: number): Uint8Array {
  const { width, height } = size;
  const out = new Uint8Array(width * height);
  const sx = Math.min(width - 1, Math.max(0, Math.floor(x)));
  const sy = Math.min(height - 1, Math.max(0, Math.floor(y)));
  const seed = (sy * width + sx) * 4;
  const [r, g, b] = [pixels[seed], pixels[seed + 1], pixels[seed + 2]];
  const limit = (4 + tolerance * 200) ** 2;
  const similar = (i: number) => {
    const dr = pixels[i * 4] - r;
    const dg = pixels[i * 4 + 1] - g;
    const db = pixels[i * 4 + 2] - b;
    return dr * dr + dg * dg + db * db <= limit;
  };
  const area = spread(size, sy * width + sx, out, 255, similar);

  // Everything not selected that cannot reach the picture's border is a hole.
  const seen = new Uint8Array(out);
  const open = (i: number) => seen[i] === 0;
  for (let i = 0; i < width; i++) {
    for (const start of [i, (height - 1) * width + i]) if (open(start)) spread(size, start, seen, 1, open);
  }
  for (let i = 0; i < height; i++) {
    for (const start of [i * width, i * width + width - 1]) if (open(start)) spread(size, start, seen, 1, open);
  }
  for (let i = 0; i < seen.length; i++) {
    if (!open(i)) continue;
    const hole = spread(size, i, seen, 2, open);
    if (hole <= area * 0.15) spread(size, i, out, 255, (k) => out[k] === 0);
  }
  return out;
}

/** 4-connected fill. `accept` must turn false for a pixel once it is written. */
function spread(size: Size, start: number, into: Uint8Array, value: number, accept: (i: number) => boolean): number {
  const { width, height } = size;
  const stack = [start];
  let count = 0;
  while (stack.length) {
    const i = stack.pop()!;
    if (into[i] === value || !accept(i)) continue;
    into[i] = value;
    count++;
    const x = i % width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (i >= width) stack.push(i - width);
    if (i < width * (height - 1)) stack.push(i + width);
  }
  return count;
}

const FAR = 1e9;

/** Distance in pixels to the nearest pixel where `mask` is set (or unset). Exact, linear time. */
function distance(mask: Uint8Array, { width, height }: Size, toSet: boolean): Float32Array {
  const d = new Float32Array(width * height);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] > 127 === toSet ? 0 : FAR;
  const n = Math.max(width, height);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  // Lower envelope of parabolas (Felzenszwalb and Huttenlocher), one axis at a time.
  const pass = (start: number, step: number, count: number) => {
    for (let i = 0; i < count; i++) f[i] = d[start + i * step];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let i = 1; i < count; i++) {
      let s = (f[i] + i * i - (f[v[k]] + v[k] * v[k])) / (2 * (i - v[k]));
      while (s <= z[k]) {
        k--;
        s = (f[i] + i * i - (f[v[k]] + v[k] * v[k])) / (2 * (i - v[k]));
      }
      k++;
      v[k] = i;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let i = 0; i < count; i++) {
      while (z[k + 1] < i) k++;
      const dx = i - v[k];
      d[start + i * step] = dx * dx + f[v[k]];
    }
  };
  for (let x = 0; x < width; x++) pass(x, width, height);
  for (let y = 0; y < height; y++) pass(y * width, 1, width);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  return d;
}

/**
 * Turns a hard mask into the smooth one the shader multiplies motion by.
 * `inside` ramps up from the edge inward, so nothing outside the selection
 * moves. `outside` keeps the selection solid and ramps down around it.
 */
export function soften(mask: Uint8Array, size: Size, edge: 'inside' | 'outside', width: number): Uint8Array {
  if (width < 0.75) return new Uint8Array(mask);
  const out = new Uint8Array(mask.length);
  const d = distance(mask, size, edge === 'outside');
  for (let i = 0; i < d.length; i++) {
    const t = Math.min(1, d[i] / width);
    const s = t * t * (3 - 2 * t);
    out[i] = Math.round(255 * (edge === 'inside' ? s : 1 - s));
  }
  return out;
}

export function isEmpty(mask: Uint8Array): boolean {
  return !mask.some((v) => v > 127);
}

/** Measures a selection. `pixels` is RGBA at mask size. */
export function measure(mask: Uint8Array, size: Size, pixels: Uint8ClampedArray): Region {
  const { width, height } = size;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  const rim: [number[], number[], number[]] = [[], [], []];
  const reach = 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (mask[i] <= 127) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      for (const [ox, oy] of [[-reach, 0], [reach, 0], [0, -reach], [0, reach]]) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (mask[n] > 127) continue;
        for (let c = 0; c < 3; c++) rim[c].push(pixels[n * 4 + c]);
      }
    }
  }
  if (right < 0) return { centre: [width / height / 2, 0.5], radius: 0, top: 0, bottom: 0, rim: [0, 0, 0] };
  const middle = (values: number[]) => (values.length ? values.sort((a, b) => a - b)[values.length >> 1] / 255 : 0);
  return {
    centre: [(left + right + 1) / 2 / height, (top + bottom + 1) / 2 / height],
    radius: Math.hypot(right + 1 - left, bottom + 1 - top) / 2 / height,
    top: top / height,
    bottom: (bottom + 1) / height,
    rim: [middle(rim[0]), middle(rim[1]), middle(rim[2])],
  };
}

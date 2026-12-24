import type { Renderer } from './renderer';
import type { Baked } from './project';
import type { Size } from './mask';

/** Scales to a long side, keeping both sides even. Never enlarges. */
export function outputSize(picture: Size, longSide: number): Size {
  const k = Math.min(1, longSide / Math.max(picture.width, picture.height));
  return {
    width: Math.max(2, Math.round((picture.width * k) / 2) * 2),
    height: Math.max(2, Math.round((picture.height * k) / 2) * 2),
  };
}

/** Phases of a loop's frames. The last one stops a step short of 1, which is frame 0 again. */
export function framePhases(seconds: number, fps: number): number[] {
  const count = Math.round(seconds * fps);
  return Array.from({ length: count }, (_, i) => i / count);
}

/** Renders every frame in order, handing each to `write` and waiting for it. */
export async function renderLoop(
  renderer: Renderer,
  baked: Baked,
  size: Size,
  phases: readonly number[],
  write: (frame: Uint8Array) => Promise<unknown>,
  progress: (done: number) => void,
  signal: AbortSignal,
) {
  const frame = new Uint8Array(size.width * size.height * 4);
  try {
    for (let i = 0; i < phases.length; i++) {
      signal.throwIfAborted();
      renderer.readFrame(size, baked.motions, phases[i], frame);
      await write(frame);
      progress((i + 1) / phases.length);
    }
  } finally {
    renderer.releaseTarget();
  }
}

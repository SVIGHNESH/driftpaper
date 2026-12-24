import { describe, expect, it } from 'vitest';
import { EFFECTS, featherWidth, toMotion, type Region } from '../src/engine/effects';
import { framePhases, outputSize } from '../src/engine/export';
import { fillOutline, floodSelect, isEmpty, maskSize, measure, soften, stroke } from '../src/engine/mask';

const size = { width: 60, height: 40 };
const blank = () => new Uint8Array(size.width * size.height);
const at = (m: Uint8Array, x: number, y: number) => m[y * size.width + x];

function paint(color: (x: number, y: number) => number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(size.width * size.height * 4);
  for (let i = 0; i < px.length / 4; i++) px.fill(color(i % size.width, Math.floor(i / size.width)), i * 4, i * 4 + 4);
  return px;
}

describe('loop timing', () => {
  it('spaces frames evenly and stops one step short of the start', () => {
    const phases = framePhases(8, 24);
    expect(phases).toHaveLength(192);
    expect(phases[0]).toBe(0);
    expect(phases.at(-1)! + 1 / 192).toBeCloseTo(1, 12);
  });

  it('gives every effect whole cycles by default', () => {
    for (const e of EFFECTS) expect(Number.isInteger(e.defaults.cycles)).toBe(true);
  });
});

describe('output size', () => {
  it('stays even, keeps shape and never enlarges', () => {
    expect(outputSize({ width: 3840, height: 2160 }, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize({ width: 1000, height: 666 }, 3840)).toEqual({ width: 1000, height: 666 });
    const odd = outputSize({ width: 3252, height: 2160 }, 1920);
    expect(odd.height % 2).toBe(0);
  });
});

describe('selections', () => {
  it('brush paints a round stroke and erases it again', () => {
    const m = blank();
    stroke(m, size, 10, 20, 40, 20, 5, 255);
    expect(at(m, 25, 20)).toBe(255);
    expect(at(m, 25, 27)).toBe(0);
    stroke(m, size, 10, 20, 40, 20, 6, 0);
    expect(isEmpty(m)).toBe(true);
  });

  it('brush ignores the part that leaves the picture', () => {
    const m = blank();
    stroke(m, size, -30, -30, 2, 2, 4, 255);
    expect(at(m, 0, 0)).toBe(255);
    expect(at(m, 59, 0)).toBe(0);
  });

  it('lasso fills its inside only', () => {
    const m = blank();
    fillOutline(m, size, [[10, 10], [30, 10], [30, 30], [10, 30]], 255);
    expect(m.reduce((n, v) => n + (v ? 1 : 0), 0)).toBe(400);
  });

  it('wand takes a connected area and the small islands in it', () => {
    // A bright square with a dark speck, plus a second bright square out of reach.
    const px = paint((x, y) => {
      if (x === 15 && y === 15) return 0;
      if (x >= 5 && x < 25 && y >= 5 && y < 25) return 200;
      return x >= 40 && y < 20 ? 200 : 20;
    });
    const m = floodSelect(px, size, 7, 7, 0.1);
    expect(at(m, 7, 7)).toBe(255);
    expect(at(m, 15, 15)).toBe(255);
    expect(at(m, 50, 10)).toBe(0);
    expect(at(m, 30, 30)).toBe(0);
  });

  it('wand does not swallow a large enclosed area', () => {
    const px = paint((x, y) => (x >= 10 && x < 50 && y >= 8 && y < 32 ? 200 : 20));
    const m = floodSelect(px, size, 0, 0, 0.1);
    expect(at(m, 30, 20)).toBe(0);
  });

  it('soft edges stay on their own side', () => {
    const m = blank();
    fillOutline(m, size, [[20, 10], [40, 10], [40, 30], [20, 30]], 255);
    const inside = soften(m, size, 'inside', 6);
    const outside = soften(m, size, 'outside', 6);
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) expect(inside[i]).toBe(0);
      else expect(outside[i]).toBe(255);
    }
    expect(at(inside, 20, 20)).toBeLessThan(at(inside, 23, 20));
    expect(at(inside, 30, 20)).toBe(255);
    expect(at(outside, 18, 20)).toBeGreaterThan(at(outside, 15, 20));
    expect(at(outside, 5, 20)).toBe(0);
  });

  it('measures bounds and the colour around a selection', () => {
    const m = blank();
    fillOutline(m, size, [[20, 10], [40, 10], [40, 30], [20, 30]], 255);
    const r = measure(m, size, paint((x, y) => (x >= 20 && x < 40 && y >= 10 && y < 30 ? 255 : 51)));
    expect(r.top).toBeCloseTo(10 / 40);
    expect(r.bottom).toBeCloseTo(30 / 40);
    expect(r.centre[0]).toBeCloseTo(30 / 40);
    expect(r.rim[0]).toBeCloseTo(0.2);
  });

  it('masks never exceed the working size', () => {
    expect(maskSize({ width: 3840, height: 2160 })).toEqual({ width: 1280, height: 720 });
    expect(maskSize({ width: 640, height: 480 })).toEqual({ width: 640, height: 480 });
  });
});

describe('motion', () => {
  const region: Region = { centre: [0.8, 0.5], radius: 0.4, top: 0.2, bottom: 0.8, rim: [0, 0, 0] };

  it('never lets a moving edge fold over itself', () => {
    // smoothstep is steepest at 1.5 / width, so travel x 1.5 / width must stay below 1.
    for (const e of EFFECTS.filter((x) => x.edge === 'outside')) {
      for (const amount of [0, 0.5, 1]) {
        const s = { ...e.defaults, amount, feather: 0 };
        const [amp] = toMotion(e.id, s, region, 8).motion;
        const travel = e.id === 'breathe' ? amp * region.radius : amp;
        expect((travel * 1.5) / Math.max(1e-9, featherWidth(e.id, s, region, 8))).toBeLessThan(1);
      }
    }
  });
});

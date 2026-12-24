// What each motion is, how its sliders map to the shader, and its curve on the sheet.

export const MAX_LAYERS = 8;

export type EffectId = 'flow' | 'sway' | 'ripple' | 'float' | 'breathe' | 'glow' | 'blink';

/** Slider positions, all 0..1 unless noted. */
export interface Settings {
  amount: number;
  /** Whole cycles per loop. Fractions would break the loop. */
  cycles: number;
  detail: number;
  /** Degrees, 0 = right, 90 = down. */
  angle: number;
  /** Softness of the selection edge. */
  feather: number;
  /** Where in its cycle the layer starts, 0..1. */
  offset: number;
  /** Eyelid colour, or null to pick it from around the selection. */
  lid: string | null;
}

export interface Effect {
  id: EffectId;
  /** Index the shader switches on. */
  kind: number;
  label: string;
  hint: string;
  /** Which side of the selection's edge the softness sits on. */
  edge: 'inside' | 'outside';
  directional: boolean;
  /** Name of the detail slider, or null when the effect has none. */
  detail: string | null;
  defaults: Settings;
  /** Curve drawn on the sheet: 0..1 for a position 0..1 within one cycle. */
  curve: (t: number) => number;
}

const sine = (t: number) => 0.5 + 0.5 * Math.sin(2 * Math.PI * t);
const base: Settings = { amount: 0.5, cycles: 1, detail: 0.4, angle: 0, feather: 0.25, offset: 0, lid: null };

export const EFFECTS: readonly Effect[] = [
  {
    id: 'flow', kind: 0, label: 'Flow', hint: 'Water, clouds, smoke: drifts one way without end',
    edge: 'inside', directional: true, detail: 'Turbulence',
    defaults: { ...base, amount: 0.4, cycles: 2 }, curve: (t) => t,
  },
  {
    id: 'sway', kind: 1, label: 'Sway', hint: 'Grass, trees, hair, cloth: bends back and forth',
    edge: 'outside', directional: true, detail: 'Variation',
    defaults: { ...base, amount: 0.4, cycles: 2 }, curve: sine,
  },
  {
    id: 'ripple', kind: 2, label: 'Ripple', hint: 'Water surfaces, heat haze: small crossing waves',
    edge: 'inside', directional: true, detail: 'Wave count',
    defaults: { ...base, amount: 0.5, cycles: 3, angle: 90 }, curve: sine,
  },
  {
    id: 'float', kind: 3, label: 'Float', hint: 'Moves the whole selection gently, like a boat or balloon',
    edge: 'outside', directional: true, detail: null,
    defaults: { ...base, amount: 0.3, angle: 270 }, curve: sine,
  },
  {
    id: 'breathe', kind: 4, label: 'Breathe', hint: 'Grows and shrinks around its centre',
    edge: 'outside', directional: false, detail: null,
    defaults: { ...base, amount: 0.3, cycles: 2 }, curve: sine,
  },
  {
    id: 'glow', kind: 5, label: 'Glow', hint: 'Stars, windows, neon: light rises and falls',
    edge: 'inside', directional: false, detail: 'Twinkle',
    defaults: { ...base, amount: 0.6, cycles: 3, detail: 0, feather: 0.1 }, curve: sine,
  },
  {
    id: 'blink', kind: 6, label: 'Blink', hint: 'Closes a lid over eyes. Suits flat, drawn art',
    edge: 'inside', directional: false, detail: null,
    defaults: { ...base, amount: 0.8, cycles: 2, feather: 0 },
    curve: (t) => Math.min(1, Math.max(0, 1.6 - Math.abs(t - 0.5) * 16)),
  },
];

const byId = new Map(EFFECTS.map((e) => [e.id, e]));

export function effect(id: EffectId): Effect {
  const found = byId.get(id);
  if (!found) throw new Error(`Unknown effect: ${id}`);
  return found;
}

/** Seconds a blink takes from open to open. */
const BLINK_SECONDS = 0.42;

/** Facts about a selection the shader needs, in p space (picture height = 1). */
export interface Region {
  centre: [number, number];
  /** Distance from the centre to the farthest corner of its bounds. */
  radius: number;
  top: number;
  bottom: number;
  /** Colour just outside the selection, 0..1. */
  rim: [number, number, number];
}

export interface Motion {
  kind: number;
  dir: [number, number];
  motion: [number, number, number, number];
  extra: [number, number, number, number];
  span: [number, number];
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toMotion(id: EffectId, s: Settings, region: Region, seconds: number): Motion {
  const e = effect(id);
  const rad = (s.angle * Math.PI) / 180;
  let amp = 0;
  let detail = 0;
  let extra: Motion['extra'] = [0, 0, 0, 0];
  let offset = s.offset;
  switch (id) {
    case 'flow':
      amp = 0.004 + 0.16 * s.amount ** 1.5;
      detail = s.detail * 2.4;
      break;
    case 'sway':
      amp = 0.035 * s.amount ** 1.5;
      detail = 1 + s.detail * 7;
      break;
    case 'ripple':
      // Tied to the wavelength so neighbouring waves never fold over each other.
      detail = 6 + s.detail * s.detail * 70;
      amp = (0.55 * s.amount) / (2 * Math.PI * detail);
      break;
    case 'float':
      amp = 0.08 * s.amount ** 1.5;
      break;
    case 'breathe':
      amp = 0.1 * s.amount ** 1.5;
      extra = [region.centre[0], region.centre[1], 0, 0];
      break;
    case 'glow':
      amp = s.amount;
      detail = s.detail * 24;
      break;
    case 'blink': {
      amp = s.amount;
      const lid = s.lid ? parseHex(s.lid) : region.rim;
      extra = [...lid, Math.min(0.5, (BLINK_SECONDS * s.cycles) / seconds / 2)];
      break;
    }
  }
  return {
    kind: e.kind,
    dir: [Math.cos(rad), Math.sin(rad)],
    motion: [amp, s.cycles, detail, offset],
    extra,
    span: [region.top, region.bottom],
  };
}

/**
 * Edge softness in p space. When a region moves, its edge must be softer than
 * the distance it travels or the picture folds over itself there.
 */
export function featherWidth(id: EffectId, s: Settings, region: Region, seconds: number): number {
  const chosen = 0.12 * s.feather * s.feather;
  if (effect(id).edge === 'inside') return chosen;
  const [amp] = toMotion(id, s, region, seconds).motion;
  const reach = id === 'breathe' ? amp * region.radius : amp;
  return Math.max(chosen, reach * 1.7);
}

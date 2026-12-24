// The .drift file: one JSON document holding the picture, the editable layers
// and a ready-to-render part, so a project made on the desktop opens on a phone.

import { EFFECTS, MAX_LAYERS, featherWidth, toMotion, type EffectId, type Motion, type Region, type Settings } from './effects';
import { isEmpty, measure, soften } from './mask';
import { loadPicture, maskFromUrl, maskToUrl, type Picture } from './picture';

export interface Layer {
  id: number;
  effect: EffectId;
  settings: Settings;
  visible: boolean;
  /** Replaced, never written to, once it belongs to a layer. */
  mask: Uint8Array;
}

export interface Project {
  picture: Picture;
  seconds: number;
  fps: number;
  layers: Layer[];
}

export interface Baked {
  motions: Motion[];
  masks: Uint8Array[];
  /** Layer id behind each entry. */
  ids: number[];
}

const regions = new WeakMap<Uint8Array, Region>();
const softened = new WeakMap<Uint8Array, { key: string; mask: Uint8Array }>();

export function regionOf(mask: Uint8Array, picture: Picture): Region {
  let region = regions.get(mask);
  if (!region) regions.set(mask, (region = measure(mask, picture.maskSize, picture.pixels)));
  return region;
}

/** Works out what the shader needs. Slow parts are remembered per mask. */
export function bake({ picture, layers, seconds }: Project): Baked {
  const baked: Baked = { motions: [], masks: [], ids: [] };
  for (const layer of layers) {
    const region = regionOf(layer.mask, picture);
    if (!layer.visible || region.radius === 0) continue;
    const width = featherWidth(layer.effect, layer.settings, region, seconds) * picture.maskSize.height;
    const edge = EFFECTS.find((e) => e.id === layer.effect)!.edge;
    const key = `${edge} ${width.toFixed(2)}`;
    let soft = softened.get(layer.mask);
    if (soft?.key !== key) {
      soft = { key, mask: soften(layer.mask, picture.maskSize, edge, width) };
      softened.set(layer.mask, soft);
    }
    baked.motions.push(toMotion(layer.effect, layer.settings, region, seconds));
    baked.masks.push(soft.mask);
    baked.ids.push(layer.id);
  }
  return baked;
}

/** How every project file begins. */
export const PROJECT_START = '{"format":"driftpaper"';

interface DriftFile {
  format: 'driftpaper';
  version: 1;
  name: string;
  seconds: number;
  fps: number;
  picture: string;
  layers: { effect: EffectId; settings: Settings; visible: boolean; mask: string }[];
  /** For players that only render, such as the Android wallpaper service. */
  render: { motions: Motion[]; masks: string[] };
}

export function toFile(project: Project): string {
  const { picture, layers, seconds, fps } = project;
  const { motions, masks } = bake(project);
  const file: DriftFile = {
    format: 'driftpaper',
    version: 1,
    name: picture.name,
    seconds,
    fps,
    picture: picture.canvas.toDataURL(picture.mime, 0.95),
    layers: layers
      .filter((l) => !isEmpty(l.mask))
      .map(({ effect, settings, visible, mask }) => ({ effect, settings, visible, mask: maskToUrl(mask, picture.maskSize) })),
    render: { motions, masks: masks.map((m) => maskToUrl(m, picture.maskSize)) },
  };
  return JSON.stringify(file);
}

const clamp = (v: unknown, low: number, high: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback;

export async function fromFile(text: string): Promise<Project> {
  let file: DriftFile;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This project file is damaged and cannot be opened.');
  }
  if (file?.format !== 'driftpaper' || !file.picture?.startsWith('data:image/')) {
    throw new Error('This is not a Driftpaper project.');
  }
  if (file.version !== 1) throw new Error('This project was made with a newer Driftpaper. Update the app to open it.');
  const blob = await (await fetch(file.picture)).blob();
  const picture = await loadPicture(blob, `${file.name}.drift`);
  const layers: Layer[] = [];
  for (const saved of file.layers.slice(0, MAX_LAYERS)) {
    const effect = EFFECTS.find((e) => e.id === saved.effect);
    if (!effect || !saved.mask.startsWith('data:image/')) continue;
    const s = saved.settings;
    const d = effect.defaults;
    layers.push({
      id: layers.length + 1,
      effect: effect.id,
      visible: saved.visible !== false,
      mask: await maskFromUrl(saved.mask, picture.maskSize),
      settings: {
        amount: clamp(s.amount, 0, 1, d.amount),
        cycles: Math.round(clamp(s.cycles, 1, 12, d.cycles)),
        detail: clamp(s.detail, 0, 1, d.detail),
        angle: clamp(s.angle, 0, 360, d.angle),
        feather: clamp(s.feather, 0, 1, d.feather),
        offset: clamp(s.offset, 0, 1, d.offset),
        lid: typeof s.lid === 'string' && /^#[0-9a-f]{6}$/i.test(s.lid) ? s.lid : null,
      },
    });
  }
  return { picture, seconds: Math.round(clamp(file.seconds, 2, 30, 8)), fps: file.fps === 30 ? 30 : 24, layers };
}

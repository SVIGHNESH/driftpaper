import { EFFECTS, MAX_LAYERS, effect, type EffectId, type Settings } from './engine/effects';
import { floodSelect, isEmpty } from './engine/mask';
import { loadPicture, type Picture } from './engine/picture';
import { PROJECT_START, bake, fromFile, toFile, type Layer, type Project } from './engine/project';
import { framePhases, outputSize, renderLoop } from './engine/export';
import type { Renderer } from './engine/renderer';
import type { Platform, VideoJob } from './platform';

export type Tool = 'brush' | 'lasso' | 'wand';

/** Pencils on the desk, one per layer. */
export const PENCILS = ['#d9472b', '#2f86c1', '#b9821a', '#3f8b4c', '#96498f', '#17857f', '#a3553a', '#5468ad'];

interface Snapshot {
  layers: Layer[];
  selected: number | null;
  seconds: number;
}

interface WandPick {
  layer: number;
  before: Uint8Array;
  after: Uint8Array;
  x: number;
  y: number;
  erase: boolean;
}

/** Position in the loop, 0..1. Read every frame, so it is kept out of reactive state. */
export const clock = { phase: 0 };

class Editor {
  platform = $state.raw<Platform | null>(null);
  picture = $state.raw<Picture | null>(null);
  layers = $state.raw<Layer[]>([]);
  selected = $state<number | null>(null);
  seconds = $state(8);
  fps = $state<24 | 30>(24);
  longSide = $state(3840);

  tool = $state<Tool>('brush');
  erase = $state(false);
  brush = $state(48);
  tolerance = $state(0.2);

  playing = $state(true);
  showSelection = $state(false);
  hovered = $state<number | null>(null);
  notice = $state<{ text: string; bad: boolean } | null>(null);
  job = $state<{ label: string; done: number } | null>(null);
  busy = $state(false);

  renderer: Renderer | null = null;

  private past = $state.raw<Snapshot[]>([]);
  private future = $state.raw<Snapshot[]>([]);
  private lastEdit = { tag: '', at: 0 };
  private lastWand: WandPick | null = null;
  private nextId = 1;
  private noticeTimer = 0;
  private abort: AbortController | null = null;

  layer = $derived(this.layers.find((l) => l.id === this.selected) ?? null);
  project = $derived<Project | null>(
    this.picture && { picture: this.picture, layers: this.layers, seconds: this.seconds, fps: this.fps },
  );
  baked = $derived(this.project && bake(this.project));
  canUndo = $derived(this.past.length > 0);
  canRedo = $derived(this.future.length > 0);
  /** Export sizes that make sense for this picture, largest first. */
  sizes = $derived.by(() => {
    if (!this.picture) return [];
    const full = Math.max(this.picture.width, this.picture.height);
    return [full, ...[2560, 1920].filter((s) => s < full)];
  });

  say(text: string, bad = false) {
    clearTimeout(this.noticeTimer);
    this.notice = { text, bad };
    // Problems and instructions stay until dismissed, there is something to do about them.
    if (!bad && text.length < 80) this.noticeTimer = window.setTimeout(() => (this.notice = null), 4500);
  }

  /** Runs something that may fail and tells the user when it does. */
  async attempt(work: () => Promise<unknown>) {
    if (this.busy) return;
    this.busy = true;
    try {
      await work();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.say(error instanceof Error ? error.message : String(error), true);
      }
    } finally {
      this.busy = false;
      this.job = null;
    }
  }

  open(file: File) {
    return this.attempt(async () => {
      // By content: phones often hand files over without their real name.
      if ((await file.slice(0, PROJECT_START.length).text()) === PROJECT_START) {
        const project = await fromFile(await file.text());
        this.start(project.picture, project.layers);
        this.seconds = project.seconds;
        this.fps = project.fps === 30 ? 30 : 24;
      } else {
        this.start(await loadPicture(file, file.name), []);
      }
    });
  }

  private start(picture: Picture, layers: Layer[]) {
    this.picture = picture;
    this.layers = layers;
    this.nextId = layers.length + 1;
    this.selected = layers[0]?.id ?? null;
    this.longSide = Math.max(picture.width, picture.height);
    this.past = [];
    this.future = [];
    this.lastWand = null;
    this.notice = null;
    clock.phase = 0;
  }

  close() {
    this.picture = null;
    this.layers = [];
    this.selected = null;
  }

  // History -----------------------------------------------------------------

  private snapshot(): Snapshot {
    return { layers: this.layers, selected: this.selected, seconds: this.seconds };
  }

  /** Remembers the state before an edit. Quick edits with the same tag undo as one. */
  private remember(tag: string) {
    const now = performance.now();
    if (tag !== this.lastEdit.tag || now - this.lastEdit.at > 900) {
      this.past = [...this.past.slice(-39), this.snapshot()];
      this.future = [];
    }
    this.lastEdit = { tag, at: now };
  }

  private restore(s: Snapshot) {
    this.layers = s.layers;
    this.selected = s.selected;
    this.seconds = s.seconds;
    this.lastEdit = { tag: '', at: 0 };
    this.lastWand = null;
  }

  undo() {
    const last = this.past.at(-1);
    if (!last) return;
    this.future = [...this.future, this.snapshot()];
    this.past = this.past.slice(0, -1);
    this.restore(last);
  }

  redo() {
    const next = this.future.at(-1);
    if (!next) return;
    this.past = [...this.past, this.snapshot()];
    this.future = this.future.slice(0, -1);
    this.restore(next);
  }

  // Layers ------------------------------------------------------------------

  add(id: EffectId): Layer | null {
    if (!this.picture) return null;
    if (this.layers.length >= MAX_LAYERS) {
      this.say(`A picture can have up to ${MAX_LAYERS} motions.`, true);
      return null;
    }
    this.remember('add');
    this.lastEdit.tag = '';
    const { width, height } = this.picture.maskSize;
    const layer: Layer = {
      id: this.nextId++,
      effect: id,
      settings: { ...effect(id).defaults },
      visible: true,
      mask: new Uint8Array(width * height),
    };
    this.layers = [...this.layers, layer];
    this.selected = layer.id;
    this.erase = false;
    return layer;
  }

  private replace(id: number, change: Partial<Layer>) {
    this.layers = this.layers.map((l) => (l.id === id ? { ...l, ...change } : l));
  }

  set(id: number, change: Partial<Settings>) {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    this.remember(`set ${id} ${Object.keys(change).join()}`);
    this.replace(id, { settings: { ...layer.settings, ...change } });
  }

  changeEffect(id: number, to: EffectId) {
    this.remember(`effect ${id}`);
    this.replace(id, { effect: to, settings: { ...effect(to).defaults } });
  }

  toggle(id: number) {
    this.remember(`toggle ${id}`);
    this.replace(id, { visible: !this.layers.find((l) => l.id === id)?.visible });
  }

  remove(id: number) {
    this.remember('remove');
    this.lastEdit.tag = '';
    const at = this.layers.findIndex((l) => l.id === id);
    this.layers = this.layers.filter((l) => l.id !== id);
    this.hovered = null;
    if (this.selected === id) this.selected = (this.layers[at] ?? this.layers.at(-1))?.id ?? null;
  }

  setSeconds(seconds: number) {
    this.remember('seconds');
    this.seconds = Math.min(30, Math.max(2, seconds));
  }

  /** "Flow", or "Flow 2" when there are several. */
  nameOf(layer: Layer): string {
    const same = this.layers.filter((l) => l.effect === layer.effect);
    const { label } = effect(layer.effect);
    return same.length > 1 ? `${label} ${same.indexOf(layer) + 1}` : label;
  }

  pencil(layer: Layer): string {
    return PENCILS[(layer.id - 1) % PENCILS.length];
  }

  // Selections ----------------------------------------------------------------

  /** The layer being painted on, made on the spot if there is none yet. */
  paintable(): Layer | null {
    return this.layer ?? this.add(EFFECTS[0].id);
  }

  setMask(id: number, mask: Uint8Array) {
    this.remember(`mask ${performance.now()}`);
    this.replace(id, { mask });
  }

  clearMask(id: number) {
    const layer = this.layers.find((l) => l.id === id);
    if (layer && !isEmpty(layer.mask)) this.setMask(id, new Uint8Array(layer.mask.length));
  }

  invertMask(id: number) {
    const layer = this.layers.find((l) => l.id === id);
    if (layer) this.setMask(id, layer.mask.map((v) => 255 - v));
  }

  pick(x: number, y: number, erase: boolean) {
    const layer = this.paintable();
    if (!layer) return;
    const after = this.applyWand(layer.mask, x, y, erase);
    this.setMask(layer.id, after);
    this.lastWand = { layer: layer.id, before: layer.mask, after, x, y, erase };
  }

  /** Moving the slider right after a pick redoes that pick. */
  setTolerance(tolerance: number) {
    this.tolerance = tolerance;
    const w = this.lastWand;
    if (!w || this.layers.find((l) => l.id === w.layer)?.mask !== w.after) return;
    w.after = this.applyWand(w.before, w.x, w.y, w.erase);
    this.replace(w.layer, { mask: w.after });
  }

  private applyWand(before: Uint8Array, x: number, y: number, erase: boolean): Uint8Array {
    const { pixels, maskSize } = this.picture!;
    const found = floodSelect(pixels, maskSize, x, y, this.tolerance ** 1.5);
    return before.map((v, i) => (found[i] ? (erase ? 0 : 255) : v));
  }

  // Output --------------------------------------------------------------------

  private video(label: string): VideoJob {
    const { picture, baked, renderer } = this;
    if (!picture || !baked || !renderer) throw new Error('Open a picture first.');
    this.abort = new AbortController();
    const { signal } = this.abort;
    const size = outputSize(picture, this.longSide);
    const { fps, seconds } = this;
    return {
      name: picture.name,
      size,
      fps,
      render: (write) => {
        this.job = { label, done: 0 };
        return renderLoop(renderer, baked, size, framePhases(seconds, fps), write, (done) => (this.job = { label, done }), signal);
      },
    };
  }

  cancel() {
    this.abort?.abort();
  }

  setWallpaper() {
    return this.attempt(async () => {
      const { platform, project } = this;
      if (!project) return;
      this.say(
        platform?.setLiveWallpaper
          ? await platform.setLiveWallpaper(toFile(project))
          : await platform!.setVideoWallpaper!(this.video('Rendering your wallpaper')),
      );
    });
  }

  exportVideo() {
    return this.attempt(async () => {
      const said = await this.platform?.exportVideo?.(this.video('Rendering the video'));
      if (said) this.say(said);
    });
  }

  save() {
    return this.attempt(async () => {
      if (!this.project) return;
      const said = await this.platform?.saveProject(this.project.picture.name, toFile(this.project));
      if (said) this.say(said);
    });
  }

  openCurrent() {
    let file: File | undefined;
    return this.attempt(async () => {
      file = await this.platform?.currentWallpaper?.();
    }).then(() => (file ? this.open(file) : undefined));
  }
}

export const editor = new Editor();

<script lang="ts">
  import { editor } from '../editor.svelte';
  import { EFFECTS, effect, type EffectId, type Settings } from '../engine/effects';
  import { isEmpty } from '../engine/mask';
  import { regionOf, type Layer } from '../engine/project';
  import Dial from './Dial.svelte';
  import Icon from './Icon.svelte';
  import Slider from './Slider.svelte';
  import Stepper from './Stepper.svelte';

  let { layer, collapsed }: { layer: Layer; collapsed: boolean } = $props();

  const kind = $derived(effect(layer.effect));
  const s = $derived(layer.settings);
  const open = $derived(editor.selected === layer.id && !collapsed);
  const empty = $derived(isEmpty(layer.mask));
  const name = $derived(editor.nameOf(layer));
  const set = (change: Partial<Settings>) => editor.set(layer.id, change);

  const lid = $derived.by(() => {
    if (s.lid) return s.lid;
    const { rim } = regionOf(layer.mask, editor.picture!);
    return '#' + rim.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  });

  /** One line per second, to read the curve against. */
  const seconds = $derived(Array.from({ length: editor.seconds - 1 }, (_, i) => `M${((i + 1) * 200) / editor.seconds} 0V24`).join(''));

  /** The motion over the whole loop, as a path in a 200 x 24 box. */
  const trace = $derived.by(() => {
    const height = 10 + 12 * s.amount;
    const points: string[] = [];
    let previous = -1;
    for (let x = 0; x <= 200; x++) {
      const t = ((x / 200) * s.cycles + s.offset) % 1;
      // Flow starts over each cycle; lift the pencil instead of drawing the jump back.
      const lift = x === 0 || (layer.effect === 'flow' && t < previous);
      points.push(`${lift ? 'M' : 'L'}${x} ${(12 + height / 2 - kind.curve(t) * height).toFixed(1)}`);
      previous = t;
    }
    return points.join('');
  });
</script>

<section class={{ open, off: !layer.visible }} style:--pencil={editor.pencil(layer)}>
  <div class="row" role="presentation"
    onpointerenter={(e) => e.pointerType === 'mouse' && (editor.hovered = layer.id)}
    onpointerleave={() => (editor.hovered = null)}>
    <button class="pick" aria-expanded={open} onclick={() => (editor.selected = layer.id)}>{name}</button>
    <button class="track" tabindex="-1" aria-hidden="true" onclick={() => (editor.selected = layer.id)}>
      <svg viewBox="0 0 200 24" preserveAspectRatio="none"><path class="seconds" d={seconds} /><path class={['trace', { empty }]} d={trace} /></svg>
    </button>
    <button class="see" title={layer.visible ? 'Turn this motion off' : 'Turn this motion on'} aria-label={`${name} on`}
      aria-pressed={layer.visible} onclick={() => editor.toggle(layer.id)}>
      <Icon name={layer.visible ? 'eye' : 'hidden'} size={18} />
    </button>
  </div>
  {#if open}
    <div class="settings">
      {#if empty}
        <p>Now paint the part of the picture that should {kind.label.toLowerCase()}.</p>
      {/if}
      <label class="field">
        <span>Motion</span>
        <select value={layer.effect} onchange={(e) => editor.changeEffect(layer.id, e.currentTarget.value as EffectId)}>
          {#each EFFECTS as option (option.id)}<option value={option.id}>{option.label}</option>{/each}
        </select>
      </label>
      <Slider label={layer.effect === 'flow' ? 'Distance' : layer.effect === 'blink' ? 'Closes' : 'Strength'}
        value={s.amount} change={(amount) => set({ amount })} />
      <div class="field">
        <span>{layer.effect === 'blink' ? 'Blinks' : 'Repeats'}</span>
        <Stepper label="Repeats" value={s.cycles} min={1} max={12} text={`${s.cycles} per loop`} change={(cycles) => set({ cycles })} />
      </div>
      {#if kind.detail}<Slider label={kind.detail} value={s.detail} change={(detail) => set({ detail })} />{/if}
      {#if layer.effect !== 'flow'}<Slider label="Start at" value={s.offset} change={(offset) => set({ offset })} />{/if}
      <Slider label="Soft edge" value={s.feather} change={(feather) => set({ feather })} />
      {#if kind.directional}<Dial angle={s.angle} change={(angle) => set({ angle })} />{/if}
      {#if layer.effect === 'blink'}
        <div class="field">
          <label for="lid">Lid colour</label>
          <div class="lid">
            <input id="lid" type="color" value={lid} oninput={(e) => set({ lid: e.currentTarget.value })} />
            <button class="link" disabled={s.lid === null} onclick={() => set({ lid: null })}>Auto</button>
          </div>
        </div>
      {/if}
      <div class="more">
        <button class="link" disabled={empty} onclick={() => editor.clearMask(layer.id)}>Clear</button>
        <button class="link" onclick={() => editor.invertMask(layer.id)}>Invert</button>
        <button class="link remove" onclick={() => editor.remove(layer.id)}>Delete motion</button>
      </div>
    </div>
  {/if}
</section>

<style>
  .row { display: grid; grid-template-columns: 92px 1fr 40px; align-items: stretch; height: 44px; border-bottom: 1px solid var(--rule); }
  .pick { justify-content: flex-start; min-width: 0; padding-left: 14px; box-shadow: inset 5px 0 var(--pencil); font-weight: 650; white-space: nowrap; }
  .track {
    position: relative;
    border-inline: 1px solid var(--rule);
  }
  .track svg { width: 100%; height: 30px; overflow: visible; }
  .track path { fill: none; vector-effect: non-scaling-stroke; }
  .seconds { stroke: var(--rule); stroke-width: 1; }
  .trace { stroke: var(--pencil); stroke-width: 2.25; stroke-linejoin: round; }
  .trace.empty { stroke-dasharray: 3 4; opacity: 0.55; }
  .track::after { content: ''; position: absolute; inset: 0 auto 0 calc(var(--phase, 0) * 100%); width: 1.5px; background: var(--ink); }
  .see { color: var(--ink-soft); }
  .pick:hover, .see:hover { background-color: var(--paper-shade); }
  .open .row { background: var(--paper-lit); }
  .off .pick, .off .trace { opacity: 0.4; }

  .settings { display: grid; gap: 9px; padding: 13px 14px 12px; border-bottom: 1px solid var(--rule); background: var(--paper-lit); }
  p { padding: 8px 11px; border-radius: 4px; background: var(--ink); color: var(--paper-lit); font-weight: 550; line-height: 1.3; }
  .field { display: grid; grid-template-columns: 84px 1fr; align-items: center; gap: 10px; }
  .field > span, .field > label { color: var(--ink-soft); }
  .lid { display: flex; align-items: center; gap: 12px; }
  input[type='color'] { width: 44px; height: 28px; padding: 0; border: 0; background: none; }
  .more { display: flex; gap: 16px; margin-top: 2px; }
  .remove { margin-left: auto; color: var(--red); }
</style>

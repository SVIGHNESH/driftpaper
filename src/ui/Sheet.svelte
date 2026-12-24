<script lang="ts">
  import { onMount } from 'svelte';
  import { clock, editor } from '../editor.svelte';
  import { EFFECTS, MAX_LAYERS, type EffectId } from '../engine/effects';
  import { outputSize } from '../engine/export';
  import Icon from './Icon.svelte';
  import LayerRow from './LayerRow.svelte';
  import Stepper from './Stepper.svelte';

  let { browse }: { browse: () => void } = $props();

  let chart: HTMLElement | undefined = $state();
  let adding = $state(false);
  let list: HTMLElement;

  const choosing = $derived(adding || editor.layers.length === 0);
  const ready = $derived((editor.baked?.motions.length ?? 0) > 0);
  const setsWallpaper = $derived(!!(editor.platform?.setVideoWallpaper || editor.platform?.setLiveWallpaper));

  onMount(() => {
    let request = 0;
    const tick = () => {
      request = requestAnimationFrame(tick);
      chart?.style.setProperty('--phase', String(clock.phase));
    };
    tick();
    return () => cancelAnimationFrame(request);
  });

  function describe(longSide: number) {
    const { width, height } = outputSize(editor.picture!, longSide);
    return `${width} × ${height}`;
  }

  function add(id: EffectId) {
    editor.add(id);
    adding = false;
    requestAnimationFrame(() => list.querySelector('.settings')?.scrollIntoView({ block: 'nearest' }));
  }
</script>

<aside class="sheet" aria-label="Exposure sheet" inert={!!editor.job}>
  <header>
    <div class="field title">
      <span class="label">Picture</span>
      <strong title={editor.picture?.name}>{editor.picture?.name}</strong>
    </div>
    <button class="open" onclick={browse}>Open</button>
    <div class="field length">
      <span class="label">Loop length</span>
      <Stepper label="Loop length" value={editor.seconds} min={2} max={30} text={`${editor.seconds} s`} change={(v) => editor.setSeconds(v)} />
    </div>
    <button class="play" onclick={() => (editor.playing = !editor.playing)} title="Play or pause (P)" aria-label={editor.playing ? 'Pause' : 'Play'}>
      <Icon name={editor.playing ? 'pause' : 'play'} size={18} /><span>{editor.playing ? 'Pause' : 'Play'}</span>
    </button>
  </header>

  <div class="list" bind:this={list}>
    {#if editor.layers.length}
      <div class="chart" role="presentation" bind:this={chart} onclick={() => (adding = false)}>
        {#each editor.layers as layer (layer.id)}<LayerRow {layer} collapsed={adding} />{/each}
      </div>
    {/if}

    {#if choosing}
      <div class="choose">
        <h2>{editor.layers.length ? 'Add a motion' : 'How should it move?'}</h2>
        {#each EFFECTS as e (e.id)}
          <button onclick={() => add(e.id)}><strong>{e.label}</strong><span>{e.hint}</span></button>
        {/each}
        {#if editor.layers.length}<button class="link" onclick={() => (adding = false)}>Cancel</button>{/if}
      </div>
    {:else if editor.layers.length < MAX_LAYERS}
      <button class="add" onclick={() => (adding = true)}><Icon name="plus" size={18} />Add a motion</button>
    {/if}
  </div>

  <footer>
    {#if editor.platform?.exportVideo || editor.platform?.setVideoWallpaper}
      <label class="kind">
        <span class="name">Video size</span>
        <select bind:value={editor.longSide}>
          {#each editor.sizes as size, i (size)}<option value={size}>{describe(size)}{i === 0 ? ' (full)' : ''}</option>{/each}
        </select>
      </label>
    {/if}
    {#if setsWallpaper}
      <button class="primary" disabled={!ready || editor.busy} onclick={() => editor.setWallpaper()}>Set as wallpaper</button>
    {/if}
    <div class="pair">
      {#if editor.platform?.exportVideo}
        <button class="second" disabled={!ready || editor.busy} onclick={() => editor.exportVideo()}>Export MP4</button>
      {/if}
      <button class="second" disabled={editor.busy} onclick={() => editor.save()}>Save project</button>
    </div>
  </footer>
</aside>

{#if editor.job}
  <div class="job" role="status">
    <strong>{editor.job.label}</strong>
    <progress value={editor.job.done}></progress>
    <span>{Math.round(editor.job.done * 100)}%</span>
    <button onclick={() => editor.cancel()}>Cancel</button>
  </div>
{/if}

<style>
  .sheet {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--paper);
    color: var(--ink);
    color-scheme: light;
    font-size: 15px;
    transition: opacity 160ms;
  }
  .sheet[inert] { opacity: 0.45; }

  header { display: grid; grid-template-columns: 1fr auto; border-bottom: 1.5px solid var(--ink); }
  .field { min-width: 0; padding: 9px 14px; }
  .title { border-bottom: 1px solid var(--rule); }
  .title strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 19px/1.25 var(--condensed); }
  .label { display: block; margin-bottom: 2px; color: var(--ink-soft); font: 500 14px/1.2 var(--condensed); }
  .open, .play { width: 92px; border-left: 1px solid var(--rule); font-weight: 600; }
  .open { border-bottom: 1px solid var(--rule); }
  .open:hover, .play:hover { background: var(--paper-shade); }

  .list { flex: 1; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; scrollbar-color: var(--rule) transparent; scrollbar-width: thin; }

  .name { color: var(--ink-soft); }
  .kind { display: grid; grid-template-columns: 84px 1fr; align-items: center; gap: 10px; }

  .choose { display: grid; padding: 14px; }
  .choose h2 { margin-bottom: 6px; font: 700 21px/1.2 var(--condensed); }
  .choose > button:not(.link) { display: grid; grid-template-columns: 66px 1fr; justify-content: start; gap: 8px; align-items: baseline; margin: 0 -14px; padding: 9px 14px; border-top: 1px solid var(--rule); text-align: left; line-height: 1.3; }
  .choose > button:not(.link):hover { background: var(--paper-lit); }
  .choose span { color: var(--ink-soft); }
  .choose .link { justify-self: start; margin-top: 10px; }
  .add { width: 100%; min-height: 46px; font-weight: 650; }
  .add:hover { background: var(--paper-lit); }

  footer { display: grid; gap: 9px; padding: 13px 14px 14px; border-top: 1.5px solid var(--ink); }
  footer button { min-height: 44px; border-radius: 4px; font-weight: 650; }
  .primary { background: var(--ink); color: var(--paper-lit); }
  .primary:hover:enabled { background: #33433c; }
  .second { flex: 1; min-height: 38px; box-shadow: inset 0 0 0 1.5px var(--ink); }
  .second:hover:enabled { background: var(--paper-shade); }
  .pair { display: flex; gap: 9px; }

  .job {
    position: fixed;
    left: 50%;
    top: 24px;
    z-index: 9;
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: calc(100vw - 24px);
    padding: 11px 16px;
    border-radius: 5px;
    background: var(--paper-lit);
    color: var(--ink);
    transform: translateX(-50%);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.35);
  }
  .job span { min-width: 4ch; text-align: right; font: 600 16px/1 var(--condensed); font-variant-numeric: tabular-nums; }
  .job button { font-weight: 650; text-decoration: underline; text-underline-offset: 3px; }
  progress { width: 150px; height: 8px; border: 0; border-radius: 4px; overflow: hidden; background: var(--paper-shade); appearance: none; }
  progress::-webkit-progress-bar { background: var(--paper-shade); }
  progress::-webkit-progress-value { background: var(--red); }

  @media (max-width: 720px) {
    .sheet { padding-bottom: env(safe-area-inset-bottom); }
    header { grid-template-columns: minmax(0, 1fr) auto 48px auto; align-items: stretch; height: 50px; }
    header > * { border-bottom: 0; }
    .label, .play span { display: none; }
    .field { display: grid; align-items: center; padding-block: 0; }
    .length { order: 1; padding-inline: 0 8px; }
    .play { order: 2; width: auto; }
    .open { order: 3; width: auto; padding-inline: 16px; border-bottom: 0; }
    footer { grid-template-columns: auto 1fr; padding-block: 8px; }
    footer .kind { grid-column: 1 / -1; }
    .pair { grid-row: 2; }
    .second { padding-inline: 14px; min-height: 44px; white-space: nowrap; }
    .primary { min-width: 0; font-size: 15px; }
  }
</style>

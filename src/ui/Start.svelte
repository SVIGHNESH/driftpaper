<script lang="ts">
  import { editor } from '../editor.svelte';

  let { browse }: { browse: () => void } = $props();
</script>

<section class="start">
  <div class="card">
    <svg viewBox="0 0 440 132" aria-hidden="true">
      <path class="rules" d="M0 33H440M0 66H440M0 99H440M55 0V132M110 0V132M165 0V132M220 0V132M275 0V132M330 0V132M385 0V132" />
      <path class="line a" d="M0 66C27 22 83 22 110 66S193 110 220 66 303 22 330 66 413 110 440 66" />
      <path class="line b" d="M0 99 110 33V99L220 33V99L330 33V99L440 33" />
      <path class="head" d="M0 0V132" />
    </svg>
    <h1>Driftpaper</h1>
    <p>Open a still picture, paint the parts that should move, and use it as a live wallpaper.</p>
    <div class="actions">
      <button class="primary" onclick={browse} disabled={editor.busy}>Open a picture</button>
      {#if editor.platform?.currentWallpaper}
        <button class="second" onclick={() => editor.openCurrent()} disabled={editor.busy}>Use current wallpaper</button>
      {/if}
    </div>
  </div>
</section>

<style>
  .start { grid-area: 1 / 1; display: grid; place-items: center; padding: 20px; z-index: 1; overflow: auto; }
  .card {
    width: min(440px, 100%);
    overflow: hidden;
    border-radius: 5px;
    background: var(--paper);
    color: var(--ink);
  }
  svg { display: block; width: 100%; background: var(--paper-lit); border-bottom: 1px solid var(--rule); }
  path { fill: none; stroke-linejoin: round; }
  .rules { stroke: var(--rule); stroke-width: 0.75; }
  .line { stroke-width: 3; stroke-linecap: round; }
  .a { stroke: #d9472b; }
  .b { stroke: #2f86c1; }
  .head { stroke: var(--ink); stroke-width: 2; animation: run 6s linear infinite; }
  @keyframes run { to { transform: translateX(440px); } }
  h1 { padding: 24px 26px 0; font: 750 34px/1.05 var(--condensed); letter-spacing: -0.01em; }
  p { padding: 8px 26px 0; color: var(--ink-soft); font-size: 17px; line-height: 1.4; text-wrap: pretty; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; padding: 22px 26px 26px; }
  button { min-height: 44px; padding: 0 18px; border-radius: 4px; font-weight: 650; }
  .primary { background: var(--ink); color: var(--paper-lit); }
  .primary:hover:enabled { background: #33433c; }
  .second { box-shadow: inset 0 0 0 1.5px var(--ink); }
  .second:hover:enabled { background: var(--paper-shade); }
</style>

<script lang="ts">
  let { angle, change }: { angle: number; change: (angle: number) => void } = $props();
  let dial: HTMLElement;

  const names = ['right', 'down right', 'down', 'down left', 'left', 'up left', 'up', 'up right'];
  const name = $derived(names[Math.round(angle / 45) % 8]);

  function point(e: PointerEvent) {
    if (!dial.hasPointerCapture(e.pointerId)) return;
    const r = dial.getBoundingClientRect();
    const raw = (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI;
    // Settles on the eight main directions, free in between.
    const near = Math.round(raw / 45) * 45;
    change((Math.round(Math.abs(raw - near) < 7 ? near : raw) + 360) % 360);
  }

  function key(e: KeyboardEvent) {
    const step = { ArrowRight: 5, ArrowDown: 5, ArrowLeft: -5, ArrowUp: -5 }[e.key];
    if (!step) return;
    e.preventDefault();
    change((angle + step + 360) % 360);
  }
</script>

<div class="row">
  <span class="name">Direction</span>
  <div class="dial" bind:this={dial} role="slider" tabindex="0" aria-label="Direction" aria-valuemin="0" aria-valuemax="359"
    aria-valuenow={angle} aria-valuetext={name} onkeydown={key}
    onpointerdown={(e) => { dial.setPointerCapture(e.pointerId); point(e); }} onpointermove={point}>
    <svg viewBox="-24 -24 48 48" aria-hidden="true">
      <circle r="21" />
      <path class="ticks" d="M21 0H17M-21 0H-17M0 21V17M0-21V-17" />
      <path class="arrow" d="M-11 0H11M5-6 11 0 5 6" transform={`rotate(${angle})`} />
    </svg>
  </div>
  <span class="value">{name}</span>
</div>

<style>
  .row { display: grid; grid-template-columns: 84px 1fr auto; align-items: center; gap: 10px; }
  .name { color: var(--ink-soft); }
  .value { font-family: var(--condensed); font-weight: 600; }
  .dial { width: 50px; height: 50px; border-radius: 50%; cursor: grab; touch-action: none; }
  .dial:active { cursor: grabbing; }
  svg { display: block; }
  circle { fill: var(--paper-lit); stroke: var(--rule); }
  path { fill: none; stroke: var(--ink); stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; }
  .ticks { stroke: var(--rule); stroke-width: 1.25; }
</style>

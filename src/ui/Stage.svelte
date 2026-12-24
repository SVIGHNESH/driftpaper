<script lang="ts">
  import { onMount } from 'svelte';
  import { clock, editor } from '../editor.svelte';
  import { fillOutline, stroke } from '../engine/mask';
  import { Renderer, type View } from '../engine/renderer';
  import type { Baked } from '../engine/project';
  import type { Picture } from '../engine/picture';

  let canvas: HTMLCanvasElement;
  let marks: HTMLCanvasElement;
  let host: HTMLElement;

  // View: zoom 1 fits the picture. pan is in CSS pixels from the centred position.
  let zoom = $state(1);
  let pan = $state({ x: 0, y: 0 });
  let box = $state({ width: 1, height: 1 });
  let spaceHeld = $state(false);
  let gesture: 'none' | 'draw' | 'pan' | 'pinch' = $state('none');
  let cursor: { x: number; y: number } | null = $state(null);

  const pointers = new Map<number, { x: number; y: number }>();
  let working: Uint8Array | null = null;
  let workingLayer = 0;
  let workingDirty = false;
  let outline: [number, number][] = [];
  let last = { x: 0, y: 0 };
  let altErase = false;
  let shownUntil = 0;

  const erasing = () => editor.erase !== altErase;

  /** Picture rectangle in CSS pixels. */
  function frame(p: Picture) {
    const margin = box.width < 600 ? 10 : 36;
    const fit = Math.min((box.width - margin * 2) / p.width, (box.height - margin * 2) / p.height);
    const width = p.width * fit * zoom;
    const height = p.height * fit * zoom;
    return { x: (box.width - width) / 2 + pan.x, y: (box.height - height) / 2 + pan.y, width, height };
  }

  function fitView() {
    zoom = 1;
    pan = { x: 0, y: 0 };
  }

  function zoomAt(x: number, y: number, factor: number) {
    if (!editor.picture) return;
    const before = frame(editor.picture);
    const next = Math.min(24, Math.max(1, zoom * factor));
    const u = (x - before.x) / before.width;
    const v = (y - before.y) / before.height;
    zoom = next;
    if (next === 1) {
      pan = { x: 0, y: 0 };
      return;
    }
    const after = frame(editor.picture);
    pan = { x: pan.x + x - (after.x + u * after.width), y: pan.y + y - (after.y + v * after.height) };
  }

  /** CSS pixel on the stage to mask pixel. */
  function toMask(x: number, y: number) {
    const p = editor.picture!;
    const f = frame(p);
    return { x: ((x - f.x) / f.width) * p.maskSize.width, y: ((y - f.y) / f.height) * p.maskSize.height };
  }

  const maskRadius = () => (editor.brush / 2 / frame(editor.picture!).width) * editor.picture!.maskSize.width;

  function local(e: PointerEvent | WheelEvent) {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function reveal() {
    shownUntil = performance.now() + 1400;
  }

  function down(e: PointerEvent) {
    if (!editor.picture || editor.job) return;
    const at = local(e);
    host.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, at);
    if (pointers.size === 2) {
      // A second finger means the first was not drawing.
      dropStroke();
      gesture = 'pinch';
      return;
    }
    if (pointers.size > 2) return;
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      gesture = 'pan';
      return;
    }
    if (e.button !== 0) return;
    altErase = e.altKey;
    if (editor.tool === 'wand') {
      const m = toMask(at.x, at.y);
      const { width, height } = editor.picture.maskSize;
      if (m.x < 0 || m.y < 0 || m.x >= width || m.y >= height) return;
      editor.pick(m.x, m.y, erasing());
      reveal();
      return;
    }
    const layer = editor.paintable();
    if (!layer) return;
    gesture = 'draw';
    working = new Uint8Array(layer.mask);
    workingLayer = layer.id;
    workingDirty = true;
    last = at;
    outline = [[at.x, at.y]];
    if (editor.tool === 'brush') dab(at, at);
  }

  function dab(from: { x: number; y: number }, to: { x: number; y: number }) {
    const a = toMask(from.x, from.y);
    const b = toMask(to.x, to.y);
    stroke(working!, editor.picture!.maskSize, a.x, a.y, b.x, b.y, maskRadius(), erasing() ? 0 : 255);
    workingDirty = true;
  }

  function move(e: PointerEvent) {
    const at = local(e);
    cursor = e.pointerType === 'touch' ? null : at;
    const before = pointers.get(e.pointerId);
    if (!before) return;
    if (gesture === 'pinch') {
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      pointers.set(e.pointerId, at);
      if (!other) return;
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const now = Math.hypot(at.x - other.x, at.y - other.y);
      pan = { x: pan.x + (at.x - before.x) / 2, y: pan.y + (at.y - before.y) / 2 };
      if (was > 0) zoomAt((at.x + other.x) / 2, (at.y + other.y) / 2, now / was);
      return;
    }
    pointers.set(e.pointerId, at);
    if (gesture === 'pan') {
      pan = { x: pan.x + at.x - before.x, y: pan.y + at.y - before.y };
    } else if (gesture === 'draw') {
      if (editor.tool === 'brush') {
        const steps = e.getCoalescedEvents?.() ?? [];
        for (const step of steps.length ? steps : [e]) {
          const next = local(step);
          dab(last, next);
          last = next;
        }
      } else {
        outline.push([at.x, at.y]);
      }
    }
  }

  function up(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    if (gesture === 'draw' && working) {
      if (editor.tool === 'lasso') {
        const points = outline.map(([x, y]) => {
          const m = toMask(x, y);
          return [m.x, m.y] as [number, number];
        });
        fillOutline(working, editor.picture!.maskSize, points, erasing() ? 0 : 255);
      }
      editor.setMask(workingLayer, working);
      reveal();
    }
    if (pointers.size === 0) {
      dropStroke();
      gesture = 'none';
    }
  }

  function dropStroke() {
    working = null;
    outline = [];
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    const at = local(e);
    // Trackpads send both axes and small steps; a pinch arrives with ctrl held.
    if (!e.ctrlKey && zoom > 1 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) pan = { x: pan.x - e.deltaX, y: pan.y };
    else zoomAt(at.x, at.y, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0022)));
  }

  function key(e: KeyboardEvent) {
    if (e.code === 'Space') spaceHeld = e.type === 'keydown';
  }

  const rgb = (hex: string): [number, number, number] => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };

  onMount(() => {
    let renderer: Renderer;
    try {
      renderer = new Renderer(canvas);
    } catch (error) {
      editor.say((error as Error).message, true);
      return;
    }
    editor.renderer = renderer;
    const pen = marks.getContext('2d')!;
    let picture: Picture | null = null;
    let baked: Baked | null = null;
    let stale = true;
    let overlay = 0;
    let before = performance.now();
    let request = 0;

    const lost = (e: Event) => e.preventDefault();
    const restored = () => {
      renderer.setup();
      picture = null;
      stale = true;
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);

    const resize = new ResizeObserver(([entry]) => {
      box = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    resize.observe(host);

    const draw = (now: number) => {
      request = requestAnimationFrame(draw);
      const elapsed = Math.min(100, now - before);
      before = now;
      // An export uses the same GPU context, so the preview waits.
      if (editor.job || renderer.gl.isContextLost()) return;
      const p = editor.picture;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.round(box.width * ratio);
      const height = Math.round(box.height * ratio);
      for (const c of [canvas, marks]) {
        if (c.width !== width || c.height !== height) {
          c.width = width;
          c.height = height;
        }
      }
      if (!p) {
        picture = null;
        return;
      }
      if (p !== picture) {
        renderer.setPicture(p.canvas);
        picture = p;
        stale = true;
        fitView();
      }
      if (editor.playing && !working) clock.phase = (clock.phase + elapsed / 1000 / editor.seconds) % 1;

      // While a stroke is being drawn the picture holds still under it.
      if (working) {
        if (workingDirty) renderer.setMasks([working], p.maskSize);
        workingDirty = false;
        stale = true;
      } else if (stale || editor.baked !== baked) {
        baked = editor.baked;
        renderer.setMasks(baked?.masks ?? [], p.maskSize);
        stale = false;
      }

      const f = frame(p);
      const view: View = { x: f.x * ratio, y: f.y * ratio, width: f.width * ratio, height: f.height * ratio };
      renderer.draw(view, working ? [] : (baked?.motions ?? []), clock.phase);

      const focus = working ? workingLayer : (editor.hovered ?? editor.selected);
      const layer = editor.layers.find((l) => l.id === focus);
      const index = working ? 0 : (baked?.ids.indexOf(focus ?? -1) ?? -1);
      const wanted = working || editor.showSelection || editor.hovered !== null || now < shownUntil ? 1 : 0;
      overlay += (wanted - overlay) * (1 - Math.exp(-elapsed / (wanted ? 40 : 160)));
      if (layer && index >= 0 && overlay > 0.01) {
        renderer.drawOverlay(view, index, rgb(editor.pencil(layer)), overlay * 0.8, 9 * ratio);
      }

      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      pen.clearRect(0, 0, box.width, box.height);
      if (gesture === 'draw' && editor.tool === 'lasso' && outline.length > 1) {
        pen.beginPath();
        outline.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
        pen.setLineDash([]);
        pen.strokeStyle = 'rgb(0 0 0 / 0.55)';
        pen.lineWidth = 3.5;
        pen.stroke();
        pen.strokeStyle = '#fff';
        pen.lineWidth = 1.5;
        pen.stroke();
      }
      if (cursor && editor.tool === 'brush' && gesture !== 'pan' && !spaceHeld) {
        for (const [color, line] of [['rgb(0 0 0 / 0.55)', 3], ['#fff', 1.25]] as const) {
          pen.beginPath();
          pen.setLineDash(erasing() ? [5, 4] : []);
          pen.arc(cursor.x, cursor.y, editor.brush / 2, 0, Math.PI * 2);
          pen.strokeStyle = color;
          pen.lineWidth = line;
          pen.stroke();
        }
      }
    };
    request = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(request);
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      editor.renderer = null;
    };
  });
</script>

<svelte:window onkeydown={key} onkeyup={key} onblur={() => (spaceHeld = false)} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="stage"
  bind:this={host}
  role="img"
  aria-label={editor.picture ? `Preview of ${editor.picture.name}` : 'Empty stage'}
  data-cursor={gesture === 'pan' || spaceHeld ? 'pan' : editor.tool}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={(e) => {
    pointers.delete(e.pointerId);
    dropStroke();
    gesture = 'none';
  }}
  onpointerleave={() => (cursor = null)}
  onwheel={wheel}
>
  <canvas bind:this={canvas}></canvas>
  <canvas bind:this={marks}></canvas>
  {#if editor.picture && zoom > 1}
    <button class="zoom" onpointerdown={(e) => e.stopPropagation()} onclick={fitView}>{Math.round(zoom * 100)}% · Fit</button>
  {/if}
</div>

<style>
  .stage {
    position: relative;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .stage[data-cursor='brush'] { cursor: none; }
  .stage[data-cursor='lasso'], .stage[data-cursor='wand'] { cursor: crosshair; }
  .stage[data-cursor='pan'] { cursor: grab; }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .zoom {
    position: absolute;
    right: 14px;
    bottom: 14px;
    padding: 6px 11px;
    border-radius: 4px;
    background: var(--desk-raised);
    color: var(--chalk);
    font: 550 14px/1.2 var(--condensed);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .zoom:hover { background: var(--desk-hover); }
</style>

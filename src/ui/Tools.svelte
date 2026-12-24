<script lang="ts">
  import { editor, type Tool } from '../editor.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  const tools: { id: Tool; label: string; key: string }[] = [
    { id: 'brush', label: 'Brush: paint the part that moves', key: 'B' },
    { id: 'lasso', label: 'Lasso: draw around it', key: 'L' },
    { id: 'wand', label: 'Wand: click an area of similar colour', key: 'W' },
  ];
</script>

{#snippet tool(icon: IconName, label: string, key: string, on: boolean | null, act: () => void, disabled = false)}
  <button class={{ on }} title={`${label} (${key})`} aria-label={label} aria-pressed={on ?? undefined} {disabled} onclick={act}>
    <Icon name={icon} />
  </button>
{/snippet}

<nav class="tools" aria-label="Selection tools">
  {#each tools as t (t.id)}
    {@render tool(t.id, t.label, t.key, editor.tool === t.id, () => (editor.tool = t.id))}
  {/each}
  {@render tool('erase', 'Erase with the current tool, or hold Alt', 'E', editor.erase, () => (editor.erase = !editor.erase))}
  <label class="size" title={editor.tool === 'wand' ? 'How similar a colour must be' : 'Brush size ([ and ])'}>
    {#if editor.tool === 'wand'}
      <span>Range</span>
      <input type="range" min="0" max="1" step="0.01" value={editor.tolerance} aria-label="Colour range"
        oninput={(e) => editor.setTolerance(e.currentTarget.valueAsNumber)} />
    {:else}
      <span>Size</span>
      <input type="range" min="4" max="300" step="1" bind:value={editor.brush} aria-label="Brush size" disabled={editor.tool !== 'brush'} />
    {/if}
  </label>
  <span class="gap"></span>
  {@render tool('hatch', 'Keep the selection visible', 'M', editor.showSelection, () => (editor.showSelection = !editor.showSelection))}
  {@render tool('undo', 'Undo', 'Ctrl Z', null, () => editor.undo(), !editor.canUndo)}
  {@render tool('redo', 'Redo', 'Ctrl Shift Z', null, () => editor.redo(), !editor.canRedo)}
</nav>

<style>
  .tools { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 0; overflow: hidden; }
  button { flex: none; width: 40px; height: 40px; border-radius: 4px; color: var(--chalk-dim); }
  button:hover:enabled { background: var(--desk-raised); color: var(--chalk); }
  button.on { background: var(--paper); color: var(--ink); }
  .gap { flex: 1; }
  .size { display: grid; justify-items: center; gap: 6px; margin-top: 8px; color: var(--chalk-dim); font: 500 14px/1 var(--condensed); }
  input { accent-color: var(--paper); writing-mode: vertical-lr; direction: rtl; width: 20px; height: 120px; margin: 0; }
  input:disabled { opacity: 0.35; }

  @media (max-height: 520px) { input { height: 70px; } }
  @media (max-width: 720px) {
    .tools { flex-direction: row; gap: 2px; padding: 4px 8px; }
    button { width: 44px; height: 44px; }
    .size { flex: 1 1 60px; min-width: 40px; margin: 0 6px; }
    .size span { display: none; }
    input { writing-mode: horizontal-tb; direction: ltr; width: 100%; height: 28px; }
    .gap { display: none; }
  }
</style>

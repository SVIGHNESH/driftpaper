<script lang="ts">
  import { editor } from './editor.svelte';
  import { loadPlatform } from './platform';
  import Sheet from './ui/Sheet.svelte';
  import Stage from './ui/Stage.svelte';
  import Start from './ui/Start.svelte';
  import Tools from './ui/Tools.svelte';

  let picker: HTMLInputElement;
  let dragging = $state(false);

  loadPlatform().then(
    (p) => (editor.platform = p),
    (e) => editor.say(`Driftpaper could not reach the system: ${e}`, true),
  );

  const browse = () => picker.click();

  function picked() {
    const file = picker.files?.[0];
    picker.value = '';
    if (file) editor.open(file);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const file = e.dataTransfer?.files[0];
    if (file) editor.open(file);
  }

  function shortcut(e: KeyboardEvent) {
    const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
    if (typing || !editor.picture || editor.job) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') e.shiftKey ? editor.redo() : editor.undo();
      else if (key === 'y') editor.redo();
      else if (key === 's') editor.save();
      else if (key === 'o') browse();
      else return;
      e.preventDefault();
      return;
    }
    if (e.altKey) return;
    if (key === 'b') editor.tool = 'brush';
    else if (key === 'l') editor.tool = 'lasso';
    else if (key === 'w') editor.tool = 'wand';
    else if (key === 'e') editor.erase = !editor.erase;
    else if (key === 'p') editor.playing = !editor.playing;
    else if (key === 'm') editor.showSelection = !editor.showSelection;
    else if (key === '[') editor.brush = Math.max(4, Math.round(editor.brush / 1.2));
    else if (key === ']') editor.brush = Math.min(300, Math.round(editor.brush * 1.2) + 1);
    else if (key === 'delete' && editor.selected !== null) editor.remove(editor.selected);
  }
</script>

<svelte:window
  onkeydown={shortcut}
  ondragover={(e) => { e.preventDefault(); dragging = true; }}
  ondragleave={(e) => { if (!e.relatedTarget) dragging = false; }}
  ondrop={drop}
/>

<input bind:this={picker} type="file" accept="image/*,.drift" hidden onchange={picked} />

<main class={{ open: editor.picture, dragging }}>
  <Stage />
  {#if editor.picture}
    <Tools />
    <Sheet {browse} />
  {:else}
    <Start {browse} />
  {/if}
</main>

{#if editor.notice}
  <div class={['notice', { bad: editor.notice.bad }]} role={editor.notice.bad ? 'alert' : 'status'}>
    <span>{editor.notice.text}</span>
    <button onclick={() => (editor.notice = null)}>Dismiss</button>
  </div>
{/if}

<style>
  main {
    position: relative;
    display: grid;
    height: 100%;
    grid-template: 1fr / 1fr;
  }
  main > :global(.stage) { grid-area: 1 / 1; }
  main.open { grid-template: 'tools stage sheet' 1fr / 56px 1fr 340px; }
  main.open > :global(.stage) { grid-area: stage; }
  main > :global(.tools) { grid-area: tools; }
  main > :global(.sheet) { grid-area: sheet; }
  main.dragging::after {
    content: '';
    position: absolute;
    inset: 10px;
    border: 2px dashed var(--paper);
    border-radius: 6px;
    pointer-events: none;
  }
  .notice {
    position: fixed;
    left: 50%;
    bottom: 24px;
    z-index: 10;
    display: flex;
    gap: 18px;
    align-items: center;
    max-width: min(560px, calc(100vw - 24px));
    padding: 11px 16px;
    border-radius: 5px;
    background: var(--chalk);
    color: var(--ink);
    transform: translateX(-50%);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.35);
    animation: rise 180ms cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  /* Over the picture, so it never hides the buttons in the sheet. */
  @media (min-width: 721px) {
    main.open + .notice { left: calc(56px + (100vw - 396px) / 2); max-width: min(560px, calc(100vw - 396px - 24px)); }
  }
  .notice span { user-select: text; -webkit-user-select: text; overflow-wrap: anywhere; text-wrap: pretty; white-space: pre-line; }
  .notice.bad { background: #f3d3c8; }
  .notice button { flex: none; font-weight: 650; text-decoration: underline; text-underline-offset: 3px; }
  @keyframes rise { from { opacity: 0; transform: translate(-50%, 8px); } }

  @media (max-width: 720px) {
    main.open { grid-template: 'stage' 1fr 'tools' auto 'sheet' minmax(0, 46dvh) / 1fr; }
    .notice { bottom: auto; top: calc(12px + env(safe-area-inset-top)); width: calc(100vw - 24px); justify-content: space-between; }
  }
</style>

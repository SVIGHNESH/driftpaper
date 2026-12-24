<script lang="ts">
  import Icon from './Icon.svelte';

  let { label, value, min, max, text, change }: {
    label: string; value: number; min: number; max: number; text: string; change: (value: number) => void;
  } = $props();
</script>

<div class="stepper" role="group" aria-label={label}>
  <button aria-label={`Less: ${label}`} disabled={value <= min} onclick={() => change(value - 1)}><Icon name="minus" size={16} /></button>
  <output>{text}</output>
  <button aria-label={`More: ${label}`} disabled={value >= max} onclick={() => change(value + 1)}><Icon name="plus" size={16} /></button>
</div>

<style>
  .stepper { display: inline-flex; align-items: center; gap: 4px; justify-self: start; }
  button { width: 30px; height: 28px; border-radius: 4px; background: var(--paper-shade); }
  button:hover:enabled { background: var(--rule); }
  output { min-width: 40px; padding: 0 6px; text-align: center; font: 600 16px/1 var(--condensed); font-variant-numeric: tabular-nums; }
  @media (max-width: 720px) { button { width: 40px; height: 36px; } }
</style>

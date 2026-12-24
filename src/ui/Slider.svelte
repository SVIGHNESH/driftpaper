<script lang="ts">
  let { label, value, change }: { label: string; value: number; change: (value: number) => void } = $props();
</script>

<label>
  <span>{label}</span>
  <input type="range" min="0" max="1" step="0.01" {value} oninput={(e) => change(e.currentTarget.valueAsNumber)} />
  <output>{Math.round(value * 100)}</output>
</label>

<style>
  label { display: grid; grid-template-columns: 84px 1fr 30px; align-items: center; gap: 10px; min-height: 26px; }
  span { color: var(--ink-soft); }
  input { width: 100%; min-width: 0; margin: 0; accent-color: var(--ink); }
  output { text-align: right; font: 600 16px/1 var(--condensed); font-variant-numeric: tabular-nums; }
  @media (max-width: 720px) { label { min-height: 36px; } }
</style>

<script lang="ts" module>
  const paths = {
    brush: 'M16.5 3.5 9 11l-1 3 3-1 7.5-7.5a1.4 1.4 0 0 0-2-2ZM8 14c-1.8-.2-3 .8-3.2 2.200-.1.700-.6 1.100-1.300 1.300 2.500.700 5.200-.1 5.500-2.500',
    lasso: 'M10 3.500c4 0 7 2 7 4.600s-3 4.600-7 4.600-7-2-7-4.600 3-4.600 7-4.600ZM5.500 11.700c-1.200.7-1.500 2.300-.2 2.900 1.500.7 2.700-.9 1.500-2M6.300 14.700c.2 1-.2 2-1.300 2.800',
    wand: 'm3.500 16.500 8.500-8.500M14.500 2.500v3M14.500 9.500v2M10.500 5h2M16.500 5h2M17 9l-1-1M11.500 2.500l.8.800',
    erase: 'm8.500 16.500-5-5 8-8 5.500 5.500-7.500 7.500ZM6.800 8.200l5.500 5.500M8.500 16.500h8.500',
    undo: 'M7.500 4 3.500 8l4 4M3.500 8h8a5 5 0 0 1 0 9H8',
    redo: 'm12.500 4 4 4-4 4M16.500 8h-8a5 5 0 0 0 0 9H12',
    play: 'M6 3.500v13l10.500-6.500Z',
    pause: 'M6.500 4v12M13.500 4v12',
    hatch: 'M3.500 3.500h13v13h-13ZM3.500 10 10 3.500M3.500 16.500l13-13M10 16.500l6.500-6.500',
    fit: 'M3.500 7.500v-4h4M12.500 3.500h4v4M16.500 12.500v4h-4M7.500 16.500h-4v-4',
    eye: 'M2 10s3-5.500 8-5.500S18 10 18 10s-3 5.500-8 5.500S2 10 2 10ZM10 7.700a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600Z',
    hidden: 'M2 10s3-5.500 8-5.500S18 10 18 10s-3 5.500-8 5.500S2 10 2 10ZM4 16.500l12-13',
    trash: 'M4 5.500h12M8 5.500v-2h4v2M5.500 5.500l.7 11h7.600l.7-11M8.500 8.500v5M11.500 8.500v5',
    plus: 'M10 4v12M4 10h12',
    minus: 'M4 10h12',
    close: 'm5 5 10 10M15 5 5 15',
  } as const;
  export type IconName = keyof typeof paths;
</script>

<script lang="ts">
  let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>

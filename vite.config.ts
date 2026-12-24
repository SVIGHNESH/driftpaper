import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Hands the shaders to the Android wallpaper service, which compiles the same files. */
const shaders: Plugin = {
  name: 'android-shaders',
  generateBundle() {
    for (const file of ['quad.vert', 'drift.frag']) {
      this.emitFile({ type: 'asset', fileName: `shaders/${file}`, source: readFileSync(`src/engine/${file}`, 'utf8') });
    }
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [svelte(), ...(mode === 'android' ? [shaders] : [])],
  base: './',
  clearScreen: false,
  server: { port: 5183, strictPort: true, watch: { ignored: ['**/src-tauri/**', '**/android/**'] } },
  build: {
    target: 'es2022',
    outDir: mode === 'android' ? 'android/app/src/main/assets/web' : 'dist',
    emptyOutDir: true,
  },
  test: { include: ['tests/**/*.test.ts'] },
}));

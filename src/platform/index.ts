import type { Size } from '../engine/mask';

export interface VideoJob {
  name: string;
  size: Size;
  fps: number;
  /** Calls back with each frame in order. */
  render: (write: (frame: Uint8Array) => Promise<unknown>) => Promise<void>;
}

/** What the app can ask of the system it runs on. Missing methods mean "not here". */
export interface Platform {
  /** The wallpaper in use right now, if it is a still picture. */
  currentWallpaper?: () => Promise<File>;
  /** Installs a rendered loop as the wallpaper. */
  setVideoWallpaper?: (job: VideoJob) => Promise<string>;
  /** Installs a project as the wallpaper, drawn live by the system. */
  setLiveWallpaper?: (project: string) => Promise<string>;
  /** Writes a loop where the user chooses. Resolves to null if they cancel. */
  exportVideo?: (job: VideoJob) => Promise<string | null>;
  saveProject: (name: string, project: string) => Promise<string | null>;
}

declare global {
  interface Window {
    /** Injected by the Android app. */
    DriftpaperAndroid?: {
      begin(purpose: 'wallpaper' | 'save', name: string): void;
      append(chunk: string): void;
      /** Resolves the purpose and returns what to tell the user, if anything. */
      commit(): string;
    };
  }
}

export async function loadPlatform(): Promise<Platform> {
  if (window.DriftpaperAndroid) return (await import('./android')).android(window.DriftpaperAndroid);
  if ('__TAURI_INTERNALS__' in window) return (await import('./desktop')).desktop();
  return (await import('./browser')).browser;
}

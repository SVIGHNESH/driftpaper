import type { Platform } from './index';

const CHUNK = 512 * 1024;

export function android(bridge: NonNullable<Window['DriftpaperAndroid']>): Platform {
  // The bridge copies strings, so a project of several megabytes goes over in pieces.
  const send = async (purpose: 'wallpaper' | 'save', name: string, project: string) => {
    bridge.begin(purpose, name);
    for (let i = 0; i < project.length; i += CHUNK) bridge.append(project.slice(i, i + CHUNK));
    return bridge.commit();
  };
  return {
    setLiveWallpaper: (project) => send('wallpaper', 'wallpaper', project),
    saveProject: async (name, project) => (await send('save', name, project)) || null,
  };
}

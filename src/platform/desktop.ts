import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import type { Platform, VideoJob } from './index';

interface Environment {
  wallpaper: boolean;
  current: boolean;
}

interface Installed {
  still: string;
  note: string | null;
}

const fileName = (path: string) => path.split('/').pop() ?? path;

type Target = { kind: 'file'; path: string } | { kind: 'wallpaper'; name: string; replaces: string | null };

async function encode(job: VideoJob, target: Target): Promise<Installed | null> {
  await invoke('export_begin', { ...job.size, fps: job.fps, target });
  try {
    await job.render((frame) => invoke('export_frame', frame));
  } catch (error) {
    await invoke('export_cancel');
    throw error;
  }
  return invoke<Installed | null>('export_finish');
}

export async function desktop(): Promise<Platform> {
  const env = await invoke<Environment>('environment');
  const platform: Platform = {
    async saveProject(name, project) {
      const path = await save({ defaultPath: `${name}.drift`, filters: [{ name: 'Driftpaper project', extensions: ['drift'] }] });
      if (!path) return null;
      await invoke('save_project', { path, contents: project });
      return `Saved ${fileName(path)}`;
    },
  };
  platform.exportVideo = async (job) => {
    await invoke('ready', { forWallpaper: false });
    const path = await save({ defaultPath: `${job.name}.mp4`, filters: [{ name: 'Video', extensions: ['mp4'] }] });
    if (!path) return null;
    await encode(job, { kind: 'file', path });
    return `Exported ${fileName(path)}`;
  };
  if (env.wallpaper) {
    // Setting the same picture again while tuning it replaces the last try.
    const installed = new Map<string, string>();
    let noted = false;
    platform.setVideoWallpaper = async (job) => {
      // Rendering takes a while, so find out first whether anything is missing.
      await invoke('ready', { forWallpaper: true });
      const done = await encode(job, { kind: 'wallpaper', name: job.name, replaces: installed.get(job.name) ?? null });
      if (done) installed.set(job.name, done.still);
      const note = noted ? null : done?.note;
      noted ||= !!note;
      return note ? `Your wallpaper is now live. ${note}` : 'Your wallpaper is now live';
    };
  }
  if (env.current) {
    platform.currentWallpaper = async () => {
      const name = await invoke<string>('current_wallpaper_name');
      const bytes = await invoke<ArrayBuffer>('current_wallpaper');
      const type = /\.jpe?g$/i.test(name) ? 'image/jpeg' : '';
      return new File([bytes], name, { type });
    };
  }
  return platform;
}

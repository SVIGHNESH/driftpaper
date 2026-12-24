import type { Platform } from './index';

/** Plain browser, used while developing the editor. It can edit and save projects only. */
export const browser: Platform = {
  async saveProject(name, project) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([project], { type: 'application/json' }));
    link.download = `${name}.drift`;
    link.click();
    URL.revokeObjectURL(link.href);
    return `Saved ${name}.drift`;
  },
};

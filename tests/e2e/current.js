// Starts from the wallpaper in use, which the runner points at the given picture.
await press('Use current wallpaper');
await until(() => document.querySelector('.sheet'), 'the wallpaper to open');
await shot('current');

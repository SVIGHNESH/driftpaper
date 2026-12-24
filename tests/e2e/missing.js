// Without the add-on a desktop needs, the app says so before rendering. Run with --desktop KDE.
await openPicture(PICTURE, NAME);
await add('Flow');
await drag([[0.3, 0.8], [0.7, 0.8]], 1.6);
await press('Set as wallpaper');
await until(() => document.querySelector('.notice.bad'), 'instructions');
if (document.querySelector('.job')) throw new Error('It started rendering anyway');
await say('SAID ' + document.querySelector('.notice span').textContent);
await shot('missing');

// Sets a wallpaper twice through mpvpaper. Run with --desktop sway --keep 4, mpvpaper on PATH.
await openPicture(PICTURE, NAME);
const im = new Image(); im.src = PICTURE; await im.decode();
await add('Sway'); await press('Lasso');
await drag([[0.3, 0.3], [0.6, 0.3], [0.6, 0.7], [0.3, 0.7], [0.3, 0.3]], im.naturalWidth / im.naturalHeight);
await slide('Strength', 1);
document.querySelector('footer select').value = '1920';
document.querySelector('footer select').dispatchEvent(new Event('change', { bubbles: true }));
await press('Set as wallpaper');
const first = await finished();
if (!first.includes('--restore')) throw new Error(first);
await shot('note');
await press('Dismiss');
await press('Set as wallpaper');
const second = await finished();
if (second !== 'Your wallpaper is now live') throw new Error(second);
await sleep(5500);

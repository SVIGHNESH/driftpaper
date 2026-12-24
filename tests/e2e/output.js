// Project files survive a round trip, cancelling cleans up, and setting twice leaves one wallpaper.
const im = new Image(); im.src = PICTURE; await im.decode();
const A = im.naturalWidth / im.naturalHeight;
await openPicture(PICTURE, NAME);
await add('Sway');
await press('Lasso');
await drag([[0.3, 0.3], [0.6, 0.3], [0.6, 0.7], [0.3, 0.7], [0.3, 0.3]], A);
await slide('Strength', 0.8);
document.querySelector('footer select').value = '1920';
document.querySelector('footer select').dispatchEvent(new Event('change', { bubbles: true }));

await press('Set as wallpaper');
await sleep(1200);
await press('Cancel');
await until(() => !document.querySelector('.job'), 'the export to cancel');
if (document.querySelector('.notice.bad')) throw new Error('Cancelling showed an error');

for (let i = 0; i < 2; i++) {
  await until(() => !button('Set as wallpaper').disabled, 'the button');
  await press('Set as wallpaper');
  const said = await finished();
  if (!said.includes('live')) throw new Error(said);
  await press('Dismiss');
}

const base = NAME.replace(/\.[^.]+$/, '');
const written = (name) => invoke('e2e_read', { name }).then((b) => new TextDecoder('latin1').decode(b));
await press('Export MP4');
if (!(await finished()).startsWith('Exported')) throw new Error('The export did not finish');
if (!(await written(`${base}.mp4`)).slice(0, 32).includes('ftyp')) throw new Error('No video was written');
await press('Dismiss');
await press('Save project');
await until(() => document.querySelector('.notice')?.textContent.includes('Saved'), 'the project to save');
const project = await written(`${base}.drift`);
await say(`PROJECT ${(project.length / 1e6).toFixed(1)} MB`);
await openPicture('data:application/octet-stream;base64,' + btoa(project), 'content-1234');
// Opening clears the history, so this proves it is the project and not what was there before.
await until(() => button('Undo').disabled && !button('Save project').disabled, 'the project to open');
const strength = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Strength'))?.querySelector('output').textContent;
if (strength !== '80') throw new Error(`Strength came back as ${strength}`);
await until(() => !button('Set as wallpaper').disabled, 'the selection to come back');
await shot('reopened');
await openPicture('data:text/plain;base64,' + btoa('hello'), 'notes.txt');
await until(() => document.querySelector('.notice.bad'), 'a message about the wrong file');
await shot('wrong-file');
await sleep(5200);

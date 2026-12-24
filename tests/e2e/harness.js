// Injected into the real app window by run.py, ahead of a scenario.
// Drives the page the way a person would: real inputs, buttons and pointer events.
const invoke = window.__TAURI_INTERNALS__.invoke;
const say = (line, done = false) => invoke('e2e_report', { line, done });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Made-up pointers cannot be captured.
Element.prototype.setPointerCapture = () => {};
Element.prototype.hasPointerCapture = () => true;

async function until(check, what, ms = 8000) {
  const end = performance.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (performance.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(50);
  }
}
const button = (text) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith(text) || b.textContent.trim().startsWith(text));
async function press(text) {
  const b = await until(() => button(text), `button "${text}"`);
  if (b.disabled) throw new Error(`"${text}" is disabled`);
  b.click();
  await sleep(120);
}
/** Adds a motion through the chooser. */
async function add(motion) {
  if (!document.querySelector('.choose')) await press('Add a motion');
  [...document.querySelectorAll('.choose button')].find((b) => b.textContent.startsWith(motion)).click();
  await sleep(120);
}
async function shot(name) {
  await sleep(350);
  await say(`SHOT ${name}`);
  await sleep(650);
}
async function openPicture(url, name) {
  const [head, data] = url.split(',');
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const files = new DataTransfer();
  files.items.add(new File([bytes], name, { type: head.slice(5).split(';')[0] }));
  const input = await until(() => document.querySelector('input[type=file]'), 'the app to start');
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('.sheet'), 'the picture to open');
  await sleep(400);
}
/** Where a picture position (0..1) is on screen. Assumes the view is fitted. */
function onStage(u, v, aspect) {
  const r = document.querySelector('.stage').getBoundingClientRect();
  const margin = r.width < 600 ? 10 : 36;
  const w = Math.min(r.width - margin * 2, (r.height - margin * 2) * aspect);
  const h = w / aspect;
  return [r.left + (r.width - w) / 2 + u * w, r.top + (r.height - h) / 2 + v * h];
}
async function drag(points, aspect) {
  const stage = document.querySelector('.stage');
  const fire = (type, [x, y]) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX: x, clientY: y }));
  const at = points.map(([u, v]) => onStage(u, v, aspect));
  fire('pointerdown', at[0]);
  for (let i = 1; i < at.length; i++) {
    for (let k = 1; k <= 4; k++) fire('pointermove', [0, 1].map((c) => at[i - 1][c] + ((at[i][c] - at[i - 1][c]) * k) / 4));
    await sleep(8);
  }
  fire('pointerup', at.at(-1));
  await sleep(150);
}
async function slide(label, value) {
  const input = await until(() => [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(label))?.querySelector('input') ?? document.querySelector(`input[aria-label="${label}"]`), `slider "${label}"`);
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(120);
}
async function finished(ms = 170000) {
  await until(() => document.querySelector('.job') || document.querySelector('.notice'), 'the export to start');
  return until(() => !document.querySelector('.job') && document.querySelector('.notice span')?.textContent, 'the export to finish', ms);
}
window.addEventListener('error', (e) => say(`PAGE ERROR ${e.message}`));
window.addEventListener('unhandledrejection', (e) => say(`PAGE ERROR ${e.reason}`));

// Rasterises the Workola Beacon SVGs into the PNG icons Expo needs, using a local headless Chrome over the DevTools
// protocol (no new dependency). Run after generate-logo-assets.mjs:
//   node scripts/brand/rasterise-icons.mjs [path-to-chrome]
// Writes assets/icon.png (1024), assets/favicon.png (64), assets/android-icon-{foreground,background,monochrome}.png
// and docs/design/workola-logo-sheet.png.
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const CHROME = process.argv[2] ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9341;
const profile = join(tmpdir(), 'workola-rasterise');
rmSync(profile, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; let id = 0; const pending = new Map();
for (let i = 0; i < 60 && !ws; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const pg = l.find((t) => t.type === 'page'); if (pg) ws = new WebSocket(pg.webSocketDebuggerUrl); } catch {} await sleep(250); }
if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

async function render(html, w, h, out, transparent) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
  await send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(html).toString('base64') });
  await sleep(500);
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(out, Buffer.from(r.result.data, 'base64'));
  console.log('wrote', out);
}
const page = (svg, w, h, bg, pad) => `<!doctype html><html><body style="margin:0;background:${bg};width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center">${svg.replace(/width="\d+" height="\d+"/, `width="${w - pad * 2}" height="${h - pad * 2}"`)}</body></html>`;
const icon = readFileSync('assets/brand/workola-icon.svg', 'utf8');
const monoWhite = readFileSync('assets/brand/workola-icon-mono-white.svg', 'utf8');

await send('Page.enable');
await render(page(icon, 1024, 1024, '#FFFFFF', 110), 1024, 1024, 'assets/icon.png', false);
await render(page(icon, 64, 64, 'transparent', 2), 64, 64, 'assets/favicon.png', true);
await render(page(icon, 1024, 1024, 'transparent', 220), 1024, 1024, 'assets/android-icon-foreground.png', true); // inside the adaptive-icon safe zone
await render(`<!doctype html><html><body style="margin:0;background:#FFFFFF;width:1024px;height:1024px"></body></html>`, 1024, 1024, 'assets/android-icon-background.png', false);
await render(page(monoWhite, 1024, 1024, 'transparent', 220), 1024, 1024, 'assets/android-icon-monochrome.png', true);
// The review sheet (all themes and surfaces) as a picture for the docs.
await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setDefaultBackgroundColorOverride', {});
await send('Page.navigate', { url: pathToFileURL(resolve('docs/design/workola-logo-sheet.html')).href });
await sleep(700);
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
writeFileSync('docs/design/workola-logo-sheet.png', Buffer.from(shot.result.data, 'base64'));
console.log('wrote docs/design/workola-logo-sheet.png');
chrome.kill();
process.exit(0);

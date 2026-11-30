// Generates the static Workola Beacon assets from the SAME geometry and theme colours the app uses
// (src/brand/beaconGeometry.ts, src/theme/palettes.ts). Run: node scripts/brand/generate-logo-assets.mjs
// Writes SVGs to assets/brand/ and public/, plus docs/design/workola-logo-sheet.html (every theme x surface).
// PNG icons are rasterised from these SVGs by scripts/brand/rasterise-icons.mjs (headless Chrome).
import { mkdirSync, writeFileSync } from 'node:fs';

import { BEACON_PATHS, BEACON_VIEWBOX } from '../../src/brand/beaconGeometry.ts';
import { BEACON_MONO, THEMES, beaconColorsFor } from '../../src/theme/palettes.ts';

const FONT = "'Poppins', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
let seq = 0;

function markDefs(c, p) {
  const lin = (k, [a, b], x2, y2) => `<linearGradient id="${p}-${k}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  return `<defs>${lin('roof', c.roof, 0, 1)}${lin('lantern', c.lantern, 1, 0)}${lin('tower', c.tower, 0, 1)}${lin('base', c.base, 1, 0)}<linearGradient id="${p}-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.beam}"/><stop offset="0.55" stop-color="${c.beam}" stop-opacity="0.55"/><stop offset="1" stop-color="${c.beam}" stop-opacity="0"/></linearGradient></defs>`;
}
function markBody(p) {
  return `<path d="${BEACON_PATHS.beam}" fill="url(#${p}-beam)"/><path d="${BEACON_PATHS.roof}" fill="url(#${p}-roof)"/><path d="${BEACON_PATHS.lantern}" fill="url(#${p}-lantern)"/><path d="${BEACON_PATHS.tower}" fill="url(#${p}-tower)" fill-rule="evenodd"/><path d="${BEACON_PATHS.base}" fill="url(#${p}-base)"/>`;
}
const mono = (col) => ({ roof: [col, col], lantern: [col, col], tower: [col, col], base: [col, col], beam: col, wordmark: col });

/** Icon-only symbol (square). */
export function iconSvg(c, size = 512, title = 'Workola') {
  const p = `wk${++seq}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${BEACON_VIEWBOX.icon}" role="img" aria-label="${title}"><title>${title}</title>${markDefs(c, p)}${markBody(p)}</svg>`;
}
/** Horizontal lockup: lighthouse + wordmark (wordmark starts under the beam's tail, on the base line). */
export function horizontalSvg(c, height = 120) {
  const p = `wk${++seq}`;
  // Reference proportions: the wordmark starts where the base curve ends (x 104), cap height about half the mark,
  // baseline on the ground line (y 80), about 250 units wide; textLength keeps those proportions with any font.
  const w = 362;
  return `<svg xmlns="http://www.w3.org/2000/svg" height="${height}" width="${Math.round((height * w) / 98)}" viewBox="0 0 ${w} 98" role="img" aria-label="Workola"><title>Workola</title>${markDefs(c, p)}${markBody(p)}<text x="106" y="80" font-family="${FONT}" font-weight="800" font-size="66" textLength="252" lengthAdjust="spacingAndGlyphs" fill="${c.wordmark}">Workola</text></svg>`;
}

mkdirSync('assets/brand', { recursive: true });
const light = beaconColorsFor('violet', 'light');
const dark = beaconColorsFor('violet', 'dark');
const files = {
  'assets/brand/workola-logo-light.svg': horizontalSvg(light),
  'assets/brand/workola-logo-dark.svg': horizontalSvg(dark),
  'assets/brand/workola-logo-mono-white.svg': horizontalSvg(mono(BEACON_MONO.white)),
  'assets/brand/workola-logo-mono-dark.svg': horizontalSvg(mono(BEACON_MONO.dark)),
  'assets/brand/workola-icon.svg': iconSvg(light),
  'assets/brand/workola-icon-dark.svg': iconSvg(dark),
  'assets/brand/workola-icon-mono-white.svg': iconSvg(mono(BEACON_MONO.white)),
  'assets/brand/workola-icon-mono-dark.svg': iconSvg(mono(BEACON_MONO.dark)),
  'assets/brand/workola-sidebar-compact.svg': iconSvg(dark, 96),
  'public/favicon.svg': iconSvg(light, 64),
};
for (const [f, svg] of Object.entries(files)) writeFileSync(f, svg + '\n');

// Review sheet: every theme on a light page, on the dark navigation surface, and as the icon.
const rows = THEMES.map((t) => {
  const l = beaconColorsFor(t.id, 'light'); const d = beaconColorsFor(t.id, 'dark');
  return `<tr><th>${t.name}</th><td class="l">${horizontalSvg(l, 64)}</td><td class="d">${horizontalSvg(d, 64)}</td><td class="l">${iconSvg(l, 64)}</td><td class="d">${iconSvg(d, 64)}</td></tr>`;
}).join('');
const sheet = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Workola logo sheet</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;background:#F6F5FB;color:#19172C}table{border-collapse:separate;border-spacing:10px}th{text-align:left;font-size:14px;padding-right:12px}td{padding:14px 18px;border-radius:14px}td.l{background:#fff;border:1px solid #E7E4F0}td.d{background:#14112A}caption{text-align:left;font-weight:800;font-size:20px;margin-bottom:8px}.mono td{padding:14px 18px}</style></head><body>
<table><caption>Workola Beacon: theme-aware variants (generated from src/brand/beaconGeometry.ts)</caption><tr><th></th><th>Light surface</th><th>Dark surface</th><th>Icon (light)</th><th>Icon (dark)</th></tr>${rows}</table>
<table class="mono"><caption>Single-colour versions</caption><tr><td class="d">${horizontalSvg(mono(BEACON_MONO.white), 64)}</td><td class="l">${horizontalSvg(mono(BEACON_MONO.dark), 64)}</td><td class="d">${iconSvg(mono(BEACON_MONO.white), 64)}</td><td class="l">${iconSvg(mono(BEACON_MONO.dark), 64)}</td></tr></table>
</body></html>`;
mkdirSync('docs/design', { recursive: true });
writeFileSync('docs/design/workola-logo-sheet.html', sheet);
console.log(`wrote ${Object.keys(files).length} SVG assets and docs/design/workola-logo-sheet.html`);

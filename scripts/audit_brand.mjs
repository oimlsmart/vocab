#!/usr/bin/env node

/**
 * Brand and accessibility audit for a served /vocab/ build or the live
 * site. The gate for the branding work in docs/spec/goal.md: WCAG AA
 * contrast, visible focus, no horizontal overflow at 390px, and no
 * external requests other than the zone's analytics beacon.
 *
 * Usage:
 *   node docs/presentations/2026-12-viml-register/preview-proxy.mjs dist 8899 &
 *   node scripts/audit_brand.mjs http://localhost:8899/vocab
 *   node scripts/audit_brand.mjs https://vocab.oimlsmart.org/vocab
 *
 * Playwright loads from PLAYWRIGHT_MODULE, then the sibling concept-browser
 * checkout, then a local install.
 *
 * Contrast is measured on rendered text against its composited background
 * (semi-transparent layers are blended) in both color schemes. Failures
 * exit non-zero unless they fall in an exemption class below, each of
 * which is a WCAG exemption or a stated, owned gap:
 *   - separator glyphs (/, |, ·) and aria-hidden content: pure decoration
 *   - inactive controls (disabled / aria-disabled)
 * Marker glyphs (→, ✦, ◆, ❖, …) are held to the 3:1 non-text threshold.
 * Dataset-colored chips and counts were exempted while the package painted
 * them unreadably; concept-browser 0.8.12 (glossarist/concept-browser#309)
 * picks their text by measured contrast, so the exemption is gone.
 *
 * Third-party requests fail the gate, with one allowance: the Cloudflare
 * Web Analytics beacon (static.cloudflareinsights.com), which the zone
 * injects at the edge into every HTML response. Analytics is permitted
 * by owner direction (2026-12-08); the beacon is reported, not counted.
 * Nothing in the build may reference it — it is not in any repository.
 */

import { mkdirSync } from 'node:fs';

async function loadChromium() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    '/Users/mulgogi/src/glossarist/concept-browser/node_modules/playwright/index.mjs',
    'playwright',
  ].filter(Boolean);
  for (const c of candidates) {
    try { return (await import(c)).chromium; } catch { /* next candidate */ }
  }
  throw new Error('playwright not found: set PLAYWRIGHT_MODULE or npm i playwright');
}

const base = (process.argv[2] || 'http://localhost:8899/vocab').replace(/\/$/, '');
const origin = new URL(base).origin;
const SHOTS = process.argv[3]; // optional directory for light/dark/390 screenshots

const ROUTES = ['/', '/dataset/viml-2022/concept/1.01', '/about'];
const ROUTES_390 = [...ROUTES, '/ask', '/sparql', '/entities?register=vim-2012', '/conformance', '/search', '/dataset/vim-2012', '/agents'];
// Injected by the zone at the edge, not by the build (see the header).
const ANALYTICS_HOSTS = new Set(['static.cloudflareinsights.com']);
// First-party register API origin (features.apiBase); the front door serves
// the SPA from oimlsmart.org while the API lives on the worker host.
const API_HOSTS = new Set(['vocab.oimlsmart.org']);
const DECOR = new Set(['/', '|', '·', '•']); // separators: pure decoration, WCAG-exempt
const MARKERS = new Set(['→', '⟶', '✦', '◆', '❖', '▾', '▸']); // glyph markers: non-text, need 3:1

// Runs in the page: returns text nodes whose contrast is below WCAG AA.
const COLLECT = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
  const bgOf = (el) => {
    const layers = []; let e = el;
    while (e) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } e = e.parentElement; }
    let out = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) { const l = layers[i]; out = { r: l.r * l.a + out.r * (1 - l.a), g: l.g * l.a + out.g * (1 - l.a), b: l.b * l.a + out.b * (1 - l.a), a: 1 }; }
    return out;
  };
  const out = []; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const text = n.textContent.trim(); if (!text) continue;
    const el = n.parentElement; if (!el || el.closest('[aria-hidden="true"]')) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const fg = parse(cs.color); if (!fg || fg.a === 0) continue;
    const bg = bgOf(el);
    const size = parseFloat(cs.fontSize); const large = size >= 24 || (parseInt(cs.fontWeight, 10) >= 700 && size >= 18.66);
    const cr = ratio({ r: fg.r, g: fg.g, b: fg.b }, bg);
    const need = large ? 3 : 4.5;
    if (cr < need) {
      const key = cs.color + '|' + JSON.stringify(bg) + '|' + Math.round(size) + '|' + text;
      if (seen.has(key)) continue; seen.add(key);
      out.push({ text, color: cs.color, bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')', size: Math.round(size), cr: Number(cr.toFixed(2)), need,
        decor: new Set(DECOR).has(text), marker: new Set(MARKERS).has(text), inactive: !!el.closest('[disabled], [aria-disabled="true"]') });
    }
  }
  return out;
})()`.replace('DECOR', JSON.stringify([...DECOR])).replace('MARKERS', JSON.stringify([...MARKERS]));

function classify(f) {
  if (f.decor) return 'decor';
  if (f.marker) return 'marker';
  if (f.inactive) return 'inactive';
  return 'text';
}

const external = new Set();
const analytics = new Set();
const api = new Set();
const watch = (page) => page.on('request', (r) => {
  try {
    const u = new URL(r.url());
    if (u.origin === origin) return;
    const req = `${u.origin}${u.pathname}`;
    if (ANALYTICS_HOSTS.has(u.hostname)) analytics.add(req);
    else if (API_HOSTS.has(u.hostname)) api.add(req);
    else external.add(req);
  } catch { /* ignore */ }
});

const browser = await (await loadChromium()).launch();
const failures = [];
let focusTotal = 0;
let focusVisible = 0;

for (const dark of [false, true]) {
  const label = dark ? 'dark' : 'light';
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: dark ? 'dark' : 'light' });
  watch(page);
  for (const route of ROUTES) {
    await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const themeOk = await page.evaluate((d) => document.documentElement.classList.contains('dark') === d, dark);
    if (!themeOk) failures.push(`${label} ${route}: theme class does not match prefers-color-scheme`);
    const found = await page.evaluate(COLLECT);
    const buckets = { text: [], marker: [], inactive: [], decor: [] };
    for (const f of found) buckets[classify(f)].push(f);
    for (const f of buckets.text) failures.push(`${label} ${route}: ${f.cr}<${f.need} "${f.text.slice(0, 30)}" ${f.color} on ${f.bg} ${f.size}px`);
    for (const f of buckets.marker.filter((m) => m.cr < 3)) failures.push(`${label} ${route}: marker "${f.text}" below 3:1 (${f.cr}) ${f.color} on ${f.bg}`);
    console.log(`[${label}] ${route}: ${buckets.text.length} text failures, ${buckets.marker.length} markers, ${buckets.inactive.length} inactive, ${buckets.decor.length} separators`);
  }
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.screenshot({ path: `${SHOTS}/home-${label}.png` });
  }
  // Focus visibility on the landing page.
  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  const focus = await page.evaluate(() => {
    const els = [...document.querySelectorAll('a, button, input, select, textarea, [tabindex]')].filter((e) => e.offsetParent !== null).slice(0, 12);
    return els.map((e) => {
      e.focus();
      const cs = getComputedStyle(e);
      return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    });
  });
  focusTotal += focus.length;
  focusVisible += focus.filter(Boolean).length;
  if (focus.some((v) => !v)) failures.push(`${label}: a focused control has no visible focus indicator`);
  console.log(`[${label}] focus: ${focus.filter(Boolean).length}/${focus.length} visible`);
  await page.close();
}

// Horizontal overflow at 390px across the person-facing routes.
const narrow = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(narrow);
for (const route of ROUTES_390) {
  await narrow.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
  await narrow.evaluate(() => document.fonts.ready);
  await narrow.waitForTimeout(300);
  const r = await narrow.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const name = (el) => {
      const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      return `${el.tagName.toLowerCase()}${cls} right=${Math.round(el.getBoundingClientRect().right)}`;
    };
    const offenders = [];
    // every element, not just <main> — the header and footer are outside it
    for (const el of [document.documentElement, document.body, ...document.body.querySelectorAll('*')]) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.right > vw + 1) offenders.push(name(el));
    }
    return { scrollW: document.documentElement.scrollWidth, vw, count: offenders.length, offenders: offenders.slice(0, 5) };
  });
  const ok = r.scrollW <= r.vw && r.count === 0;
  if (!ok) failures.push(`390px ${route}: ${r.count} element(s) extend past the viewport (scrollWidth ${r.scrollW})${r.offenders.length ? ' — ' + r.offenders.join(' | ') : ''}`);
  console.log(`[390px] ${route}: ${ok ? 'ok' : 'OVERFLOW'}`);
}
if (SHOTS) {
  mkdirSync(SHOTS, { recursive: true });
  await narrow.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  await narrow.screenshot({ path: `${SHOTS}/home-390.png` });
}
await narrow.close();
await browser.close();

if (external.size) failures.push(`external requests: ${[...external].join(', ')}`);
console.log(`external requests: ${external.size ? [...external].join(', ') : 'none'}`);
console.log(`api requests (first-party register API): ${api.size ? [...api].join(', ') : 'none'}`);
console.log(`analytics beacons (allowed, edge-injected): ${analytics.size ? [...analytics].join(', ') : 'none'}`);

if (failures.length) {
  console.error('\nAUDIT FAILED:');
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('\nAUDIT PASSED');

#!/usr/bin/env node

/**
 * Post-build brand injection — make the built pages carry the OIML SMART
 * identity without any external CDN.
 *
 * What it does, per HTML file in dist/:
 *   1. Removes the Google Fonts tag block (preconnect x2, preload,
 *      noscript stylesheet). The browser package always emits one — for
 *      the consumer's `source: google` fonts, or its DM-fallback URL
 *      when no slot uses google (our case: we self-host, fonts/fonts.css).
 *      The goal forbids external CDNs on the public pages, so the link
 *      must not ship.
 *   2. Injects the same-origin stylesheet link for the self-hosted font
 *      kit (public/fonts/, copied from fonts/ by sync-public-assets.mjs).
 *   3. Injects the brand stylesheet (see below) as the last element of
 *      <head>, after the package stylesheet links, so it wins the cascade.
 *
 * The injected stylesheet has two parts.
 *
 * Part one — workarounds for glossarist/concept-browser defects, fixed
 * upstream in glossarist/concept-browser#308. Drop each rule once a
 * released concept-browser includes that change and package.json bumps
 * to it:
 *   a) Small-viewport overflow. The view containers are flex items of
 *      <main class="flex flex-col">; their `mx-auto` disables cross-axis
 *      stretch, so the browser sizes them to intrinsic min-content —
 *      wider than small viewports and clipped without any scroll.
 *      width:100% restores normal block sizing; max-w-* still caps them.
 *      Two components overflow for their own reasons: the series grid's
 *      420px track minimum, and the concept view-mode toolbar, which
 *      never wraps.
 *   b) Dark-mode accent contrast. applyBranding sets --brand-primary
 *      inline on <html>, which beats the package's `.dark` overrides, so
 *      dark mode renders the light-theme Brand Blue on dark surfaces
 *      (about 1.6:1). The brand's dark-theme stroke (Sky Blue #61b4ff)
 *      serves links/focus and Ocean Blue #017abe the primary buttons;
 *      both pass WCAG AA on the dark surfaces.
 *   c) Brand font slots ignored. Four showcase components hardcode the
 *      package's default faces ('DM Serif Display', 'DM Sans',
 *      'JetBrains Mono') instead of the --font-* slots; the visible ones
 *      are routed back to the slots here.
 *
 * Part two — brand alignment (stays):
 *   d) Muted ink contrast. The package's ink-300 (light 3.2:1, dark
 *      2.9:1) and dark ink-400 (4.0:1) carry labels and counts at
 *      9-12px; they are aligned to AA-compliant navy-slate values. The
 *      package also pins the dark ink utilities as literal !important
 *      colors, so those utilities are pinned to the same values.
 *   e) Accent. The package's decorative gold is not in the OIML SMART
 *      palette; its variables are mapped to the palette's warm accent
 *      (site-shell tokens.css --accent-3: amber-warm #d97706 and
 *      amber-deep #92400e on light, amber #fbbf24 on dark).
 *
 * The base path is read from site-config.yml (basePath).
 *
 * Idempotent (pages already carrying the injection are left untouched)
 * and self-verifying: after the pass every HTML file must carry the
 * font-kit link, and no Google Fonts tag may remain anywhere in dist/.
 */

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(repoRoot, 'dist');
const configText = readFileSync(resolve(repoRoot, 'site-config.yml'), 'utf8');
const basePath = (configText.match(/^base_path:\s*(\S+)/m)?.[1] ?? '').replace(/\/+$/, '');
const FONT_CSS_HREF = `${basePath}/fonts/fonts.css`;

const FONT_CSS_LINK = `<link rel="stylesheet" href="${FONT_CSS_HREF}">`;

// Part one — glossarist/concept-browser defect workarounds (a, b, c in the
// header comment; upstream glossarist/concept-browser#308). Drop each rule
// once a released concept-browser includes that change and the pin bumps.
const PACKAGE_DEFECT_CSS = `/* interim (package defect a): view containers must stretch, not size to
   intrinsic min-content — mx-auto on a flex item disables cross-axis stretch */
main.flex-col > div { width: 100%; }
.series-grid { grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)) !important; }
.concept-view > div:has(> [role="tablist"]) { flex-wrap: wrap; row-gap: 8px; }
/* interim (package defect b): dark-mode accent must use the brand dark-theme
   stroke; the runtime inline --brand-primary otherwise beats the .dark block */
html.dark { --brand-primary: #61b4ff !important; --brand-primary-rgb: 97, 180, 255 !important; --brand-dark: #017abe !important; }
/* interim (package defect c): showcase components hardcode the package's
   default faces; route them back to the brand font slots */
.series-section-title, .series-article-title, .series-title { font-family: var(--font-heading) !important; }
.series-section-sub, .series-article-meta, .timeline-status,
.series-meta, .series-compare, .series-concepts, .series-badge { font-family: var(--font-body) !important; }
.timeline-year, .series-key, .series-year, .series-ref { font-family: var(--font-mono) !important; }`;

// Part two — brand alignment (d, e in the header comment). Stays.
const BRAND_CSS = `/* brand (d): the package's muted ink steps fail WCAG AA on its own surfaces
   (ink-300 3.2:1 light, 2.9:1 dark; ink-400 4.0:1 dark). They carry labels and
   counts at 9-12px, so they take the darkest AA-compliant navy-slate values;
   the dark utilities are also pinned as literal !important colors upstream.
   html:root out-ranks the :root blocks of both package stylesheets. */
html:root { --color-ink-300: #5c6880; }
html.dark { --color-ink-300: #8d9bb4; --color-ink-400: #9aa3b8; }
html.dark .text-ink-300 { color: #8d9bb4 !important; }
html.dark .text-ink-400 { color: #9aa3b8 !important; }
/* brand (e): the package's decorative gold is not in the OIML SMART palette.
   Its variables map to the palette's warm accent (tokens.css --accent-3). */
html:root { --gold-accent: #d97706; --gold-accent-deep: #92400e; }
html.dark { --gold-accent: #fbbf24; --gold-accent-deep: #fbbf24; }
/* the edition-series glyph reads --group-kind-lineage-light in both themes
   (set inline from the package's colors.json; site-config colors.* is typed
   upstream but dropped by the build), so the dark value rides on -light */
html:root { --group-kind-lineage-light: #d97706 !important; --group-kind-lineage-dark: #fbbf24 !important; }
html.dark { --group-kind-lineage-light: #fbbf24 !important; }
.series-section { --hs-gold: #d97706 !important; --hs-gold-deep: #92400e !important; --hs-gold-tint: rgba(217, 119, 6, 0.12) !important; --hs-rule: #ddd2bd !important; --hs-timeline-border: rgba(0, 73, 150, 0.22) !important; }
html.dark .series-section { --hs-gold: #fbbf24 !important; --hs-gold-deep: #fbbf24 !important; --hs-gold-tint: rgba(251, 191, 36, 0.15) !important; --hs-rule: #1f3357 !important; --hs-timeline-border: rgba(97, 180, 255, 0.24) !important; --hs-ink-mute: #9aa3b8 !important; }
.series-card { --sc-gold: #d97706 !important; --sc-gold-deep: #92400e !important; --sc-rule: #ddd2bd !important; }
html.dark .series-card { --sc-gold: #fbbf24 !important; --sc-gold-deep: #fbbf24 !important; --sc-rule: #1f3357 !important; }
.timeline-mark { color: #001e41 !important; }
.badge[style*="184, 147, 90"] { background: rgba(217, 119, 6, 0.14) !important; color: #92400e !important; border-color: rgba(217, 119, 6, 0.40) !important; }
html.dark .badge[style*="184, 147, 90"] { background: rgba(251, 191, 36, 0.14) !important; color: #fbbf24 !important; border-color: rgba(251, 191, 36, 0.40) !important; }`;

const BRAND_CSS_ALL = `${PACKAGE_DEFECT_CSS}\n${BRAND_CSS}`;

const BRAND_BLOCK =
  `${FONT_CSS_LINK}\n    <style data-oiml-brand>\n${BRAND_CSS_ALL}\n    </style>`;

const GOOGLE_FONT_TAG =
  /<link[^>]*https:\/\/fonts\.(gstatic|googleapis)\.com[^>]*>|<noscript><link[^>]*https:\/\/fonts\.googleapis\.com[^>]*><\/noscript>/g;
const HAS_GOOGLE_TAG =
  /<link[^>]*https:\/\/fonts\.(gstatic|googleapis)\.com[^>]*>|<noscript><link[^>]*https:\/\/fonts\.googleapis\.com[^>]*><\/noscript>/;
const INJECTED_MARKER = 'data-oiml-brand';

function* walkHtml(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      yield* walkHtml(p);
    } else if (p.endsWith('.html')) {
      yield p;
    }
  }
}

if (!existsSync(distDir)) {
  console.error('inject-brand: dist/ not found — run the build first');
  process.exit(1);
}

let stamped = 0;
let already = 0;
let googleRemoved = 0;
let fragments = 0;

for (const file of walkHtml(distDir)) {
  let html = readFileSync(file, 'utf8');
  const before = html;

  const hadGoogle = GOOGLE_FONT_TAG.test(html);
  GOOGLE_FONT_TAG.lastIndex = 0;
  html = html.replace(GOOGLE_FONT_TAG, '');
  if (hadGoogle) googleRemoved++;

  if (!/<head>/i.test(html)) {
    // Not a served page — a build fragment such as favicon-links.html.
    fragments++;
  } else {
    if (html.includes(INJECTED_MARKER)) {
      already++;
    } else {
      // Last in <head>: the package stylesheet links precede this, so the
      // brand overrides win the cascade by source order.
      html = html.replace(/<\/head>/i, `    ${BRAND_BLOCK}\n  </head>`);
      stamped++;
    }
  }

  if (html !== before) writeFileSync(file, html);
}

const leftover = [];
const missing = [];
for (const file of walkHtml(distDir)) {
  const html = readFileSync(file, 'utf8');
  if (HAS_GOOGLE_TAG.test(html)) leftover.push(file);
  if (/<head>/i.test(html) && !html.includes('fonts/fonts.css')) missing.push(file);
}

if (leftover.length || missing.length) {
  console.error(`inject-brand FAILED:`);
  for (const f of leftover) console.error(`  Google Fonts tag remains: ${f}`);
  for (const f of missing) console.error(`  font kit link missing: ${f}`);
  process.exit(1);
}

console.log(
  `inject-brand: ${stamped} pages stamped (${already} already carried it, ${fragments} fragment(s) skipped), ` +
  `${googleRemoved} Google Fonts blocks removed, font kit at ${FONT_CSS_HREF}`,
);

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
 * The injected stylesheet is brand alignment; it stays:
 *   a) Muted ink. The package's ink steps are AA-compliant as of 0.8.12
 *      but slate-toned; they are aligned to the brand's navy-slate at the
 *      same AA values. The package also pins the dark ink utilities as
 *      literal !important colors, so those utilities are pinned to the
 *      same values here.
 *   b) Accent. The package's decorative gold is not in the OIML SMART
 *      palette; its variables are mapped to the palette's warm accent
 *      (site-shell tokens.css --accent-3: amber-warm #d97706 and
 *      amber-deep #92400e on light, amber #fbbf24 on dark), and the
 *      dark-theme primary buttons take Ocean Blue #017abe (branding
 *      dark_color is theme-independent by design, so dark mode needs its
 *      own value). The edition-series accent itself is re-accented through
 *      site-config colors.groupKind, a supported channel.
 *
 * Until 0.8.12 the stylesheet also carried workarounds for
 * glossarist/concept-browser defects (dark-mode accent, small-viewport
 * overflow, hardcoded faces — glossarist/concept-browser#308 and #309);
 * 0.8.12 carries those fixes and the workarounds are gone.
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

// Brand alignment (a, b in the header comment). Stays.
const BRAND_CSS = `/* brand (a): the package's muted ink steps are AA-compliant as of 0.8.12 but
   slate-toned; they are aligned to the brand's navy-slate at the same AA
   values. The dark utilities are pinned as literal !important colors
   upstream, so the utilities are pinned to the same values here.
   html:root out-ranks the :root blocks of both package stylesheets. */
html:root { --color-ink-300: #5c6880; }
html.dark { --color-ink-300: #8d9bb4; --color-ink-400: #9aa3b8; }
html.dark .text-ink-300 { color: #8d9bb4 !important; }
html.dark .text-ink-400 { color: #9aa3b8 !important; }
/* brand (b): the package's decorative gold is not in the OIML SMART palette.
   Its variables map to the palette's warm accent (tokens.css --accent-3);
   the edition-series accent itself is re-accented through site-config
   colors.groupKind. Dark-theme primary buttons take Ocean Blue. */
html:root { --gold-accent: #d97706; --gold-accent-deep: #92400e; }
html.dark { --gold-accent: #fbbf24; --gold-accent-deep: #fbbf24; }
html.dark { --brand-dark: #017abe !important; }
.series-section { --hs-gold: #d97706 !important; --hs-gold-deep: #92400e !important; --hs-gold-tint: rgba(217, 119, 6, 0.12) !important; --hs-rule: #ddd2bd !important; --hs-timeline-border: rgba(0, 73, 150, 0.22) !important; }
html.dark .series-section { --hs-gold: #fbbf24 !important; --hs-gold-deep: #fbbf24 !important; --hs-gold-tint: rgba(251, 191, 36, 0.15) !important; --hs-rule: #1f3357 !important; --hs-timeline-border: rgba(97, 180, 255, 0.24) !important; --hs-ink-mute: #9aa3b8 !important; }
.series-card { --sc-gold: #d97706 !important; --sc-gold-deep: #92400e !important; --sc-rule: #ddd2bd !important; }
html.dark .series-card { --sc-gold: #fbbf24 !important; --sc-gold-deep: #fbbf24 !important; --sc-rule: #1f3357 !important; }
.timeline-mark { color: #001e41 !important; }
/* brand (c): temporary 390px-overflow workaround for the package header —
   Linux font metrics render the Tools/language buttons ~4px wider than the
   fixed row can hold, pushing the theme toggle past the viewport. Tighten
   the header row's gaps below sm. REMOVE when the vocab pin bumps to a
   concept-browser release carrying the header gap fix (glossarist/
   concept-browser header-gap PR). */
@media (max-width: 639px) { header > div.h-14 { gap: 8px; } }`;

const BRAND_BLOCK =
  `${FONT_CSS_LINK}\n    <style data-oiml-brand>\n${BRAND_CSS}\n    </style>`;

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

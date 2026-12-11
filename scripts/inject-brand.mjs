#!/usr/bin/env node

/**
 * Post-build pass over dist/: no external font CDN, and the self-hosted kit.
 *
 * The package emits a Google Fonts tag block on every page (for its
 * google-source font slots, or its default-face URL when no slot uses
 * google). The goal forbids external CDNs on the public pages, so the block
 * is removed and the same-origin stylesheet link for the self-hosted font
 * kit (public/fonts/, copied from fonts/ by sync-public-assets.mjs) is
 * injected last in <head>.
 *
 * Until concept-browser 0.8.15 this pass also carried a brand-alignment
 * stylesheet (navy-slate ink steps, the palette's warm accent in place of
 * the package's gold, the series-card tokens, a 390px header workaround).
 * 0.8.15 carries the OIML SMART tokens and the narrower header gaps
 * upstream (glossarist/concept-browser#315, #316), so the stylesheet is
 * gone and the pass is purely: strip the CDN tags, link the kit.
 *
 * Idempotent (pages already carrying the injection are left untouched)
 * and self-verifying: after the pass every HTML file must carry the
 * font-kit link, and no Google Fonts tag may remain anywhere in dist/.
 *
 * The base path is read from site-config.yml (basePath).
 */

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(repoRoot, 'dist');
const configText = readFileSync(resolve(repoRoot, 'site-config.yml'), 'utf8');
const basePath = (configText.match(/^base_path:\s*(\S+)/m)?.[1] ?? '').replace(/\/+$/, '');
const FONT_CSS_HREF = `${basePath}/fonts/fonts.css`;

const INJECTED_MARKER = 'data-oiml-brand';
const BRAND_BLOCK = `<link rel="stylesheet" href="${FONT_CSS_HREF}" ${INJECTED_MARKER}>`;

const GOOGLE_FONT_TAG =
  /<link[^>]*https:\/\/fonts\.(gstatic|googleapis)\.com[^>]*>|<noscript><link[^>]*https:\/\/fonts\.googleapis\.com[^>]*><\/noscript>/g;
const HAS_GOOGLE_TAG =
  /<link[^>]*https:\/\/fonts\.(gstatic|googleapis)\.com[^>]*>|<noscript><link[^>]*https:\/\/fonts\.googleapis\.com[^>]*><\/noscript>/;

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
      // font faces are declared before first use.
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

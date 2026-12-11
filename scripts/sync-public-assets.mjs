#!/usr/bin/env node

/**
 * Pre-build asset sync — copy the repo's self-hosted font kit into the
 * build's public/ directory (public/ is a build output and is not
 * tracked; fonts/ is the tracked source of truth).
 *
 * The OIML SMART brand font stack (IBM Plex Sans / IBM Plex Mono /
 * Fraunces — see fonts/README and site-shell tokens.css) must be served
 * same-origin: the goal forbids external CDNs on the public pages, so
 * the kit ships in the repo and is copied here before the vite build
 * picks public/ up.
 *
 * Idempotent; mirrors the directory contents (stale files removed).
 */

import { cpSync, rmSync, readdirSync, existsSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(repoRoot, 'fonts');
const dest = resolve(repoRoot, 'public', 'fonts');

// The brand marks the deployment config references (the front door's
// footer sign-off rides the same build): logos/brand → public/logos/brand.
const brandSrc = resolve(repoRoot, 'logos', 'brand');
const brandDest = resolve(repoRoot, 'public', 'logos', 'brand');

if (!existsSync(src)) {
  console.error(`sync-public-assets: missing ${src}`);
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
const n = readdirSync(dest).length;
console.log(`sync-public-assets: ${n} entries → public/fonts/`);
rmSync(brandDest, { recursive: true, force: true });
cpSync(brandSrc, brandDest, { recursive: true });
console.log(`sync-public-assets: ${readdirSync(brandDest).length} marks → public/logos/brand/`);

#!/usr/bin/env node

/**
 * Post-build GCR packaging pass.
 *
 * A GCR (Glossarist Concept Repository) package is a ZIP archive holding
 * metadata.yaml, register.yaml, concepts/*.yaml and (when present)
 * bibliography.yaml and images/. This pass packages each dataset directory
 * that was built into dist/data/<id>/ into the standard GCR archive
 * dist/data/<id>/<id>.gcr, registers it in the dataset manifest's
 * bulkFormats (so the Downloads card and the Worker's
 * /v1/registers/{id}/exports/gcr serve the same artifact), and validates
 * the archive with the glossarist GCR validator.
 *
 * Deterministic: fixed ZIP entry dates and sorted entry order, so repeated
 * builds produce byte-identical archives.
 *
 * Self-verifying: a missing metadata.yaml, an invalid archive, or a
 * concept_count mismatch fails the build.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import yaml from 'js-yaml';
import { loadGcr, validateGcrPackage } from 'glossarist';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DATA = join(REPO, 'dist', 'data');
const DATASETS_DIR = join(REPO, 'datasets');
const ZIP_DATE = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));

function datasetIds() {
  if (!existsSync(DIST_DATA)) return [];
  return readdirSync(DIST_DATA)
    .filter((id) => existsSync(join(DIST_DATA, id, 'manifest.json')))
    .sort();
}

function filesUnder(dir, prefix) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path, `${prefix}${entry}/`));
    else out.push([`${prefix}${entry}`, path]);
  }
  return out;
}

function entriesFor(id) {
  const dir = join(DATASETS_DIR, id);
  const entries = [];
  for (const name of ['metadata.yaml', 'register.yaml', 'bibliography.yaml']) {
    const path = join(dir, name);
    if (existsSync(path)) entries.push([name, readFileSync(path)]);
  }
  if (!entries.some(([name]) => name === 'metadata.yaml')) {
    throw new Error(`datasets/${id}/metadata.yaml is missing — run node scripts/generate-gcr-metadata.mjs`);
  }
  const conceptsDir = join(dir, 'concepts');
  const conceptFiles = readdirSync(conceptsDir).filter((f) => f.endsWith('.yaml')).sort();
  for (const file of conceptFiles) {
    entries.push([`concepts/${file}`, readFileSync(join(conceptsDir, file))]);
  }
  const imagesDir = join(dir, 'images');
  if (existsSync(imagesDir) && statSync(imagesDir).isDirectory()) {
    for (const [name, path] of filesUnder(imagesDir, 'images/')) {
      entries.push([name, readFileSync(path)]);
    }
  }
  return entries;
}

const bulkExports = (() => {
  const path = join(REPO, 'site-config.yml');
  if (!existsSync(path)) return [];
  try {
    const config = yaml.load(readFileSync(path, 'utf8')) || {};
    return config.bulk_exports || [];
  } catch {
    return [];
  }
})();

async function packageDataset(id) {
  const entries = entriesFor(id);
  const zip = new JSZip();
  for (const [name, content] of entries) {
    zip.file(name, content, { date: ZIP_DATE, createFolders: false });
  }
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const pkg = await loadGcr(buffer);
  const result = await validateGcrPackage(pkg);
  const errors = result.errors.map((e) => e.message || String(e));
  const meta = await pkg.metadata();
  const ids = await pkg.conceptIds();
  if (meta && Number(meta.concept_count) !== ids.length) {
    errors.push(`metadata.yaml concept_count=${meta.concept_count} but archive has ${ids.length} concepts`);
  }
  const warnings = result.warnings.map((e) => e.message || String(e));
  if (errors.length > 0) {
    throw new Error(`${id}.gcr is not a valid GCR package:\n  ${errors.join('\n  ')}`);
  }
  for (const warning of warnings) console.warn(`  warning ${id}.gcr: ${warning}`);

  const target = join(DIST_DATA, id, `${id}.gcr`);
  writeFileSync(target, buffer);

  const manifestPath = join(DIST_DATA, id, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.bulkFormats)) manifest.bulkFormats = [];
  manifest.bulkFormats = manifest.bulkFormats.filter((f) => f.format !== 'gcr');
  if (bulkExports.length === 0 || bulkExports.includes('gcr')) {
    manifest.bulkFormats.push({ file: `${id}.gcr`, format: 'gcr', size: buffer.length });
  }
  writeFileSync(manifestPath, JSON.stringify(manifest));

  console.log(`${id}.gcr: ${ids.length} concepts, ${(buffer.length / 1024).toFixed(0)} KB`);
  return buffer.length;
}

if (!existsSync(DIST_DATA)) {
  console.error('build-gcr: dist/data/ not found — run the build first');
  process.exit(1);
}

const ids = datasetIds();
if (ids.length === 0) {
  console.error('build-gcr: no built datasets found in dist/data/');
  process.exit(1);
}

let total = 0;
for (const id of ids) {
  total += await packageDataset(id);
}
console.log(`\nPackaged ${ids.length} GCR archive(s), ${(total / 1024 / 1024).toFixed(1)} MB total.`);

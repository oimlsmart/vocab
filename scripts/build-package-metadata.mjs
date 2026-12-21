#!/usr/bin/env node

/**
 * Post-build package metadata pass (runs after build-gcr.mjs).
 *
 * For each built dataset in dist/data/<id>/ writes the corpus-download
 * metadata beside the distribution files:
 *
 *   - SHA256SUMS              sha256 checksums of the distribution files
 *   - datapackage.json        Frictionless Data Package descriptor
 *   - ro-crate-metadata.json  RO-Crate 1.1 metadata
 *   - dataset.jsonld          schema.org Dataset JSON-LD
 *
 * Deterministic: dates and identifiers come from datasets/<id>/metadata.yaml.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DATA = join(REPO, 'dist', 'data');
const DATASETS_DIR = join(REPO, 'datasets');
const CANONICAL_BASE = 'https://vocab.oimlsmart.org/vocab';
const MEDIATYPE = {
  gcr: 'application/zip',
  jsonld: 'application/ld+json',
  ttl: 'text/turtle',
  csv: 'text/csv',
};
const FORMAT = { gcr: 'zip', jsonld: 'jsonld', ttl: 'ttl', csv: 'csv' };

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function builtDatasetIds() {
  if (!existsSync(DIST_DATA)) return [];
  return readdirSync(DIST_DATA)
    .filter((id) => existsSync(join(DIST_DATA, id, 'manifest.json')))
    .sort();
}

function distributions(id) {
  const dir = join(DIST_DATA, id);
  const files = [`${id}.gcr`, `${id}.jsonld`, `${id}.ttl`, `${id}.csv`].filter((file) =>
    existsSync(join(dir, file)),
  );
  return files.map((file) => {
    const buffer = readFileSync(join(dir, file));
    const ext = file.split('.').pop();
    return {
      file,
      ext,
      bytes: buffer.length,
      sha256: sha256(buffer),
      mediaType: MEDIATYPE[ext] || 'application/octet-stream',
      format: FORMAT[ext] || ext,
    };
  });
}

function writeJson(path, data) {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

function datasetMetadata(id) {
  const path = join(DATASETS_DIR, id, 'metadata.yaml');
  if (!existsSync(path)) {
    throw new Error(`datasets/${id}/metadata.yaml is missing — run node scripts/generate-gcr-metadata.mjs`);
  }
  return yaml.load(readFileSync(path, 'utf8')) || {};
}

function contentUrl(id, file) {
  return `${CANONICAL_BASE}/data/${id}/${file}`;
}

for (const id of builtDatasetIds()) {
  const metadata = datasetMetadata(id);
  const base = (metadata.homepage || CANONICAL_BASE).replace(/\/+$/, '');
  const files = distributions(id);
  const dir = join(DIST_DATA, id);
  const created = metadata.created_at || '';

  // SHA256SUMS (sha256sum -c compatible)
  writeFileSync(
    join(dir, 'SHA256SUMS'),
    `${files.map((f) => `${f.sha256}  ${f.file}`).join('\n')}\n`,
  );

  writeJson(join(dir, 'datapackage.json'), {
    profile: 'data-package',
    name: id,
    id: metadata.uri || id,
    title: metadata.title,
    description: metadata.description,
    version: String(metadata.version || ''),
    created,
    homepage: base,
    keywords: metadata.tags || [],
    languages: metadata.languages || [],
    resources: files.map((f) => ({
      name: f.file.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase(),
      path: f.file,
      mediatype: f.mediaType,
      format: f.format,
      bytes: f.bytes,
      hash: `sha256:${f.sha256}`,
    })),
  });

  writeJson(join(dir, 'ro-crate-metadata.json'), {
    '@context': 'https://w3id.org/ro/crate/1.1/context',
    '@graph': [
      {
        '@id': 'ro-crate-metadata.json',
        '@type': 'CreativeWork',
        about: { '@id': './' },
        conformsTo: { '@id': 'https://w3id.org/ro/crate/1.1' },
      },
      {
        '@id': './',
        '@type': 'Dataset',
        name: metadata.title,
        description: metadata.description,
        identifier: metadata.uri || id,
        version: String(metadata.version || ''),
        datePublished: created,
        inLanguage: metadata.languages || [],
        keywords: metadata.tags || [],
        creator: { '@id': '#oiml' },
        publisher: { '@id': '#oiml' },
        hasPart: files.map((f) => ({ '@id': f.file })),
      },
      {
        '@id': '#oiml',
        '@type': 'Organization',
        name: metadata.owner || 'OIML',
      },
      ...files.map((f) => ({
        '@id': f.file,
        '@type': 'File',
        name: f.file,
        encodingFormat: f.mediaType,
        contentSize: f.bytes,
        sha256: f.sha256,
      })),
    ],
  });

  writeJson(join(dir, 'dataset.jsonld'), {
    '@context': 'https://schema.org/',
    '@type': 'Dataset',
    identifier: metadata.uri || id,
    name: metadata.title,
    description: metadata.description,
    version: String(metadata.version || ''),
    datePublished: created,
    inLanguage: metadata.languages || [],
    keywords: metadata.tags || [],
    creator: { '@type': 'Organization', name: metadata.owner || 'OIML' },
    publisher: { '@type': 'Organization', name: metadata.owner || 'OIML' },
    url: `${base}/dataset/${id}/`,
    distribution: files.map((f) => ({
      '@type': 'DataDownload',
      name: f.file,
      encodingFormat: f.mediaType,
      contentUrl: contentUrl(id, f.file),
      contentSize: f.bytes,
      sha256: f.sha256,
    })),
  });

  console.log(`${id}: wrote SHA256SUMS, datapackage.json, ro-crate-metadata.json, dataset.jsonld (${files.length} distributions)`);
}

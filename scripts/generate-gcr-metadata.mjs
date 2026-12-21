#!/usr/bin/env node

/**
 * Generate GCR (Glossarist Concept Repository) metadata.yaml for every
 * dataset directory under datasets/.
 *
 * A GCR dataset is metadata.yaml + register.yaml + concepts/*.yaml (+
 * bibliography.yaml and images/ when present). The metadata is derived from
 * register.yaml and the concept files; the output is deterministic (no clock
 * reads), so re-running the script over unchanged datasets writes identical
 * files.
 *
 * Run: node scripts/generate-gcr-metadata.mjs
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATASETS_DIR = join(REPO, 'datasets');
const GLOSSARIST_VERSION = JSON.parse(
  readFileSync(join(REPO, 'node_modules/glossarist/package.json'), 'utf8'),
).version;
const CREATED_AT = '2026-12-21T00:00:00Z';
const CREATED_BY = 'oimlsmart/vocab GCR packager';
const VERSION = '1.0.0';
const HOMEPAGE = 'https://vocab.oimlsmart.org/vocab';

function datasetDirs() {
  return readdirSync(DATASETS_DIR)
    .filter((name) => {
      const dir = join(DATASETS_DIR, name);
      return statSync(dir).isDirectory() && existsSync(join(dir, 'register.yaml'));
    })
    .sort();
}

function localizedDocs(docs) {
  return docs.slice(1).filter((doc) => {
    if (!doc || typeof doc !== 'object') return false;
    const data = doc.data || {};
    return doc.language_code || data.language_code;
  });
}

function hasSources(data) {
  if (Array.isArray(data.sources) && data.sources.length > 0) return true;
  for (const key of ['definition', 'notes', 'examples']) {
    for (const entry of data[key] || []) {
      if (entry && typeof entry === 'object' && Array.isArray(entry.sources) && entry.sources.length > 0) {
        return true;
      }
    }
  }
  return false;
}

function describe(register) {
  const description = register.description;
  if (typeof description === 'string') return description;
  if (description && typeof description === 'object') {
    return description.eng || Object.values(description)[0] || '';
  }
  return '';
}

function datasetMetadata(id, dir) {
  const register = yaml.load(readFileSync(join(dir, 'register.yaml'), 'utf8')) || {};
  const conceptsDir = join(dir, 'concepts');
  const files = existsSync(conceptsDir)
    ? readdirSync(conceptsDir).filter((f) => f.endsWith('.yaml')).sort()
    : [];

  const languages = new Set();
  const byStatus = {};
  let withDefinitions = 0;
  let withSources = 0;

  for (const file of files) {
    const docs = yaml.loadAll(readFileSync(join(conceptsDir, file), 'utf8'));
    const locals = localizedDocs(docs);
    let conceptHasDefinition = false;
    let conceptHasSources = false;
    for (const doc of locals) {
      const data = doc.data || {};
      const lang = doc.language_code || data.language_code;
      if (lang) languages.add(lang);
      const status = doc.entry_status || data.entry_status || 'unknown';
      byStatus[status] = (byStatus[status] || 0) + 1;
      if (Array.isArray(data.definition) && data.definition.length > 0) conceptHasDefinition = true;
      if (hasSources(data)) conceptHasSources = true;
    }
    if (conceptHasDefinition) withDefinitions += 1;
    if (conceptHasSources) withSources += 1;
  }

  const sortedLanguages = [...languages].sort();
  const uri = (Array.isArray(register.urn_aliases) && register.urn_aliases[0])
    || (register.urn ? `${register.urn}*` : undefined);

  const metadata = {
    shortname: id,
    version: VERSION,
    title: register.ref || id,
    description: describe(register),
    owner: register.owner,
    tags: register.tags || [],
    concept_count: files.length,
    languages: sortedLanguages,
    created_at: CREATED_AT,
    created_by: CREATED_BY,
    glossarist_version: GLOSSARIST_VERSION,
    schema_version: String(register.schema_version || '3'),
    uri,
    uri_prefix: register.urn,
    statistics: {
      total_concepts: files.length,
      languages: sortedLanguages,
      concepts_with_definitions: withDefinitions,
      concepts_with_sources: withSources,
      concepts_by_status: byStatus,
    },
    homepage: HOMEPAGE,
    repository: register.source_repo || 'https://github.com/oimlsmart/vocab',
  };
  if (!metadata.owner) delete metadata.owner;
  if (!metadata.uri) delete metadata.uri;
  if (!metadata.uri_prefix) delete metadata.uri_prefix;
  if (metadata.tags.length === 0) delete metadata.tags;

  return metadata;
}

let written = 0;
for (const id of datasetDirs()) {
  const dir = join(DATASETS_DIR, id);
  const metadata = datasetMetadata(id, dir);
  const content = `---\n${yaml.dump(metadata, { lineWidth: -1, noRefs: true })}`;
  const target = join(dir, 'metadata.yaml');
  const previous = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (previous !== content) {
    writeFileSync(target, content);
    written += 1;
  }
  console.log(`${id}: ${metadata.concept_count} concepts, ${metadata.languages.join('+') || 'no languages'}`);
}
console.log(`\n${written} metadata.yaml file(s) written.`);

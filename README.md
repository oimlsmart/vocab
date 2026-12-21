# VIML — International Vocabulary of Legal Metrology

[![Deploy](https://github.com/oimlsmart/vocab/actions/workflows/build_deploy.yml/badge.svg)](https://github.com/oimlsmart/vocab/actions/workflows/build_deploy.yml)

Online terminology browser for the OIML vocabularies (VIM/VIML editions and the OIML Complete Vocabulary). Canonical: [vocab.oimlsmart.org/vocab](https://vocab.oimlsmart.org/vocab/) (Cloudflare Worker + R2); [oimlsmart.github.io/vocab](https://oimlsmart.github.io/vocab/) is a static mirror. How the system works: [docs/spec/architecture.md](docs/spec/architecture.md).

Built with the [Glossarist Concept Browser](https://github.com/glossarist/concept-browser) — a statically deployable SPA for browsing terminology datasets.

## Contents

- [Repository structure](#repository-structure)
- [Dataset](#dataset)
- [Building locally](#building-locally)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Updating the dataset](#updating-the-dataset)

## Repository structure

```
vocab/├── site-config.yml          Site configuration (branding, features, dataset, base path)
├── about.md                 About page (English)
├── about-fra.md             About page (French)
├── viml-glossarist/         Glossarist v3 dataset (source of truth)
│   ├── register.yaml        Dataset metadata and concept list
│   └── concepts/            135 concept YAML files
├── logos/                    OIML logo files (SVG, light/dark variants)
│   └── brand/                Current-generation OIML SMART marks (icon and vocab variants)
├── fonts/                    Self-hosted OIML SMART web fonts (WOFF2, fonts.css, OFL licenses)
├── scripts/                  Build passes (inject-robots, inject-brand, sync-public-assets, audit_brand)
│                             and Ruby dataset scripts
└── .github/workflows/
    └── build_deploy.yml     CI: build + deploy to GitHub Pages
```

Build artifacts (gitignored): `dist/`, `public/`, `.datasets/`, `node_modules/`.

## Dataset

The `viml-glossarist/` directory contains the Glossarist v3 dataset with **135 concepts** covering all sections of OIML V 1:2022:

| Section | Topics |
|---------|--------|
| 0 | General concepts |
| 1 | Measurement |
| 2 | Measurement results |
| 3 | Measuring instruments |
| 4 | Legal metrology — General terms |
| 5 | Legal metrology — Metrological control |
| 6 | Legal metrology — Bodies, marks, certificates |
| A | Conformity assessment |

Each concept is a YAML file with English and French designations, definitions, notes, examples, and source references.

### GCR dataset format

Every `datasets/<id>/` directory is a GCR (Glossarist Concept Repository) dataset in the Glossarist v3 schema: `metadata.yaml` (GCR package metadata), `register.yaml`, `concepts/*.yaml`, `bibliography.yaml`, plus optional `images/`. GCR is the first-class dataset format — the validator checks the GCR metadata against the concepts and register, and the build packages each dataset into the standard GCR ZIP `dist/data/<id>/<id>.gcr` (also registered in the dataset manifest's `bulkFormats` and served as the register's `gcr` export). See `docs/spec/architecture.md`, "Datasets are the source of truth".

## Building locally

Prerequisites: Node.js 20+

```sh
npm install
npm run build
```

`npm run build` copies the self-hosted font kit into `public/fonts/`, runs `concept-browser build` (which reads `site-config.yml`, generates the static data from the datasets' `localPath`s and builds the SPA into `dist/`), then applies post-build passes: `scripts/build-gcr.mjs` (packages each built dataset as a GCR archive at `dist/data/<id>/<id>.gcr` and validates it), `scripts/build-package-metadata.mjs` (writes `SHA256SUMS`, Frictionless `datapackage.json`, RO-Crate `ro-crate-metadata.json` and schema.org `dataset.jsonld`), `scripts/inject-robots.mjs` and `scripts/inject-brand.mjs`. The brand pass removes the package's Google Fonts tags, links the same-origin font kit and injects the brand stylesheet (see `docs/spec/architecture.md`, "Branding and accessibility").

To preview the build:

```sh
npm run preview
```

## Configuration

All configuration is in `site-config.yml`. Key fields:

```yaml
basePath: /vocab/               # Subpath for GitHub Pages deployment

datasets:
  - id: viml
    localPath: viml-glossarist       # Dataset source directory
    ref: "OIML V 1:2022"            # Publication reference (shown in sidebar provenance)
    owner: OIML
    sourceRepo: https://github.com/oimlsmart/vocab

branding:
  primaryColor: "#004996"       # OIML SMART Brand Blue
  fonts:                        # Fraunces / IBM Plex Sans / IBM Plex Mono, source: local
    body:
      family: IBM Plex Sans
      source: local
  logo:                         # the build copies these to public/logos/ and swaps them by theme
    localPath: logos/brand/oiml-logo_icon-light.svg
    localLight: logos/brand/oiml-logo_icon-light.svg
    localDark: logos/brand/oiml-logo_icon-dark.svg
  favicon: logos/brand/oiml-logo_icon-light.svg
```

- **`basePath`** — sets the URL subpath for GitHub Pages. No `BASE_PATH` env var needed.
- **`localPath`** — points to the local dataset directory. No `DATASET_SOURCE_*` env var needed.
- **`ref`** — publication reference shown in the sidebar provenance section.
- **Branding** — OIML SMART marks for light/dark mode, palette colors, and the self-hosted font kit in `fonts/` (no font CDN; `source: google` would load one).

The site supports English and French UI (`uiLanguages` in config). About pages are provided in both languages (`about.md`, `about-fra.md`).

## Deployment

Pushing to `main` triggers the GitHub Actions workflow (`.github/workflows/build_deploy.yml`):

1. Checks out the repo
2. Installs `@glossarist/concept-browser` from npm
3. Runs `npm run build` (the build plus the robots and brand passes)
4. Deploys `dist/` to GitHub Pages

All configuration comes from `site-config.yml` — the only env var is `GITHUB_TOKEN`.

## Updating the dataset

Datasets under `datasets/**/*.yaml` are authoritative — human editors curate them by hand, one entry at a time. To fix data, edit the YAML directly with surgical changes.

Each dataset's `metadata.yaml` is derived from `register.yaml` and the concept files; after adding, removing, or re-localizing concepts, regenerate it with `npm run gcr:metadata` (the validator fails when metadata and concepts disagree).

The active `scripts/` directory contains only read-only tools:
- `scripts/validate_datasets.rb` — CI gate, invariant checking
- `scripts/compare_viml_1968_index.rb` — read-only comparison
- `scripts/match_supersedes.rb` — find supersedes relationships (default `--dry-run`)
- `scripts/ocr_pdf_glm.rb` — GLM-OCR driver for any source PDF (auto-splits >100p)

The original one-shot scrapers that seeded each edition live in `scripts/historical/` for provenance only. **Do not re-run them** — they would overwrite editor-curated entries. See `scripts/historical/README.md`.

## License

Copyright OIML. All terminology content is sourced from OIML publications.

## Build notes (2026-11-28)

- **concept-browser version**: package.json pins the published `^0.7.143` (relation graph view + curation queues + tree/facet navigation, concept-browser#262/#263/#267). The generator banner `Generating Glossarist vocabulary browser data (concept-browser v…)`, the per-register `Curation queues:` lines, and per-register `navigation.json` / `relation-graph.json` / `curation.json` only appear when the repo-local copy actually runs.
- **Run generate via `npm run generate`** (the repo-local bin) — and verify the banner version matches `node_modules/@glossarist/concept-browser/package.json`. Two silent-shadowing mechanisms produce a stale site with no error:
  1. A bare `concept-browser generate` resolves to a GLOBAL binary if one is installed (e.g. a mise-managed concept-browser@0.7.140), which predates the graph/curation features, lacks the 0.7.141 worker pool + emission cache (slow), and hangs after `Emitted versions graph` with no exit. Check with `which -a concept-browser`.
  2. The published 0.7.143 tarball ships `cli/index.mjs` as mode 0644 (glossarist/concept-browser#269 fixes this for future releases). npm chmods the `.bin` link target only when it CREATES the symlink, so a re-install that reuses the existing symlink (e.g. flipping the pin from the git interim to the published version) leaves the new target non-executable → `Permission denied` → the shell silently falls through to the same global binary as (1). Repair an existing install with `chmod +x node_modules/@glossarist/concept-browser/cli/index.mjs`.
  3. A stale lockfile resolution silently keeps building the OLD code even after the pin flips: npm trusts the lock's `resolved` URL whenever the recorded version satisfies the spec range, so #131's flip to `^0.7.143` kept installing the git interim (the lock entry still said `git+ssh://…#ad0a276`) until the entry was regenerated to the registry tarball. After any pin flip, check `node_modules/@glossarist/concept-browser/scripts/generate-data.js` actually carries the features the pin claims (e.g. `grep -c buildNavigationIndex` for tree/facet navigation).
- **Order**: `npm run build` (the full pipeline) runs generate → edges in the correct order; if you run the phases manually, edges must come AFTER generate so relation graphs and labels match freshly generated concepts.

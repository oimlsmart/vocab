# Architecture — how the OIML vocabulary systems work

A living specification (2026-12-07). If the code and this document disagree,
fix the code or the document in the same PR. Companion: `goal.md` (what the
service is for and the rules it must follow).

## The system in one paragraph

`vocab.oimlsmart.org` is one Cloudflare Worker origin. It serves the
person-readable browser from immutable per-build trees in R2, the machine
surfaces (REST, SPARQL, MCP, RDF identifiers, credentials, catalogs) from its
own code plus a D1 index, and a server-rendered front door at `/`. Dataset
YAML in this repository is the source of truth; everything served is a
build artifact of it.

## Repos and responsibilities

| Repo | Role |
|---|---|
| `oimlsmart/vocab` (this repo) | Source of truth for the VIM/VIML edition lineage and the OIML Complete Vocabulary datasets (Glossarist v3 YAML), `site-config.yml` for the browser build, content pages, and the presentation deck (`docs/presentations/`). Not a software repo. |
| `glossarist/concept-browser` | The npm package that renders the site (Vue 3 SPA, statically built). This repo pins it in `package.json`; CI always builds with the released npm version. |
| `glossarist/glossarist-server` | The serving worker and everything machine-facing: ingest tooling, D1 index, R2 layout, REST/SPARQL/MCP/ask, credentials, catalogs, the root home page, plus `docs/EVIDENCE.md` and the ADRs. |
| `glossarist/cie-eilv` | The CIE International Lighting Vocabulary tenant (mounted at `/cie/`). |
| SI tenants | `si-units`, `si-quantities`, `si-reference` — built from unitsdb data with QUDT typing, ingested as their own registers. |
| `www.oimlsmart.org` | The organization's GitHub Pages site; `/vocab/` there is a static mirror. The canonical origin is `vocab.oimlsmart.org`. |

## The canonical base

One base for site, data and API: `https://vocab.oimlsmart.org/vocab`. The
`uri_base` in `site-config.yml` drives it and everything regenerates from
that field: JSON-LD/Turtle/TBX identifiers, the sitemap, canonical meta,
`/id/` 303 targets, DCAT/PROV IRIs, SPARQL result IRIs. Never introduce a
second base.

## Build → serve pipeline

1. **Site build.** `npm run build` (this repo) → `scripts/sync-public-assets.mjs`
   (copies the self-hosted font kit `fonts/` → `public/fonts/`), then
   `concept-browser build` with `base_path: /vocab/`, then post-build
   passes over `dist/`: `scripts/build-gcr.mjs` (packages each built GCR
   dataset into `dist/data/<id>/<id>.gcr` and validates it),
   `scripts/build-package-metadata.mjs` (writes the corpus-download
   descriptors — `SHA256SUMS`, `datapackage.json` (Frictionless),
   `ro-crate-metadata.json` (RO-Crate 1.1) and `dataset.jsonld`
   (schema.org Dataset) — beside the distributions), then
   `scripts/inject-robots.mjs` and `scripts/inject-brand.mjs` (brand
   stylesheet and same-origin font link, Google Fonts tags removed — see
   "Branding and accessibility"). CI validates the datasets
   (`scripts/validate_datasets.rb`) and builds on every push and PR.
2. **Upload.** The built tree goes to R2 under
   `builds/<build-id>/site/vocab/…` via glossarist-server's
   `scripts/upload-site-mount.mjs` (batched through the worker's
   `/admin/upload` route — the whole directory, assets and data alike).
3. **Ingest.** glossarist-server's
   `scripts/ingest.mjs --data <this repo>/dist/data --site <this repo>/dist
   --ontologies <concept-model dist> --build-id <id> --push
   [--r2-via <worker-url>]` writes the D1 index and the R2 aggregates
   (including each register's `<id>.gcr` package, served by
   `/v1/registers/{id}/exports/gcr`). For
   multi-tenant deployments every tenant is uploaded with `--no-switch`
   first; one final ingest run then flips the serving switch (KV build id),
   so the origin never serves a half-populated build. Before the flip the
   ingest's parity gate compares the new build against the currently served
   one — every declared mount (`SITE_MOUNTS` in the deployment's wrangler
   vars) and the ontologies must be present, or the run refuses to switch
   and names what is missing. The deployment manifest itself (mounts,
   browser mount, canonical origin) rides the wrangler config's vars; the
   server source carries no deployment topology.
4. **Serving.** The worker maps `/vocab` (and `/cie`) onto the build's site
   trees. Extension-less routes fall back to the SPA shell with 200; a
   missing file with an extension stays 404. `/v1`, `/sparql`, `/mcp`,
   `/id`, `/dcat`, `/prov`, `/ontologies`, `/conformance`, `/profile` are
   API paths; `/` is the server-rendered front door (glossarist-server
   `src/home.ts`, ADR 0006) built live from the register catalog.

GitHub Pages has been retired: production is the Worker at
`vocab.oimlsmart.org` (and its `/vocab` mount behind `www.oimlsmart.org`).

## Machine surfaces (read-only unless stated)

- **REST `/v1/*`** — described by OpenAPI 3.1 at `/openapi.json`: registers,
  concepts, diacritic-insensitive search, semantic search grounded in each
  entry's designation and definition (a `register` metadata filter, backed by
  a Vectorize metadata index), relations, lineage, editions, sources,
  per-register exports (`jsonld`, `turtle`, `csv`, `gcr`).
- **SPARQL `/sparql`** — a read-only 1.1 subset, cost-limited; SELECT/ASK
  return SPARQL-JSON, CONSTRUCT returns Turtle; human console at
  `/vocab/sparql`.
- **MCP `/mcp`** — Model Context Protocol for agents; the tool list is
  fetched live by the agents page; transport described by `/asyncapi.json`.
- **Ask `/v1/ask`** (page: `/vocab/ask`) — retrieval first, a budgeted cited
  answer second, an honest refusal for off-register questions.
- **Identifiers `/id/{register}/concept/{uuid}`** — 303 to the published
  artifacts; this is the FAIR identifier surface.
- **Catalogs** — `/dcat` (DCAT 3), `/prov` (PROV-O build provenance),
  `/ontologies` (GLOSS OWL and the `gloss-shacl` shapes every release is
  validated against), `/conformance` (self-checked claims), `/profile`.
- **Credentials** — entry and entity credentials (W3C VC), issuer keys at
  `/v1/keys`, verification by POST and in the browser pages.
- **For agents** — `/llms.txt`, `/llms-full.txt`.

## Registers served (16, ≈10,624 concepts)

VIML 1968/2000/2013/2022 and VIM 1984/1984-Cor.1/1993/2007/2010/2012 plus
`oiml-complete` (this repo); `si-units`, `si-quantities`, `si-reference`
(units tenant); `cie-2011`, `cie-2020` (CIE tenant). Five-plus languages.

## Datasets are the source of truth (GCR first class)

`datasets/<id>/` is a **GCR (Glossarist Concept Repository)** dataset in the
Glossarist v3 schema: `metadata.yaml` (GCR package metadata),
`register.yaml`, `concepts/*.yaml` (managed multi-document concept files),
`bibliography.yaml`, and optional `images/`. GCR is first-class throughout
the pipeline:

- `scripts/generate-gcr-metadata.mjs` (`npm run gcr:metadata`) derives
  `metadata.yaml` from `register.yaml` and the concepts (shortname, version,
  title, description, uri/uri_prefix, statistics, languages, concept_count).
- `scripts/validate_datasets.rb` validates the GCR metadata against the
  concepts and register (required fields, shortname, concept_count,
  statistics.total_concepts, languages, schema_version) in addition to the
  v3 concept and relation invariants.
- `scripts/build-gcr.mjs` packages each built dataset as the standard GCR
  ZIP `dist/data/<id>/<id>.gcr` (metadata.yaml + register.yaml +
  bibliography.yaml + concepts/), validates it with the glossarist GCR
  validator, and registers it in the dataset manifest's `bulkFormats` so
  the dataset page's Downloads card offers it. The archive is deterministic
  (fixed entry dates, sorted entries).
- glossarist-server's ingest copies `<id>.gcr` into the build's R2
  aggregates, so `/v1/registers/{id}/exports/gcr` returns the same package
  (the `gcr` format listed in the API and the conformance report).
- `scripts/build-package-metadata.mjs` writes the corpus-download
  descriptors beside the distributions in `dist/data/<id>/`:
  `SHA256SUMS`, a Frictionless `datapackage.json`, an RO-Crate 1.1
  `ro-crate-metadata.json` and a schema.org `dataset.jsonld` (with each
  distribution's SHA-256 and size). SWHIDs and DOIs remain owner-gated
  (archival / DOI registration).

Edition lineage (supersedes/equivalent edges) is encoded in the datasets
themselves; the ingest reads it and nothing else derives it.
`scripts/historical/` seeded the editions once — do not re-run those.

## Branding and accessibility (the browser build)

The browser carries the OIML SMART identity (guide:
`oimlsmart/branding/BRANDING.txt`; web tokens:
`site-shell/src/styles/tokens.css`). Since concept-browser 0.8.15 the
package itself carries those tokens as its defaults — the navy ink ramp,
cream paper, the site-shell dark ramp, Brand Blue / amber accents, and
the Fraunces / IBM Plex Sans / IBM Plex Mono stacks — so the build needs
no brand-alignment stylesheet. The root front door (glossarist-server
`src/home.ts`) mounts the same system: `tokens.css` vendored from
`@oimlsmart/site-shell` at `/shell/` with a provenance manifest (the
glossarist-server sync script refreshes it), the shell's semantic
variables and type stacks, self-hosted at `/fonts/` (the same kit as
this repo's `fonts/`), the shell's header/footer anatomy, and its theme
contract (`dark` on `<html>`, a persisted light/dark/system
preference). The page declares only its chrome literals, mapped to the
palette, and still renders live from the register catalog (ADR 0006).
Sources in this repo:

- `site-config.yml` `branding` — Brand Blue `#004996` primary, Midnight
  Navy `#003369` dark; the font slots declare Fraunces (title, heading),
  IBM Plex Sans (body) and IBM Plex Mono (mono) with `source: local`; the
  header icon is the current-generation mark in `logos/brand/`, swapped by
  theme, and is also the favicon source.
- `fonts/` — the self-hosted WOFF2 kit with `fonts.css` and the OFL
  licenses. Public pages load no font CDN.
- `scripts/inject-brand.mjs` — the post-build pass: it strips the
  package's Google Fonts tag block (never a font CDN) and links the
  self-hosted kit last in `<head>`. Until concept-browser 0.8.15 it also
  carried brand-alignment rules and workarounds (dark-mode accent,
  small-viewport overflow, hardcoded faces — glossarist/concept-browser
  #308, #309, #315, #316); the 0.8.15 pin carries all of that upstream,
  and the stylesheet is gone.

**Dataset-colored chips and counts.** The package renders edition chips
and counts with inline colors from the dataset `color:` entries. Until
0.8.11 it painted white on the light variant and used the light variant as
text in both themes, so older editions' light grays failed AA (down to
1.3:1). A compressed color ramp could not have fixed it — light grays are
unreadable as text on a light surface at any lightness — so the fix is in
the package: concept-browser 0.8.12 (glossarist/concept-browser#309)
chooses chip text from the background's measured luminance and uses a
variant as text only when it clears 4.5:1, leaving the colors unchanged.
The pin is `^0.8.15`, the audit carries no exemption for this class, and
the current edition's dark variant is the brand's Sky Blue `#61b4ff`.

**No trackers, no external CDNs — one exception.** The build emits no
third-party request. Production is served with the Cloudflare Web Analytics
beacon (`static.cloudflareinsights.com`) injected at the edge into `/vocab/`
pages and the root front door. It is a zone setting rather than anything in a
repository, and analytics is permitted by owner direction (2026-12-08); the
brand audit allows that host and nothing else.

## Verification gates — never claim done without them

- This repo: `scripts/validate_datasets.rb` (CI) and a green `npm run build`.
- Brand and accessibility gate: serve a built `dist/`
  (`node docs/presentations/2026-12-viml-register/preview-proxy.mjs dist
  8899`) and run `node scripts/audit_brand.mjs http://localhost:8899/vocab`
  (or `npm run audit -- http://localhost:8899/vocab`). It measures WCAG AA
  contrast in both color schemes, visible focus, horizontal overflow at
  390px across the person-facing routes, and third-party requests (the
  zone's analytics beacon is reported, not counted); it exits non-zero on
  any failure outside the exemption classes stated in its header
  (separator glyphs, inactive controls). It also runs against production,
  and CI runs it on every build before the Pages artifact is uploaded, so
  a contrast, focus, overflow, or third-party regression blocks the
  deploy.
- glossarist-server: `npm test` + `npx tsc --noEmit`; the golden suite
  (`scripts/golden.mjs`, 47 cases — including the semantic register filter)
  against **production and the dev origin**
  (run the dev origin with the **prod config**: `wrangler dev --remote`;
  with the staging config 44/46 is expected — the staging D1 lacks the
  credential fixtures; see EVIDENCE 2026-12-06).
- Real-browser smoke against the live site: the deck's
  `showcase-smoke.mjs` (13 checks).
- concept-browser releases: version-bump PR → merge → `v*` tag → npm
  publish, PATCH only; consumers (this repo) bump the pin. Version numbers
  are the owner's decision.

## Owner-lane items (do not self-serve)

The `www.oimlsmart.org → vocab` redirect
(oimlsmart/oimlsmart.github.io#157), the `w3id.org` permalink
(glossarist-server#35), vocabulary-text licensing, zone/DNS changes,
production item-class flags, and release version numbers.

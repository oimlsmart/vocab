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

1. **Site build.** `npm run build` (this repo) → `concept-browser build`
   with `base_path: /vocab/`, then `scripts/inject-robots.mjs` → `dist/`
   (site + `data/` interchange files). CI validates the datasets
   (`scripts/validate_datasets.rb`) and builds on every push and PR.
2. **Upload.** The built tree goes to R2 under
   `builds/<build-id>/site/vocab/…` via glossarist-server's
   `scripts/upload-site-mount.mjs` (batched through the worker's
   `/admin/upload` route — the whole directory, assets and data alike).
3. **Ingest.** glossarist-server's
   `scripts/ingest.mjs --data <this repo>/dist/data --build-id <id> --push
   [--r2-via <worker-url>]` writes the D1 index and the R2 aggregates. For
   multi-tenant deployments every tenant is uploaded with `--no-switch`
   first; one final ingest run then flips the serving switch (KV build id),
   so the origin never serves a half-populated build.
4. **Serving.** The worker maps `/vocab` (and `/cie`) onto the build's site
   trees. Extension-less routes fall back to the SPA shell with 200; a
   missing file with an extension stays 404. `/v1`, `/sparql`, `/mcp`,
   `/id`, `/dcat`, `/prov`, `/ontologies`, `/conformance`, `/profile` are
   API paths; `/` is the server-rendered front door (glossarist-server
   `src/home.ts`, ADR 0006) built live from the register catalog.

GitHub Pages: this repo's CI still publishes to `oimlsmart.github.io/vocab`;
treat it as a static mirror, not the production path.

## Machine surfaces (read-only unless stated)

- **REST `/v1/*`** — described by OpenAPI 3.1 at `/openapi.json`: registers,
  concepts, diacritic-insensitive search, relations, lineage, editions,
  sources, per-register exports (`jsonld`, `turtle`, `csv`, `gcr`).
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

## Datasets are the source of truth

`datasets/<id>/` holds Glossarist v3 YAML. Edition lineage
(supersedes/equivalent edges) is encoded in the datasets themselves; the
ingest reads it and nothing else derives it. `scripts/historical/` seeded
the editions once — do not re-run those.

## Verification gates — never claim done without them

- This repo: `scripts/validate_datasets.rb` (CI) and a green `npm run build`.
- glossarist-server: `npm test` + `npx tsc --noEmit`; the golden suite
  (`scripts/golden.mjs`, 46 cases) against **production and the dev origin**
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

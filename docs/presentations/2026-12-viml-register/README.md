# The vocabulary systems — presentation deck

A twenty-slide deck presenting the OIML vocabulary systems at
`vocab.oimlsmart.org` — the registers, the edition lineage, SPARQL, MCP for
AI agents, cited natural-language answers, and cryptographically verifiable
credentials. It presents the service as it is today; it makes no proposal,
announcement, or ask of any external body.

**Every figure, answer and result is read from the service's own responses**,
collected by `capture.sh` and embedded by `build_deck.py`; nothing on the
slides is typed in. Re-run `./build.sh` to regenerate (HTML and PDF); the
render step fails if a slide overflows its page.

- `deck.html` / `deck.pdf` — the deck (generated; committed so it can be
  linked directly)
- `capture/` — the service's responses the slides are built from
- `capture.sh` → `build_deck.py` → `render.mjs` — the build
- `showcase-smoke.mjs` — a real browser against the site: home strip,
  ask (retrieval, answer, grounded refusal), SPARQL rows, entities +
  anonymous verification, live MCP tool list, conformance, concept
  verification, edition diff (13 checks; its result is printed on the
  "site is the demo" slide)
- `preview-proxy.mjs` — serve a built dist locally with the API proxied to
  production (optional mount argument), to smoke a build before switching
- `capture-shots.mjs` — the person-readable site as it looks: six
  screenshots (root front door, landing page with the question box, an
  answered question, a verified entry, the recognized entities, the
  conformance sheet), 800×520 at 2x, embedded in the closing slides

## Content rules (binding)

1. The deck describes a service. It must not mention any proposal,
   announcement, initiative, committee decision, or intended audience. The
   only committee names allowed are ones the register itself publishes as
   data (recognized entities, the workflow's control body) and the
   copyright attribution.
2. Nothing on a slide may be typed in — if a figure cannot be captured,
   it does not go on a slide.
3. The render gate (`render.mjs`) fails on overflow; do not bypass it.
4. Every feature slide carries one plain line saying why the feature is
   useful to the person using the register ("Why it is useful: …").
5. The deck carries the OIML SMART identity, per BRANDING.txt and
   site-shell tokens.css: cream paper `#faf6ee` with the blueprint grid,
   the navy ink ramp, Brand Blue `#004996` with the amber accent used
   sparingly, and the Fraunces / IBM Plex Sans / IBM Plex Mono stacks.
   The faces and the marks (vocabulary lockup on the title slide, globe
   in the footer, light variants on the light surface) are embedded, so
   the HTML and the PDF are self-contained. No colours or faces outside
   the token set.

## Playwright location

`render.mjs` and `capture-shots.mjs` load Playwright from
`PLAYWRIGHT_MODULE` if set, then from the sibling concept-browser checkout
(`~/src/glossarist/concept-browser/node_modules/playwright`), then from a
local `playwright` install. Set `PLAYWRIGHT_MODULE=/path/to/playwright/
index.mjs` if your checkout lives elsewhere.

Provenance: this deck began in `glossarist/docs` (presentations/); that
copy predates the content rules above and is superseded by this one.

# Goal — what this service is for

Companion: `architecture.md` (how the system works). This file states the
final goal, the principles any work must follow, and the boundaries.

## The final goal

One sentence: **make the OIML vocabularies usable by any person and any
machine, from one authoritative register with verifiable provenance.**

Concretely, for OIML staff — the primary human audience:

- Land on the bare domain and understand within one screen what exists and
  how to start.
- Find a term in any of the site's languages, read a concept page, ask a
  question in plain language, compare editions, download a register, propose
  a change — each one click from the front door.
- Never need to know the plumbing to use the site; the plumbing stays
  discoverable for those who want it (API cards, `llms.txt`).

For machines: every concept has a dereferenceable IRI; the register is
queryable (REST, SPARQL), connectable (MCP), described (OpenAPI, AsyncAPI,
DCAT, PROV, `llms.txt`), validated (SHACL shapes per release), and
verifiable (W3C-verifiable credentials per entry).

## Principles (binding)

1. **Neutral service description.** Public artifacts — site pages, the
   deck, READMEs, commit messages — describe what the service is and how to
   use it. They never mention proposals, announcements, initiatives, or
   intended audiences. Committee names appear only where the register itself
   publishes them as data (recognized entities, the workflow's control
   body) or as copyright attribution. Owner direction 2026-12-06; pinned by
   tests on the server's home page.
2. **One canonical base.** `vocab.oimlsmart.org/vocab` — never fork the
   service's identity across hosts.
3. **Immutability and provenance.** Builds are immutable and never
   overwritten; every API response names its build; provenance is
   machine-readable.
4. **Honesty.** Empty results, gaps and limits are stated, not hidden. A
   missing figure is a stated gap with an owner, never a silent drop.
5. **Person-first.** The primary reader is a non-technical OIML staff
   member. Pages teach, jargon is spelled out, and the site works at 390px,
   in dark mode, and without client JS where possible.
6. **Teach, don't pitch.** Documentation and decks show how to use the
   systems, with live-captured evidence — nothing on a slide or screenshot
   is typed in.

## Non-goals

- The site is not an editor for source documents; dataset editing only.
- No filings or communication to third parties from here — the owner decides
  any external contact.
- No trackers and no external CDNs on the public pages. The one exception
  is analytics: the Cloudflare Web Analytics beacon the zone injects at the
  edge is permitted (owner direction 2026-12-08).

## Definition of done for branding/UX work

- OIML SMART branding applied consistently to the root front door
  (glossarist-server) and the browser (this repo's build).
- Accessibility: WCAG AA contrast, visible focus states, no horizontal
  overflow at 390px, dark-mode support — measured by
  `scripts/audit_brand.mjs` on a built `dist/` and on production.
- All verification gates green: golden 46/46 on both origins, browser smoke
  13/13, unit tests and dataset validation.
- The deck regenerated from fresh live captures, overflow gate passing.

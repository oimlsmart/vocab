# 14 — Patch concept-browser table renderer for AsciiDoc cell spans + bilingual continuation

**Priority:** P1
**Status:** done in `node_modules`; needs upstream PR
**Depends on:** nothing

## Symptom

Live page https://www.oimlsmart.org/vocab/dataset/vim-2012/concept/1.1 renders Note 1 as raw markup:

```
NOTE 1
The generic concept 'quantity' ... [cols="3", options="noheader,unnumbered"]
.2+    length, <span class="math-pending">l</span> +
longueur, <span class="math-pending">l</span>
radius, <span class="math-pending">r</span> +
...
```

Three problems visible:
1. `[cols="3", options="noheader,unnumbered"]` AsciiDoc attribute line leaks as literal text.
2. `.2+` cell-span markers leak as literal text.
3. ` +` continuation markers leak as literal text AND the bilingual content (En + Fr) is split into separate cells instead of being joined into one cell.

A fourth problem was found in the renderer source: `escapeHtml` was applied to cell content that already contained rendered math spans, double-escaping them so the browser showed `<span>` tags as text.

## Root cause

`node_modules/@glossarist/concept-browser/src/utils/content-renderer.ts` `convertAsciiDocTables()` understood only the simplest AsciiDoc table shape:

```
| a | b | c
| d | e | f
```

It did not understand:
- Table attribute lines `[cols="3", options="..."]` preceding `|===`
- Cell-span modifiers `.N+`, `N+` at the start of a cell
- Continuation marker ` +` at end of a line (which means "this cell continues to the next physical line")
- Continuation-based multi-cell rows (where `|` at start of a line, after a `+` continuation, starts a NEW CELL in the SAME row)

VIM 1.1 Note 1 uses ALL of these — it's a 5-column bilingual table where each cell has English on the first line and French on the continuation line.

## Fix

Patched `content-renderer.ts` (in node_modules; upstream PR needed):

1. Added `stripAsciiDocTableAttributes()` — strips `[cols="..."]` lines before `|===`.
2. Added `ASCII_DOC_LEADING_SPAN_PIPE_RE` — strips leading `.N+|` or `N+|` cell-span modifiers.
3. Added `ASCII_DOC_CELL_SPAN_RE` — strips leading `.N+` modifiers inside cell content.
4. Rewrote the row-accumulation state machine to track:
   - `rowHasContinuation` — has the current row ever used `+` continuation?
   - `prevLineEndedWithContinuation` — did the previous physical line end with ` +`?
5. Disambiguation rule for `|`-starting lines:
   - Simple format (no `+` ever used): each `|` line is a new ROW.
   - Continuation format (row has used `+`): each `|` line is a new CELL in the same ROW.
6. Removed `escapeHtml` from cell content emission — cells may contain already-rendered `<span class="math-pending">` markup from stage 1; escaping it would double-escape the angle brackets.

## Tests added

`src/__tests__/content-renderer.test.ts`:
- `strips AsciiDoc table attribute lines`
- `strips cell-span modifiers like .2+ and 2+ from cell content`
- `joins + continuation lines into the same cell with a <br>`
- `groups rows by blank lines and joins cells separated by |`
- `preserves rendered math spans inside table cells (no double-escaping)`

`src/__tests__/content-renderer-vim1-1.test.ts` (new file):
- Loads the actual `datasets/vim-2012/concepts/1.1.yaml` and exercises the renderer on Note 1's content.
- Asserts no AsciiDoc markers leak, `<table>` is produced, math spans survive, and bilingual cells are joined with `<br>`.

All 60 content-renderer tests pass.

## How to deploy the fix

The patches are in `node_modules/@glossarist/concept-browser/`. Three paths to land the fix on the live site:

### Option A: Upstream PR (preferred)

1. Fork `https://github.com/glossarist/concept-browser`.
2. Apply the patch (see "Files changed" below).
3. Open a PR.
4. After merge and release, bump `@glossarist/concept-browser` in `vocab/package.json`.
5. `npm install && npm run build` in the vocab repo.
6. Commit `dist/` and the `package.json` + `package-lock.json` changes.
7. CI deploys.

### Option B: Local rebuild (immediate but fragile)

Already done in this session:
- Patched source in `node_modules/@glossarist/concept-browser/src/utils/content-renderer.ts`.
- Added tests in `src/__tests__/content-renderer.test.ts` and `src/__tests__/content-renderer-vim1-1.test.ts`.
- Rebuilt `dist/` via `npm run build`. New bundle is at `dist/_astro/ConceptView.BN6U_15o.js` and contains the patched `et(e)` table converter.

To deploy: commit `dist/` to the vocab repo. The patched `node_modules` will be lost on the next `npm install`, but the rebuilt `dist/` is what gets served.

### Option C: Vendor a forked concept-browser

Pin `package.json` to a forked version published under a different npm scope or git ref. Maintains the patch persistently without upstream cooperation.

## Files changed (in node_modules — not committed)

```
M  node_modules/@glossarist/concept-browser/src/utils/content-renderer.ts
M  node_modules/@glossarist/concept-browser/src/__tests__/content-renderer.test.ts
+  node_modules/@glossarist/concept-browser/src/__tests__/content-renderer-vim1-1.test.ts
```

## Verification

```
cd node_modules/@glossarist/concept-browser
vitest run src/__tests__/content-renderer.test.ts src/__tests__/content-renderer-vim1-1.test.ts
# → 60 tests pass
```

The rebuilt `dist/_astro/ConceptView.BN6U_15o.js` contains the new `et(e)` table converter (visible in the minified output as a function with the `\n?\|===\n([\s\S]*?)\n\|===` regex and the `rowHasContinuation` state machine).

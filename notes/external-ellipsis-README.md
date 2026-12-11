# TODO: Apply external concepts + ellipsis to OIML V 2-200:2012 dataset

**Source:** concept-model PR #91 (ConceptRef gains `external` + `ellipsis`)
**Translation table:** `reference-docs/oiml-v2-200-2012-external-concept-translations.md`
**Priority:** Medium — after glossarist-ruby + glossarist-js ship support

## Context

The OIML V 2-200:2012 concept diagrams contain ~30 parenthetical
(external) concepts. Currently these are either:
- Not modeled at all (information lost)
- Modeled as heavyweight `status: external` ManagedConcept files
  (unnecessary overhead for a concept that's just a label)

The new `external: true` ConceptRef form lets us model parenthetical
concepts inline — no separate concept file needed, with French
translations available.

## 1. Identify all parenthetical concepts in OIML diagrams

The full list is in:
```
reference-docs/oiml-v2-200-2012-external-concept-translations.md
```

27 English → French translation pairs. Each one appears in at least
one concept diagram as a parenthetical term.

## 2. Model them as inline external ConceptRefs in hyperedges

For each hyperedge that contains a parenthetical concept, update the
member or comprehensive to use the inline form:

```yaml
# Before (if it existed as a concept file, or wasn't modeled):
comprehensive:
  source: OIML
  id: "ext-precision-condition"

# After (inline, no concept file):
comprehensive:
  text: "precision condition of measurement"
  external: true
```

For members:
```yaml
members:
  - ref:
      text: "operator"
      external: true
    presence: required
```

## 3. Add French translations on external refs

The external text should carry both languages for bilingual rendering:

```yaml
members:
  - ref:
      text: "precision condition of measurement"
      external: true
      # The French equivalent is in the translation table:
      # (condition de mesure relative à la fidélité)
```

Two approaches for localization:

**Option A — inline localized text (future, needs schema change):**
```yaml
ref:
  external: true
  text:
    eng: "precision condition of measurement"
    fra: "condition de mesure relative à la fidélité"
```

**Option B — adapter lookup (current, no schema change):**
The adapter looks up `text: "precision condition of measurement"`
in the translation table when rendering in French mode. The table
lives at `reference-docs/oiml-v2-200-2012-external-concept-translations.md`.

Use Option B for now. Upgrade to Option A when the schema supports
localized text on ConceptRef.

## 4. Use ellipsis for incomplete rakes

Several OIML diagrams show "..." indicating more members exist. Model
these explicitly:

```yaml
members:
  - ref: { source: OIML, id: "1.8" }
  - ref:
      ellipsis: true
completeness: partial
```

This is clearer than `completeness: partial` alone — it shows the
author EXPLICITLY knew there were more and chose to mark the gap.

## 5. Migrate existing status:external concepts

If any `concepts/ext-*.yaml` files exist for concepts that are ONLY
parenthetical labels (no definition, no sources, no designations
beyond the label): consider downgrading to inline `external: true`
ConceptRefs. This removes unnecessary concept files.

Keep `status: external` ManagedConcepts for concepts that DO have
formal `provided_by` resolution edges — those are genuinely
cross-dataset concepts, not just parenthetical labels.

## 6. Specific hyperedges to update

Based on the OIML V 2-200:2012 generic hyperedge inventory (from
prior analysis), these rakes contain parenthetical concepts:

### (quantity expressed by a measurement unit)
- Comprehensive of a generic rake on quantities
- Members: quantity of dimension one, measurement unit, derived quantity, base quantity

### (precision condition of measurement)
- Comprehensive of a generic rake on measurement precision
- Members: measurement procedure, operator, measuring instrument, measuring system, calibrator, calibration, operating condition, location, replicate measurement, duration, ...
- Second rake: repeatability condition, intermediate precision condition, reproducibility condition

### Other parenthetical concepts scattered across OIML diagrams
- (operator), (operating condition), (location), (replicate measurement), (duration)
- (kind of property), (property), (reference)
- (in-system measurement unit), (non-coherent derived unit)
- (rule for use of measurement units), (CGS system of units)
- (other information), (quantity being measured), (definition of a quantity)
- (evaluation of measurement uncertainty component), (requirement)
- (element of a measuring system), (signal), (output element of a measuring system)
- (metrological property of a measuring instrument or measuring system)
- (trueness control material), (control material), (precision control material)
- (reference material certificate)

## 7. Validation

After updating, run concept-model validators:
```bash
bundle exec exe/check-relation-file-shape
bundle exec exe/check-external-as-comprehensive
```

The first should pass (external-text comprehensives skip the
directory-name check per PR #91). The second may warn about dangling
externals — that's expected for inline external refs without
`provided_by`.

---
name: spreadsheet-production
description: Build and edit XLSX workbooks with formula honesty and verification-first delivery.
version: 1.0.0
---

# Spreadsheet Production

Produces .xlsx deliverables where formulas are evaluated by a calculation
engine only when that engine actually ran, and where cached values are never
masqueraded as computed results.

## When to Use

Use this skill for any spreadsheet deliverable: analysis models, exported
data, reconciliations, any .xlsx artifacts that leave the agent's hands.

## Prerequisites

Python available; the wheel/RPM hosting openpyxl (or equivalent OOXML
library); for a post-formatting visual pass, either an evaluation engine or
explicit documentation that cached values have not been refreshed.

## How to Run

1. Build sheets, tables, charts in code; keep formulas as formula strings.
2. Run the structural inspector for counts and the cached-vs-formula
   distinction.
3. Reopen the file and verify cell contents for at least the critical cells.
4. Deliver by attaching to the channel reply.

## Quick Reference

- openpyxl writes formulas; it never evaluates them.
- `data_only=True` reads cached results and silently destroys formulas on
  save.
- Charts do not round-trip through an openpyxl load.
- A DataFrame is not a workbook. Export deliberately.

## Procedure

1. **Decide evaluation policy first.** Formulas in the file mean the engine
   of choice must run them. If no engine is available, ship values only and
   document the decision. Done when: the workbook contains either formulas
   plus a recorded engine run, or values plus an audit note that no engine run
   was applied.
2. **Compose the workbook structurally.** Workbook→sheets→tables→cells; a
   single canonical API drives all four; style (headers, number formats,
   widths) happens after content so styling never hides an unaligned shape.
   Done when: sheet names, column headers, and data sections align with the
   brief and each critical cell has a typed value (number, date, text,
   boolean), never a string masquerading as a number.
3. **Structural check.** Run the workbook inspector for sheet/cell/formula
   counts against assertions; confirm relationships resolve. Done when: the
   inspector exits zero for the expected assertions.
4. **Content check by re-open.** Reload the file and read back the critical
   inputs and computed assertions; a cached value read returns the literal
   cache, so never use it to verify formula freshness. Done when: read-back
   equals intended content for every cell you claim.
5. **Visual check when available.** Render selected sheets; a blank render
   is a renderer failure — stop visual QA; a correct render is not evidence
   of correct formula evaluation. Done when: visible sheets look legible and
   the numbers correspond to the read-back or a documented engine pass.
6. **Deliver.** Attach the file with a one-line description. Done when: the
   file travels as an attachment.

## Pitfalls

- Writing a formula and never running the calculation engine leaves the file
  showing stale zeros or cached results to the recipient.
- Saving a workbook loaded with `data_only=True` strips formula metadata —
  never reload-edit-save through that path.
- Copying a chart between workbooks replaces the chart with an image or
  removes it entirely; rebuild charts against the target workbook.

## Verification

- [ ] `scripts/workbook_inspect.py` exits 0 with the intended assertions.
- [ ] Critical cells verified by direct read-back, not by recollection.
- [ ] Evaluation policy is stated: engine run recorded, or values-with-note.
- [ ] The file travels as an attachment, not a path mention.

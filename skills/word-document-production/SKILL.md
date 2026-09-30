---
name: word-document-production
description: Create, edit, and verify Word documents with run-level precision.
version: 1.0.0
---

# Word Document Production

Produces .docx deliverables that survive structural checks, content checks,
and, when available, visual checks — before the file reaches the user.

## When to Use

Use this skill when the deliverable is a Word document: report, letter,
proposal, or any structured .docx to be created or edited.

## Prerequisites

Python with the document library available (see references) and a screenshot
or visual-inspection path if a visual check is requested.

## How to Run

1. Build or edit the document run by run — never rewrite whole paragraphs
   when a run edit suffices.
2. Run the structural check, then reopen the file and check the content.
3. Deliver by attaching the file to the channel reply.

## Quick Reference

- `paragraph.text = ...` destroys run formatting; edit runs instead.
- A structural pass is not permission to skip the content pass.
- Render failure is evidence about the renderer, not about the file.

## Procedure

1. **Plan structure before text.** Heading map first: sections, then content
   per section. Done when: the outline lists every section the final file
   must contain.
2. **Write with formatting intact.** New documents get styled headings,
   table where the data has two dimensions, and explicit fonts for CJK
   content (`w:eastAsia` runs) whenever relevant. Edits change specific runs.
   Done when: intentional formatting (bold, italics, headings, tables) exists
   exactly where the outline said it would.
3. **Structural check.** Run the inspector: file opens as OOXML (zip/XML),
   relationships resolve, section/table counts match the outline. Done when:
   the checker reports zero structural mismatches for your assertions.
4. **Content check by re-open.** Reopen the produced file and confirm the
   text you claim exists is literally there; table cell counts match inputs.
   Done when: the reopened content equals the intended content, asserted, not
   eyeballed.
5. **Visual check when available.** Render pages to images; a renderer that
   returns blank pages has failed itself — stop visual QA, do not retry
   render loops. Done when: rendered pages look non-empty and legible, OR
   the renderer is recorded broken with delivery gated on steps 3–4.
6. **Deliver.** Attach the file to the channel reply with a one-line
   description. Done when: the file travels end-to-end as an attachment.

## Pitfalls

- LibreOffice-style recalculation exists for spreadsheets, not for prose —
  forget "auto-updating field" claims without a recalc pass.
- Saving a file whose content was only partially edited keeps stale text;
  the reopen pass is the defense.
- Claiming tracked-changes support you did not implement corrupts trust.

## Verification

- [ ] `scripts/docx_inspect.py` exits 0 against the output file.
- [ ] Reopened content contains the intended text, asserted programmatically.
- [ ] Delivery happened as a channel attachment, not a path mention.

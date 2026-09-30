---
name: pdf-file-production
description: Create, fill, merge, and inspect PDF documents with structured verification.
version: 1.0.0
---

# PDF File Production

Delivers PDF artifacts that can be formed, filled, split, merged, stamped,
or textually verified, with every operation checked against the resulting
file rather than the intent of the code.

## When to Use

Use this skill when the deliverable lives in PDF: reports, invoices,
combined annexes, OCR-extracted text, filled forms, watermarked copies.

## Prerequisites

Python available. Most operations ship via a pluggable library (pypdf as
default reader/writer). OCR, when needed, requires the host to provide an
OCR path (which must be present, not assumed).

## How to Run

1. Pick the smallest operation: inspect, fill, merge, split, stamp, extract.
2. Run it with assertions, not expectations.
3. Deliver by attaching the resulting file to the channel reply.

## Quick Reference

- Text extraction must tell empty pages from image-only pages.
- Form fields keep their default values unless explicitly overwritten.
- Watermark and stamp layers preserve the source bytes; merging two files
  produces a new file, not a mutated one.

## Procedure

1. **Inspect first.** Count pages, note the presence of outlines, check for
   form fields before overwriting them. Done when: a structure report exists
   listing page count and any interactive elements.
2. **Choose the narrowest operation.** Forms: set only the fields intended;
   merges: confirm each input page range; splits: emit explicit output
   names; stamps: state the sem artigo (page region) explicitly. Done when:
   every input page is accounted for exactly once in the output plan.
3. **Verify by re-open.** The produced file gets reopened and its enumeration
   is asserted: page count, form-field presence, embedded text in pages
   expected to carry text. Done when: assertions on the resulting file pass,
   run against the file itself, not the in-memory model.
4. **Handle image-only inputs explicitly.** Pages with no extractable text
   are reported as image-only; an OCR stage is invoked only when the user
   asked for text or the flow requires it. Done when: the report names
   image-only pages and states the OCR decision explicitly.
5. **Deliver.** Attach the file with a one-line summary (which operation,
   from which inputs, what the verification asserted). Done when: the file
   travels as an attachment.

## Pitfalls

- Text extraction on a scanned page returns nothing and is not an error —
  but treating it as empty content becomes one.
- Merging encrypted or malformed files silently degrades; surface the
  per-input status line in the report.
- Trusting the form-field names of a template without inspecting the file
  fills the wrong fields; inspect first.

## Verification

- [ ] `scripts/pdf_inspect.py` exits 0 for the expected structure, or fails
  with a library-install guidance line (clean stdlib degradation).
- [ ] Re-open assertions cover page count and at least one content facet.
- [ ] The file travels as an attachment.

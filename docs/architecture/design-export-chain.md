# Design Export Chain (P4 of the design foundation)

Status: accepted — 2026-10-25
Owner: design foundation (ecosystem application contracts)

## Context

The design foundation gives the studio an identity stack: tokens (P1),
tweaks with live contrast (P2), the brand notebook (P3). The fourth layer
takes the studio item out of the studio: the operator needs the same
content as a PDF, a deck, an import-ready hand to Slides or Canva, or a
complete bundle. The canvas already owned a deterministic, dependency-free
PDF engine behind `ICanvasDocumentPdfExportPort` — with zero consumers.

## Decision

**One pluggable renderer contract, one registry, renderers as adapters.**

- The contract (`DesignExportContract.ts`) is dependency-free and does not
  enumerate formats: well-known ids are constants, the set is open. A new
  format arrives as a new renderer registered against a slug — no union
  type edits, no consumer changes.
- The registry refuses duplicates (naming both renderers), malformed ids,
  and unknown formats (naming what is available). A request with no content
  is refused by every renderer uniformly — the studio explains an export
  failure, never presents one as a success (master plan quality rule).
- The PDF renderer composes the existing port; it renders nothing of its
  own. The chain's extraction/pagination mirror the PDF engine's frozen
  semantics (38 lines per page) so every format of a request carries the
  same shape.

**ADR-1: PPTX generation — pptxgenjs behind the renderer seam.**
Alternatives: (a) hand-built OOXML — zero dependencies but reimplements a
fussy spec the library already handles; (b) pptxgenjs, MIT, battle-tested,
fully local. Chosen: (b), imported only by `PptxDesignExportRenderer`.
Consequence: the deck is born on-brand (colors read from the brand
notebook), and slides carry text content — an export of structure, not a
pixel clone of the canvas. Reversal cost: one adapter file.

**ADR-2: Slides and Canva — import-ready adapters locally, a native connector for the connected hand.**
Both services import PPTX. While the operator has not connected
anything, the renderers bundle the branded deck with factual import
instructions - local-first, no fake upload. When the operator wants the
cloud hand, the `design_export_upload` native tool renders through the
same chain and delivers: Google Slides via a Drive multipart convert
upload, Canva via its import API with the operator's share link. The
connection is a deliberate user act (a token in the connectors file),
and every upload is approval-gated. The registry seam stays: an
authenticated flow tomorrow replaces the tool's token read and nothing
downstream changes.

**ADR-3: ZIP bundle over jszip (already in the tree).**
The bundle composes the PDF and deck renderers through the same seam the
panel uses, plus the brand tokens as CSS and an honest manifest. No new
dependency.

## Consequences

- The route (`/api/web/canvas/export`) answers GET with the format list and
  POST with the artifact; the panel's menu is data-driven — a renderer
  registered server-side appears with no client change.
- The header widget stays client-pure (state lives in the panel, per the
  FASE 3 discipline); the export menu stays open when an export fails so
  the explanation stays on screen.
- Limitation: the export renders the item's text content (title, author,
  document nodes, markdown). It does not screenshot the canvas.
- Limitation: Slides/Canva artifacts require a manual import step until an
  authenticated API client exists — the instructions in the bundle say so.

## Verification

`tests/domain/ecosystem/application/contracts/DesignExportContract.test.ts`
(registry semantics, request extraction, pagination) and
`tests/domain/ecosystem/application/services/design-export/DesignExportRenderers.test.ts`
(real artifacts: PDF magic header, OOXML package with the title on its
slides, import-ready bundles, ZIP contents with the brand tokens CSS and
manifest, uniform refusal of contentless requests).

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

**ADR-4: Design connections speak the typed control-socket methods, not the remote OAuth family.**
The house has two connector worlds. The managed app connectors (Gmail,
Slack, …) live behind the remote gateway's OAuth operation machinery
(`manage_connections`, `connectors.connect`, `mcp.servers.oauth` — browser
authorization URLs, operation deadlines, target state machines). The
design connections (Google Slides, Canva) are local-first, token-paste
hands: the operator mints their own access token and it must reach THIS
runtime's connectors file — never a model conversation, and there is no
authorization URL for a browser dance. Alternatives: (a) teach the design
connections to answer `mcp.servers.oauth` — a forced fit that would fake
an OAuth state machine around a paste field, a rigid fallback wearing a
costume; (b) typed control-socket methods (`design.connections`,
`design.connect`, `design.disconnect`) plus the gateway connections
route, with the connectors service as the single owner of the token
file. Chosen: (b). Consequence: the connect flow is uniform per surface
(the desktop chat offers the house ConnectorCard kit with the credential
field; the web chat offers the ConnectionCard against the connections
route), and an authenticated OAuth client tomorrow replaces the
service's `connect()` body and nothing downstream changes — the seam
ADR-2 promised. Reversal cost: one service method.

## Consequences

- The route (`/api/web/canvas/export`) answers GET with the format list and
  POST with the artifact; the panel's menu is data-driven — a renderer
  registered server-side appears with no client change.
- The header widget stays client-pure (state lives in the panel, per the
  FASE 3 discipline); the export menu stays open when an export fails so
  the explanation stays on screen.
- The export carries the item's content (title, author, document nodes,
  markdown). A visible preview adds a client-side snapshot (html2canvas of
  the preview iframe): the deck gains a full-bleed snapshot slide and the
  bundle gains snapshot.png. Absent a preview the export stays
  content-based — the server never screenshots the canvas DOM.
- Limitation: Slides/Canva artifacts require a manual import step until an
  authenticated API client exists — the instructions in the bundle say so.

## Verification

`tests/domain/ecosystem/application/contracts/DesignExportContract.test.ts`
(registry semantics, request extraction, pagination) and
`tests/domain/ecosystem/application/services/design-export/DesignExportRenderers.test.ts`
(real artifacts: PDF magic header, OOXML package with the title on its
slides, import-ready bundles, ZIP contents with the brand tokens CSS and
manifest, uniform refusal of contentless requests).

The connection protocol is pinned from both sides of its seam:
`tests/domain/ecosystem/application/contracts/DesignConnectionCatalog.test.ts`
(catalog, card payload, the frozen wire bytes) with the desktop leg in
`apps/zavorth-desktop/src/components/assistant-ui/design-connection-tool.test.tsx`
(parse pin, full connect flow, backend word) and the web leg in
`tests/ai-gateway/ZavorthControlConnectionCardSegment.test.ts` (chat
detection on the real emitter, malformed-block refusal); the socket
family in `tests/domain/gateway/zavorth-gateway-control-socket/`.

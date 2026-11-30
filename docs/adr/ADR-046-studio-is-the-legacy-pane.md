# ADR-046: Studio is the legacy pane, with measured checks instead of demo claims

- **Status:** Accepted; implementation starts with this ADR
- **Date:** 2026-11-30
- **Author:** Zavorth architecture audit
- **Related:** ADR-045 (state seeds are replaced by the sources that own them),
  ADR-041 (a value nobody proved is unknown, never zero)

## 1. Context and problem

ADR-045 §9 left one surface unresolved: `StudioStore.ts:165` opened four editor
tabs (`index.html`, `README.md`, `styles.css`, `app.js`) whose content nobody
wrote. The official desktop's `ZavorthStudioPane` is a 1007-line re-creation of
a Studio that already exists in the legacy desktop, and the re-creation added
file tabs, a code/diff/document editor, a disabled save control and a local-draft
model that the original never had.

The legacy desktop carries the original in
`apps/zavorth-desktop-legacy/src/app/right-sidebar/studio/`:

| File | Lines | Role |
| --- | --- | --- |
| `StudioPane.tsx` | 489 | the pane: viewport switcher, live preview, direct edit, export, tabs, footer |
| `studioDesignExport.ts` | 158 | pure export decoding |
| `studioAccessibilityAudit.ts` | 88 | deterministic checks for language, image alt, control names, heading order |
| `studioHomeModel.ts` | 79 | pure grouping/search helpers for a home surface that is not wired into the pane |
| `marginalia/*`, `store/studio-marginalia.ts`, `domain/studio/marginalia/*` | 655 | block marginalia and coauthoring proposals, also not wired into the pane |
| `application/studio/artifact-registry-surface.ts` | 78 | registry adapter that imports `@zavorth/studio`, a package this repository does not ship |

A verbatim copy is not honest either. The legacy pane contains three demo
behaviours that ADR-045 forbids:

1. `a11yScore` starts at a hardcoded `98`, and "Auto-Fix A11y (0 tokens)" sets
   it to `100` after a 600 ms timer without measuring anything.
2. The footer states "Zero Tokens ($0.00)" as a property of the whole surface,
   although only direct text edits avoid a model call.
3. The marginalia gutter fabricates a coauthoring proposal when the note
   contains words such as "change", "glow", "title", "mude" or "ajuste". The
   legacy Codex "open in Studio" action is an `alert`.

The legacy Activity tab renders `UsageActivitySettings` (430 lines plus a
181-line hook), which the official desktop does not have. The official desktop
already owns a real usage domain (`ManagedDomainPanel` with id `usage`) and real
session telemetry.

## 2. Decision

1. **The Studio surface becomes the legacy pane.** `ZavorthStudioPane` is
   replaced by a port of `StudioPane.tsx`: header with title, viewport switcher,
   export menu and close; tabs Preview, Activity and Audit; a sandboxed
   live-preview iframe with the original direct-edit script; a notice line; a
   footer. The legacy design-mode pill is not carried: no surface ever read the
   mode it displayed, so keeping it would be a control without a behaviour.
2. **Only the seams are adapted.** `@/components/ui/*` becomes the local
   `@zavorth/ui` primitives and Tailwind tokens; `useI18n`/`translateNow`
   becomes `useTranslator`; `useGatewayRequest` becomes
   `getRendererGatewayClient`. `html2canvas` is not declared by this app, so the
   optional snapshot is omitted; the legacy export already treats an absent
   snapshot as an honest content-only export.
3. **The re-creation is deleted.** `core/studio/StudioStore.ts`,
   `StudioGateway.ts`, `StudioContracts.ts`, `StudioLivingCanvasBackground.tsx`,
   the tab/editor/diff machinery, and the integrations that fed it
   (`openFileInStudio`, `openInStudio`, `rollbackFileChange`). The Files pane
   already displays the file; the thinking step keeps copy-path. No control
   remains that opens a surface that no longer exists.
4. **The audit is the legacy deterministic engine, not the legacy score.**
   `studioAccessibilityAudit.ts` and its tests are copied. The Audit tab runs
   the checks and lists findings and targets. It does not show a score, an
   auto-fix, or a "WCAG 2.2 AA compliant" claim, because four checks are not the
   whole of WCAG 2.2 AA.
5. **Activity uses the official usage domain.** The pane renders
   `ManagedDomainPanel` for the `usage` definition (real fields, real Gateway
   cost limits, real session telemetry). It does not port the missing
   `UsageActivitySettings` and does not invent an activity feed.
6. **Export uses the official export leg.** `StudioDesignExport` is stricter
   than the legacy decoder and already runs the live registry. The menu asks
   `design.formats` when it opens and calls `design.export` only for a format
   the registry listed. No format is invented locally.
7. **The legacy starter canvas stays, as a starter document.** Its badge and
   body copy are routed through the catalogue. It is a designed empty state,
   not fake project data.
8. **The i18n catalogue follows the surface.** The 41 keys that belonged only
   to the deleted editor are removed from English and from every dictionary;
   the keys the ported pane needs are added. The coverage baseline is
   re-measured because a deleted surface's translations are gone. No string on
   a live surface loses its translation.

## 3. Alternatives considered

- **Copy the legacy verbatim, including the score and auto-fix.** Rejected: a
  number nobody measured and a button that only writes `100` are exactly what
  ADR-045 removed from the project list.
- **Keep the re-creation and add the legacy pane beside it.** Rejected: two
  surfaces named Studio, and the seeded tabs would survive in the second one.
- **Port `UsageActivitySettings` wholesale.** Rejected: it is a settings feature
  that the official desktop already implements, and porting it would create a
  second owner for usage state.
- **Port marginalia, the home model and the artifact registry.** Rejected: none
  is wired into the legacy pane. The official desktop already has
  `MarginaliaPane` on the `@zavorth/core` engine, and the registry imports a
  package (`@zavorth/studio`) this repository does not ship. Copying them would
  add a second system with no consumer.
- **Add `html2canvas` only for the snapshot.** Rejected for this slice: the
  export is complete without it, and the legacy code already supports absence.
- **Keep `openFileInStudio` by loading arbitrary files into the HTML canvas.**
  Rejected: Markdown and code would render as collapsed text, and the control
  would claim a preview it cannot give. The Files pane is the file viewer.

## 4. Consequences

- Studio is HTML-design-first, exactly as the legacy pane is. It does not edit
  arbitrary workspace files.
- There are no seeded tabs, no fake audit score, no fake rollback, and no dead
  "open in Studio" control.
- The Audit tab is honest about four checks; it does not claim full WCAG
  compliance.
- The Activity tab is the official usage settings domain. With no active
  session, telemetry reads unavailable, not zero.
- The translated-message total falls with the deleted editor keys. The baseline
  records the new measurement and the ADR records why.

## 5. Questions the change must survive

1. **Light:** the operator opens Studio before writing any prompt. — The
   starter canvas appears with localized copy; no file list is seeded.
2. **Light:** the Gateway is disconnected and the operator opens Export. — The
   menu says export is unavailable and names the missing client; no download.
3. **Extreme:** `design.formats` returns a malformed or empty answer. — The menu
   shows no formats and the named error; no format is invented.
4. **Extreme:** the document is larger than the audit bound. — The Audit tab
   reports the named "too large" failure; no partial parse is presented as a
   result.
5. **Boundary:** the document has no `lang`, an `img` without `alt`, an unnamed
   button, and `h1` followed by `h3`. — Four findings, one per rule, each with
   its target.
6. **Boundary:** the same text appears twice and the operator double-clicks one
   occurrence. — The first occurrence is replaced, as in the legacy; the notice
   says the text changed, not that a specific block was identified.
7. **Boundary:** a `message` event arrives from a frame that is not the preview.
   — It is ignored; only the preview iframe's `contentWindow` is accepted.
8. **Boundary:** a direct edit reports `previousText` that is not in the
   document. — Nothing is replaced and no "Edited" notice is shown.
9. **What would make this dishonest?** — A score without an audit run, an
   auto-fix that only writes 100, a seeded file list, a rollback that returns
   true without a host channel, or an export that reports success without
   bytes.

## 6. Verification plan

- Unit: the four copied accessibility tests plus a valid-document boundary.
- Component: the three tabs render; a bad document yields the four findings; no
  score or auto-fix copy exists; the export menu uses the live registry and
  never downloads on failure; a disconnected Gateway is named; a direct-edit
  message from another frame is ignored; no seeded tabs exist.
- Store: open/close/toggle route the right rail; the viewport decodes a persisted
  value back to a known device.
- Full desktop suite, `tsc` renderer and electron, the repository guards for
  imports, DDD boundaries, UI design system and tokens, the production build and
  the i18n coverage gate.
- A visual run against a live Gateway: Studio tab, export menu, audit run,
  Activity panel, and the project list without the two fabricated rows.

## 7. Implementation record

- **Ported:** `presentation/zones/studio/ZavorthStudioPane.tsx` (header,
  viewport switcher, export menu, close, Preview/Activity/Audit tabs, sandboxed
  iframe with the original direct-edit script, notices, footer),
  `presentation/zones/studio/StudioAuditPanel.tsx`,
  `core/studio/StudioAccessibilityAudit.ts` and `store/studio.ts` (right-rail
  routing and decoded viewport).
- **Deleted:** `core/studio/StudioStore.ts`, `StudioGateway.ts`,
  `StudioContracts.ts`, `presentation/zones/studio/StudioLivingCanvasBackground.tsx`,
  and the callers that fed them (`openFileInStudio`, `openInStudio`,
  `rollbackFileChange`, the Files-pane "Open in Studio" control and the
  thinking-step Rollback/Studio controls).
- **Adapted seams:** `@zavorth/ui` primitives and `zv-*` tokens replace the
  legacy design system; `useTranslator` replaces `useI18n`; the official
  `getRendererGatewayClient`/`StudioDesignExport` leg replaces
  `useGatewayRequest`; `html2canvas` and the optional snapshot are absent;
  Activity renders `ManagedDomainPanel` with the exported
  `USAGE_PANEL_DEFINITION`, and null telemetry reads "Unavailable".
- **i18n:** 41 dead keys removed from each of the 36 dictionaries (1,476 lines)
  and 4 from the English catalogue; Studio keys added in English and translated
  in `pt`. Re-measured baseline:
  `{catalogueKeys:1915, locales:37, translatedLocales:1, totalTranslations:68100}`.
- **Executed checks:** copied audit tests (4), audit panel (3), store (5), pane
  (5), `tsc` renderer and electron, the full desktop suite (79 files, 567
  tests), `npm run build` (tsc + `build-electron.mjs` + `vite build`), the i18n
  coverage gate and baseline, and the import-integrity, DDD-boundary,
  UI-design-system and token guards. All passed. `i18n:all` fails only on the
  pre-existing `MeetingBrowserDriver.ts (en-US)` ratchet, outside this change.
  The root ESLint config ignores `apps/**`, so it produced no signal and is not
  claimed.
- **Visual run:** the built app was loaded with `ZAVORTH_FORCE_DIST=1` and
  inspected over CDP. The shell rendered in Portuguese with the right-rail tabs
  (Arquivos, Changes, Browser, Terminal, Marginalia, Estúdio, Sessão), and the
  project list showed only `DEV WORKSPACE`. With no Gateway listening, the real
  "Gateway Connection Failed — reply was never sent" screen appeared. The Studio
  pane itself was **not** visually verified against a live Gateway: the host
  runtime exceeds a 1 GB heap during boot, OOMs there, and with 1.5 GB exposed
  only `:3000` while the machine dropped to 0.1 GB of free memory and never
  opened `:18789`. That is an environment limit; the pane's behaviour is covered
  by the component and store tests above, and this record does not claim a
  live-Gateway visual pass.

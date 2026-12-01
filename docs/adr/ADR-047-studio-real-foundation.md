# ADR-047: Studio's real foundation - one document truth, one backend door, one auditor

- **Status:** Accepted; Phase 0 implemented with this ADR
- **Date:** 2026-11-30
- **Author:** Zavorth architecture audit
- **Related:** ADR-046 (Studio is the legacy pane), ADR-045 (state seeds are
  replaced by the sources that own them), ADR-041 (a value nobody proved is
  unknown, never zero)

## 1. Context and problem

ADR-046 ported the legacy Studio pane and removed the fabricated score,
auto-fix, and file tabs. The port still has three foundational gaps:

1. **The pane owns a document that no backend wrote.** `ZavorthStudioPane`
   builds a starter HTML document in React state and previews it through the
   iframe. A direct edit mutates that local string and claims "Edited ... ($0.00
   · 0 tokens)". The bytes never reach `CanvasSessionService`, so every reopen
   loses the edit and no other surface can see it.
2. **The backend has more than one Studio door.** The desktop talks JSON-RPC
   over the control socket (`design.export`, `design.formats`), while the
   browser control UI talks to `POST /api/web/canvas/workspace`. The same
   canvas document can therefore be read and written through two protocols with
   two validation stories.
3. **The auditor is ambiguous.** The desktop has a deterministic four-rule
   audit (`StudioAccessibilityAudit`). The backend has
   `DesignCritiqueService`, whose rules are heuristic and whose auto-fix writes
   title, alt text, and minimum sizes. If Studio ever calls the backend
   critique, two systems claim to be the accessibility authority.

`CanvasSessionService` already owns the truth: a session has attempts, one
active attempt, files, and an `updatedAt`. `getOrCreate` also manufactures a
"Z-Canvas is ready" starter attempt when nobody supplied files. That starter is
a designed empty state, not a user document, and a surface must not present it
as one.

## 2. Decision

### 2.1 One document truth

`CanvasSessionService` plus its active attempt is the only source of truth for
the Studio document. The Studio projection is the active attempt's primary HTML
file, in this order:

1. `index.html` or `index.htm` anywhere in the attempt;
2. otherwise the first file whose MIME type is `text/html`;
3. otherwise there is no Studio document.

The reader never creates a session. A missing session, an attempt without HTML,
or an attempt still carrying the seed marker produces `document: null`, which
the desktop renders as an empty state. Only a real attempt with a real HTML file
becomes a document.

### 2.2 One backend door

The desktop reads and writes the document through two typed control-socket
methods:

- `canvas.document.read` with `{ sessionId }`;
- `canvas.document.write` with `{ sessionId, content, language? }`.

The existing Next.js route `POST /api/web/canvas/workspace` stays the browser
control UI's door. It is not reused by the desktop because:

- the desktop already owns an authenticated IPC bridge into the control socket;
  a second HTTP client would duplicate authentication and CSRF handling;
- `design.export` and `design.formats` already establish the control socket as
  the desktop's design door;
- the JSON-RPC response can carry a validated document projection without
  exposing the whole session snapshot;
- the wire types live in `@zavorth/gateway-client-core`, so the renderer is typed
  end to end.

`canvas.document.view` already exists in the protocol parameter map but has no
handler and takes a board `docId`, not a Studio `sessionId`. Reusing it would
conflate two identities. This ADR leaves it untouched.

### 2.3 Wire contracts and validation

The read answer is `{ document: StudioCanvasDocument | null }`, where
`StudioCanvasDocument` carries `sessionId`, `attemptId`, `fileName`,
`mimeType: "text/html"`, `content`, and `updatedAt`. The write answer carries
the updated projection, so the desktop displays exactly what the backend
persisted instead of assuming success.

Boundary rules:

- `sessionId` is non-empty and at most 256 characters;
- write content is non-empty and at most 2,000,000 characters;
- write requires an existing session whose active attempt is not seeded and
  contains an HTML file; it does not create a session;
- the desktop rejects malformed answers, non-HTML MIME types, invalid
  timestamps, and oversized content before changing state.

The new client methods are optional on `GatewayClient`. A daemon that predates
this ADR is reported as "the Gateway does not expose the Studio document
methods", not as an empty document. The concrete `GatewayClientImpl` implements
both methods.

### 2.4 One auditor

`StudioAccessibilityAudit` is the Studio authority. It runs four deterministic
rules: document language, image alternative text, control name, and heading
order. The Audit tab lists findings and targets; it never shows a score, an
auto-fix, or a WCAG conformance claim.

`DesignCritiqueService` remains available to other design flows but Studio does
not call it. Its heuristic rules and its title/alt/min-size auto-fix are not a
Studio truth. A missing document produces "there is no saved document to
audit", never "no findings".

### 2.5 Seed marker instead of a fabricated document

`CanvasSessionService` records whether an attempt was created from the starter
files: `metadata["zavorth.canvas.seeded"] === true`. `getOrCreate` and any
creation without explicit files mark the attempt. A real edit through
`updateActiveAttemptContent` removes the marker. The Studio projection ignores
seeded attempts.

This keeps the legacy starter behaviour for surfaces that already consume it
without letting Studio present it as the user's work.

### 2.6 Desktop state machine

The desktop store exposes one discriminated state:

- `idle` - no session selected;
- `loading` - a read is in flight;
- `empty` - the backend answered with no document;
- `ready` - a validated document;
- `error` - a typed backend failure with the session id that failed.

A monotonically increasing load generation discards stale answers when the
active session changes. A failed write never erases the last known document;
the pane keeps the old content and reports the named failure. Writes are
last-write-wins in Phase 0; optimistic concurrency belongs to the collaboration
phase.

### 2.7 Minimal UI consumption

Phase 0 does not build the final Studio editor. The pane only proves the port:

- it loads the active session's document on mount and on session change;
- it renders `loading`, `empty`, `ready`, and `error` honestly;
- it previews only a real document, not the empty state;
- it persists a direct text edit through `canvas.document.write` and updates the
  preview from the returned document;
- it audits only a real document;
- it exports only a real document, using the document's file name as the title.

The fake "$0.00 · 0 tokens" direct-edit claim is removed. Direct text edits do
not call a model, but the pane does not price a turn it did not measure.

## 3. Alternatives considered

- **Keep the local starter as the document.** Rejected: reloads lose edits, no
  other surface sees them, and the pane claims a persistence it does not have.
- **Use the Next.js REST route from the desktop.** Rejected for this phase: it
  adds a second transport, authentication, and CSRF path to a renderer that
  already has a typed control socket; it also returns whole snapshots rather
  than a validated Studio projection.
- **Read through `canvas.document.view`.** Rejected: that method's parameter is
  a board `docId` and its answer carries a sandbox URL, not a session attempt.
- **Call `DesignCritiqueService` from Studio.** Rejected: heuristic rules and
  content-mutating auto-fix would become a second accessibility authority.
- **Use Hocuspocus for the document now.** Rejected for Phase 0: the server is
  implemented but not mounted, and collaboration is a later phase. A synchronous
  request/response port is the smallest honest foundation.
- **Create a session when the operator opens Studio.** Rejected: opening a
  surface is not writing a document. The read path is side-effect free.
- **Add optimistic concurrency now.** Rejected for Phase 0: the control socket
  has one desktop writer per session in practice; a version precondition needs a
  document revision contract and belongs with collaboration.

## 4. Consequences

Positive:

- one document truth (`CanvasSessionService` active attempt);
- one desktop transport (control socket) with typed wire contracts;
- one auditor (`StudioAccessibilityAudit`) with no score or auto-fix;
- an empty Studio is honestly empty, not a fake document;
- a saved edit survives a pane remount because it is persisted by the backend.

Negative and limits:

- Studio only displays HTML attempts; a session with only JSON/JSX files reads
  as empty until an HTML attempt exists;
- writes are last-write-wins with no revision precondition;
- a direct edit serializes the saved document from the DOM, so the edit target
  is exact but formatting and comments may normalize;
- there is no live push in Phase 0: another writer's change appears on the next
  load or session change;
- the control socket carries the HTML inline, so a 2,000,000-character document
  is the practical ceiling;
- Phase 0 uses the active chat session id as the canvas session id; a chat that
  never created a canvas session reads as empty;
- a daemon older than this ADR reports the methods as unavailable.

## 5. Reversal cost

The desktop port is one interface (`StudioBackendPort`) with one adapter. Moving
to REST or Hocuspocus later means adding a second adapter and changing the
composition root, not the store, contracts, or pane. The backend methods are two
dispatch branches and one projection helper; removing them does not change
`CanvasSessionService` storage. The seed marker is one metadata key with one
reader; dropping it is a two-line change.

## 6. Questions the change must survive

### Purpose and necessity

1. **What real problem does this solve?** Edits shown in Studio were not saved
   anywhere and two protocols claimed the same document. The change makes the
   save real and the read single-sourced.
2. **Am I accepting the request without questioning it?** No. The request was a
   full Studio; Phase 0 deliberately delivers the foundation and leaves the
   editor and collaboration out.
3. **Is this complexity premature?** The port and projection are the minimum
   needed to stop losing edits. The controller is a discriminated state machine,
   not a framework.

### Light to extreme use

4. **Lightest case:** one operator, one chat session, no saved document. Studio
   shows the empty state and performs one read.
5. **Everyday case:** one operator opens a session with an HTML attempt, edits a
   heading, and the write returns the new document.
6. **Extreme case:** 2,000,000 characters. The audit and the write accept the
   boundary; one character more is refused by name.
7. **10x/100x load:** the read returns one attempt's primary file, not the whole
   session list. The control socket still carries the file inline, so very large
   documents remain bounded by the 2 MiB guard rather than degrading silently.
8. **Backend unavailable for 5 minutes/hours/days:** the read fails with a typed
   error and a retry; the last rendered document stays on screen until a new
   read succeeds. No local draft is presented as saved.
9. **Malformed, empty, huge, hostile input:** empty content is refused; oversized
   content is refused; malformed answers are rejected at the desktop boundary;
   the iframe remains sandboxed with `allow-scripts` only.
10. **Concurrent writers:** Phase 0 is last-write-wins. The document can be
    overwritten by a later write; this is an explicit limitation until the
    collaboration phase adds a revision precondition.

### Coupling and replacement

11. **Which layers depend on concrete systems?** The renderer depends on the
    control-socket client; the daemon depends on `CanvasSessionService`. The
    store depends only on `StudioBackendPort`.
12. **Which interfaces allow replacement?** `StudioBackendPort`,
    `StudioGatewayClient`, and the pure `projectStudioCanvasDocument` helper.
13. **If X becomes Y tomorrow, what breaks?** Replacing JSON-RPC with REST or
    Hocuspocus replaces the adapter and the composition root. The contracts,
    store, and pane stay. Reversal cost is low.
14. **Is there a single point of failure?** Yes: the Gateway control socket. If
    it is down, Studio cannot read or write. That is the same dependency every
    other desktop surface already has; Studio degrades to a named error.

### Simplicity for the user

15. **What does the user see?** Loading, an empty canvas with one instruction, a
    real preview, or a named error with retry. No protocol, database, or layer
    names.
16. **Is configuration direct?** There is no new configuration. The active chat
    session selects the canvas session.
17. **Would a non-technical user understand it?** Yes: "no saved design yet" and
    "could not load the saved design" are plain statements.

### Honesty and limits

18. **Real limitations:** HTML-only projection, 2,000,000-character ceiling,
    last-write-wins, no live push, and a dependency on a daemon that implements
    the two methods.
19. **Anything omitted?** The pane cannot create the first document in Phase 0;
    generation and creation belong to Phase 1. A session with no HTML attempt
    reads as empty even if it has other files.
20. **Maintenance cost in 6/12/24 months:** low. Two wire methods, one projection
    helper, one adapter, one store. The expensive part is collaboration, which
    this ADR deliberately defers.

## 7. Atomic implementation phases

1. **ADR and contracts** - this document, wire types, desktop contracts, and
   typed errors. Test: decode valid/invalid answers.
2. **Backend truth** - `find`, seed marker, projection helper, control-socket
   methods, factory wiring. Test: no side-effect read, seeded attempts project
   to null, write refuses a missing/non-HTML document.
3. **Desktop port** - `StudioBackendPort`, Gateway adapter, store with stale-load
   protection. Test: empty/ready/error/save/stale answers.
4. **Minimal pane consumption** - load on session change, honest states, persist
   direct edits, audit and export only real documents. Test: component states,
   cross-frame edit ignored, failed write keeps the old document.
5. **Verification** - focused backend tests, focused desktop tests, desktop
   typecheck, i18n gate, and the repository guards that cover the touched files.

Phases 1 and later (editor, generation, collaboration, Hocuspocus) are out of
scope for this ADR.

## 8. Verification plan

- Backend unit: `CanvasSessionService.find` does not create; seeded attempts
  are marked; a real edit clears the marker; the projection selects `index.html`
  and rejects non-HTML attempts.
- Control socket: both methods are in the allowlist; missing dependency answers
  a typed error; read returns `null` for an unknown session; write validates
  content and returns the persisted projection.
- Desktop unit: adapter validation, port error mapping, store load/save/stale
  generation, and audit bounds.
- Desktop component: empty, loading, ready, error, direct edit persisted, edit
  from another frame ignored, export uses the real document, audit refuses the
  empty state.
- Gates: desktop `tsc`, focused Vitest suites, i18n coverage, and the DDD/import
  guards that inspect the touched paths.

## 9. Implementation record

Executed on 2026-12-01 from `C:\DEV WORKSPACE\Projetos\Zavorth`.

### Checks that passed

- **Backend suites** - `node --experimental-vm-modules
  node_modules/jest/bin/jest.js
  tests/domain/sessions/application/StudioCanvasDocumentProjection.test.ts
  tests/domain/gateway/zavorth-gateway-control-socket/controlSocketCanvasDocumentMethods.test.ts
  tests/domain/sessions/application/CanvasSessionService.test.ts
  tests/ai-gateway/canvasWorkspaceRouteActions.test.ts
  tests/domain/gateway/zavorth-gateway-control-socket/controlSocketDesignMethods.test.ts
  --runInBand --forceExit` - 5 suites, 35 tests passed.
- **Desktop suites** - `npx vitest run --configLoader runner
  tests/studio-gateway-backend-port.test.ts
  tests/studio-document-store.test.ts tests/studio-truthfulness.test.tsx
  tests/studio-audit-panel.test.tsx tests/studio-store.test.ts
  tests/studio-design-export.test.ts tests/studio-design-export-gateway.test.ts
  tests/studio-accessibility-audit.test.ts tests/studio-direct-edit.test.ts
  tests/gateway-rpc-router.test.ts` - 10 files, 57 tests passed.
- **Desktop typecheck** - `npm run typecheck` in `apps/zavorth-desktop` passed
  both `tsconfig.json` and `tsconfig.electron.json` with no diagnostics.
- **Localization gates** - `npm run zavorth:i18n:coverage:check --silent`
  reported `PASS`, 1922 catalogue keys and 68,107 translated messages;
  `node scripts/i18n-coverage-diff.mjs --json` reported `OK` with no structural
  or drift violations.

### Delivery notes from the review

- The main-process `GatewayRpcRouter` has its own method switch; both new wire
  methods were added there and covered by `gateway-rpc-router.test.ts`.
- A write now names the projected HTML file explicitly, so an attempt whose CSS
  comes before its HTML cannot have the CSS overwritten.
- A stale `activeAttemptId` produces no document and no write; the projection no
  longer guesses the last attempt.
- `applyStudioDirectEdit` targets the element the preview identified, refuses a
  stale target, and is covered by `studio-direct-edit.test.ts`.
- The false `$0.00 · 0 tokens` direct-edit claim was removed from all 36 builtin
  dictionaries, not only English and Portuguese.

### Not executed

- Root `npm run typecheck` was not run: it requests a 4 GB heap and the host had
  roughly 0.3 GB of free physical memory. The desktop typecheck and the focused
  backend suites above were run instead.
- Targeted ESLint over the backend Studio files was attempted and aborted: the
  type-aware configuration exceeded the 1 GB heap on the same constrained host.
  No lint result is claimed.
- No live Electron end-to-end run and no commit or push were performed.

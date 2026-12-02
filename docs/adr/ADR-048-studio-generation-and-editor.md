# ADR-048: Studio Phase 1 - generation through the one door, editing that saves what it shows

- **Status:** Accepted; Phase 1 implemented with this ADR
- **Date:** 2026-12-01
- **Author:** Zavorth architecture audit
- **Related:** ADR-047 (Studio Phase 0: one document truth, one backend door,
  one auditor), ADR-046 (Studio is the legacy pane), ADR-041 (a value nobody
  proved is unknown, never zero)

## 1. Context and problem

ADR-047 closed the first gap: the Studio pane no longer owns a document that no
backend wrote. It reads the active canvas attempt through
`canvas.document.read`, persists direct edits through `canvas.document.write`,
and audits only a projected document. Phase 0 deliberately stopped there.

Two operator journeys are still missing:

1. **There is no real generation path from the pane.** A session without a
   document shows an honest empty state, but the operator cannot ask Studio to
   create one. The backend already has `DesignGenerationService`, yet it is
   only reachable from agent tools. That service also falls back to
   `synthesizeInteractivePrototype` when the language model is absent or
   fails. Reusing it unchanged would let Studio present a template as if the
   operator's brief had been designed, which is exactly the class of claim
   ADR-041 and ADR-046 removed.
2. **There is no editor.** The pane can preview, audit, and accept a direct
   text edit inside the iframe, but it cannot show the document's bytes, let
   the operator change structure or styles, and save that change. The legacy
   desktop had a code/diff view; the official pane dropped it.

Phase 1 adds both journeys without adding a second source of truth, a second
transport, or a fabricated result.

## 2. Decision

### 2.1 Generation is one more operation on the same door

`canvas.document.generate` is a control-socket method next to
`canvas.document.read` and `canvas.document.write`. It accepts a session id, a
bounded prompt, and an optional model name, and answers with the same
`CanvasDocumentWire` projection that read and write return.

The renderer never talks to a provider. It does not know a base URL, a model
list, or a credential. The Gateway composes the canonical runtime from
`RuntimeCompositionRoot` and performs the generation. This preserves the
single-door invariant of ADR-047 and keeps provider routing where it already
lives.

### 2.2 Studio generation is strict by construction

`DesignGenerationService` gains an explicit synthesis policy:

- `synthesis: 'allowed'` (the default for existing agent tools) keeps the
  deterministic prototype for compositions that intentionally run without a
  model.
- `synthesis: 'forbidden'` is what the Studio door uses. A missing provider, an
  empty model answer, or a failed model call is a named failure. No template is
  written, and the session is left untouched.

The policy is an option of the service, not a flag smuggled through the prompt.
A service that can fabricate must say so at construction; a caller that cannot
accept fabrication must say so at construction too.

An empty answer is also a failure in strict mode. `extractHtmlFromResponse`
wraps a fragment into a document, so an empty string would otherwise become a
valid-looking page with the text "Generated Interface" - a fabricated result
with a real `attemptId`.

### 2.3 The generated attempt is a normal attempt

Generation creates the attempt through the same `CanvasSessionService` used by
every other canvas producer. It sets `activeAttemptId`, persists the files, and
the answer is produced by `StudioCanvasDocumentService.read` - the same
projection the pane already trusts. Generation does not write a document
directly and does not bypass the seeded-attempt rule.

The generated attempt has real files, so it is not marked
`zavorth.canvas.seeded`. Reopening the session shows the generated document.

### 2.4 The editor edits the document, not a copy

The editor tab renders the projected HTML in a plain textarea (no new editor
dependency), tracks dirtiness against the last saved bytes, and saves through
`canvas.document.write`. Revert restores the last saved bytes without a
request. The dirty marker is derived, never stored: `draft.html !==
draft.baseHtml`.

The pane resets the draft when the backend document changes identity
(`attemptId` or `updatedAt`). A generated document therefore replaces a stale
draft instead of silently keeping bytes that belong to another attempt.

### 2.5 Generation and editing are mutually honest

- A generation request is single-flight. The button is disabled while one is
  running, and a second request is refused before it reaches the Gateway.
- A failed generation keeps the previous document and shows the provider's
  failure. It never clears the preview and never inserts a placeholder.
- A save failure keeps the draft and the dirty marker. The operator can retry;
  the pane does not claim the edit was persisted.
- A successful save replaces both the document and the draft base with the
  exact bytes the Gateway returned.

### 2.6 A document budget must include reasoning

The Studio door asks for a bounded reasoning effort (`reasoningEffort: 'low'`).
This is not a provider preference: the service has a fixed 8192-token
completion budget, and a reasoning model can spend the entire budget thinking
and return `finishReason: length` with no content. The strict policy correctly
refuses that answer, but the operator sees a failure instead of a document.

The policy is an explicit constructor option of `DesignGenerationService`, so
agent callers keep the provider's default. The Studio composition is the only
caller that asks for the bounded effort, because it is the only caller that
promises a document within one synchronous request. The option travels through
`createStudioLlmProvider` to the canonical runtime; no surface names a provider
or a model.

## 3. Alternatives considered

- **Call the provider from the renderer.** Rejected: it would duplicate the
  runtime, expose credentials to a sandboxed surface, bypass metering, and
  create a second door that ADR-047 closed. It also cannot persist the attempt
  without a second call.
- **Add a REST endpoint for generation.** Rejected: it is a second protocol for
  the same document. The control socket already carries authentication,
  subscription, and error envelopes.
- **Reuse the existing `zavorth_design_generate` agent tool from the pane.**
  Rejected: the tool surface is an agent contract with tool-shaped parameters,
  and its service still synthesizes a fallback. The pane needs a document
  answer and a strict policy, not a tool transcript.
- **Remove the synthetic fallback from every caller.** Rejected for Phase 1:
  agent compositions that intentionally run without a model rely on it, and
  changing them is a separate product decision. The policy makes the choice
  explicit instead of silently changing unrelated behaviour.
- **Auto-save every keystroke.** Rejected: it turns a slow model call and a
  half-typed tag into persisted states, and it hides failures. Explicit save
  keeps the operator in control and the failure visible.
- **Ship Monaco/CodeMirror.** Rejected for Phase 1: the document is a single
  HTML string, the pane is narrow, and a new editor runtime is a large
  dependency for syntax highlighting. A textarea with honest dirty state is
  the smallest real editor. Syntax highlighting can be added behind the same
  draft contract later.
- **Let the renderer apply the generated HTML optimistically.** Rejected: the
  backend projection is the truth. An optimistic preview could show bytes that
  were never persisted, which is the Phase 0 defect again.

## 4. Consequences

### Positive

- One document truth, one door, one generation policy, one editor contract.
- A model outage is visible and harmless; no template is passed off as design.
- The generated attempt survives reopen and is visible to every other surface
  that reads canvas sessions.
- The editor cannot drift from the saved document: dirty state is a comparison,
  and save adopts the returned bytes.

### Negative

- Generation is synchronous over the control socket and can take as long as the
  model takes. The pane must show a running state and allow no double submit.
- The editor is intentionally plain. Large documents are a long textarea; a
  code editor is a later, replaceable presentation detail.
- The synthesis policy adds a constructor branch to a service that already had
  two behaviours. The branch is the honest expression of a choice that
  previously was implicit.

### Cost of reversal

Removing generation means deleting the method, the client call, the store
action, and the pane controls; the document read/write door and the editor
remain valid. Removing the editor means deleting the tab and the draft module;
the document door is unaffected. Replacing the textarea with a code editor
means implementing the same draft contract behind a different component.
Replacing the control socket with another transport means implementing the
existing port; no caller changes.

## 5. Challenge questions

These are the cases the implementation must answer, not wish away:

1. **Provider is unconfigured.** Generation must fail with a named error before
   any attempt is created. The pane shows the failure and keeps the empty
   state.
2. **Provider times out or returns an error.** Same as above. The previous
   document, if any, stays active and unchanged.
3. **Provider returns prose or an empty string.** Strict extraction rejects an
   empty answer; prose without HTML is wrapped only when it is non-empty. Is a
   wrapped prose fragment a design? No - but the current extractor also accepts
   a fragment. Phase 1 accepts a non-empty fragment as the model's answer and
   records the real usage; it does not invent one.
4. **Provider returns more than the document bound.** The write path already
   enforces `MAX_STUDIO_CANVAS_DOCUMENT_CHARS`; generation must enforce the same
   bound before persisting.
5. **The operator edits while a generation is running.** The generation wins
   only if it succeeds, and the draft resets to the new document identity. The
   pane must disable save during generation or resolve the draft explicitly;
   Phase 1 disables the editor actions while generating.
6. **The operator saves while a generation is running.** Refused by the same
   single-flight rule, with a visible reason.
7. **The session disappears between read and generate.** Generation reports the
   missing session; it does not recreate it silently under the same id unless
   the service's `getOrCreate` contract says so. Phase 1 passes the existing
   session id only when the pane has one; a missing canvas session is created
   by the documented `getOrCreate` path, which is the same path every canvas
   producer uses.
8. **A stale attempt is active.** The projection refuses seeded attempts and
   the write path names the exact HTML file. Generation adds an attempt and
   makes it active; it never edits a previous attempt in place.
9. **Two panes generate for the same session.** The service appends attempts in
   arrival order and the last one becomes active. This is the existing canvas
   contract; Phase 1 does not add a lock. The pane disables its own double
   submit, and the attempt history keeps both results.
10. **i18n.** Every new operator-visible string is a catalogue key. The English
    catalogue is the source of truth; Portuguese is curated by hand; the other
    locales are filled by the product's translation engine and validated by the
    placeholder and glossary gates.
11. **A reasoning model spends the whole completion budget thinking.** The
    answer is empty and the strict policy refuses it. The Studio door therefore
    bounds reasoning effort; the attempt is still created only from a real
    document, never from the reasoning trace.

## 6. Verification

Phase 1 is accepted only with executed evidence:

- Backend unit tests for the strict generation service (no provider, provider
  failure, empty answer, success) and for the dispatch validation of
  `canvas.document.generate`.
- Desktop tests for the generation port, the store's honest states, and the
  editor draft (dirty, revert, identity reset).
- Typecheck of the desktop renderer and electron projects.
- The i18n coverage gate and the locale coverage diff.
- A temporary live test against a real provider (NVIDIA, outside the dev
  workspace) that generates a document and asserts it was persisted. The test
  and its artifacts are deleted after the result is recorded here.
- A live Electron run that opens Studio, generates, edits, saves, and reopens
  the document. The run is recorded with its actual outcome, including any
  step that could not be executed.

## 7. Implementation log

Executed from `C:\DEV WORKSPACE\Projetos\Zavorth` unless a different directory is
named. Every line below is a command that ran; a line without a command is a
result that was read from that run.

### 7.1 Backend unit and contract tests

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js
  tests/domain/surface/design/DesignGenerationService.test.ts
  tests/domain/surface/design/DesignGenerationService.strict.test.ts
  tests/domain/surface/design/StudioDesignLlmProvider.test.ts
  tests/domain/sessions/application/StudioCanvasGenerationService.test.ts
  tests/domain/sessions/application/StudioCanvasDocumentProjection.test.ts
  tests/domain/gateway/zavorth-gateway-control-socket/controlSocketCanvasDocumentMethods.test.ts
  --runInBand --forceExit --silent
```

Result on 2026-12-02 04:01: 6 suites passed, 38 tests passed, exit 0.

A wider run of `tests/domain/surface/design` plus the Studio session and socket
suites produced 120 passing tests and 3 failures that are timing assertions,
not Phase 1 assertions: `DesignCritiqueService` measured 63.71 ms against its
15 ms ceiling, and two `CanvasScreenshotService` tests exceeded their 40 s
timeout while another session's commit held the machine. The Phase 1 suites in
that run passed.

### 7.2 Desktop tests and typecheck

```text
node ..\..\node_modules\vitest\vitest.mjs run --configLoader runner
  tests/studio-document-store.test.ts
  tests/studio-editor-draft.test.ts
  tests/studio-gateway-backend-port.test.ts
  tests/gateway-rpc-router.test.ts
```

Result on 2026-12-02 01:01: 4 files passed, 34 tests passed, exit 0.

```text
npm --prefix apps/zavorth-desktop run typecheck
```

Result: no diagnostics, exit 0. The command covers the renderer and the
electron project.

### 7.3 Internationalization

```text
npx tsx scripts/zavorth-i18n-fill.ts --dry-run
```

Before filling: 2856 catalogue keys; 35 locales each missed exactly
`studio.editor.empty`; English and Portuguese were complete.

```text
ZAVORTH_I18N_BASE_URL=https://integrate.api.nvidia.com/v1
ZAVORTH_I18N_MODEL=minimaxai/minimax-m3.1-flash
npx tsx scripts/zavorth-i18n-fill.ts --concurrency=2
```

Result: 35 entries written across 37 locales; 0 locales incomplete.

```text
npm run zavorth:i18n:coverage:check
```

Result: PASS. 2856 keys, 37 locales shipped, 36 fully covered, 102 816
translated messages, 486 literals outside the catalogue.

```text
npm run i18n:check
npm run i18n:coverage
npm run i18n:glossary
npm run i18n:tm
npm run i18n:bin-table
```

Result: all five passed. `i18n:ratchet` failed with
`hardcodedLocaleTags: 3 / ceiling 0` in `TwoLineComposer.tsx`,
`SessionDetailsCard.tsx`, and `MeetingBrowserDriver.ts`; none of those files is
part of this change, and the ratchet reads the shared working copy. The clean
worktree commit is the environment where that gate is evaluated without the
other sessions' WIP.

### 7.4 Temporary live provider check

The check lived outside the repository at
`C:\Users\ermys\AppData\Local\Temp\opencode\studio-live-llm-check.mjs`, used a
throwaway `CanvasSessionService` under `%TEMP%`, and was deleted after this
record.

```text
tsx --tsconfig <repo>/tsconfig.json studio-live-llm-check.mjs
  STUDIO_LIVE_MODEL=minimaxai/minimax-m3.1-flash
  STUDIO_LIVE_API_KEY=<OpenCode NVIDIA credential>
```

First attempts, before the reasoning policy: MiniMax returned `finishReason:
length` with 8192 completion tokens and 0 content after 181 s; Kimi returned
`finishReason: length` with 0 content after 228 s. The strict service refused
both with `empty-answer` and wrote no attempt. A raw endpoint probe with the
same system prompt and `reasoning_effort: low` returned `finishReason: stop`,
9614 content characters, 2914 completion tokens.

After adding the bounded reasoning option, the same live check produced:

```json
{
  "ok": true,
  "model": "minimaxai/minimax-m3.1-flash",
  "sessionId": "studio-live-llm-check",
  "attemptId": "attempt:406bcd9b-d2a6-484a-8da2-d03fa66dfd0d",
  "generatedChars": 9540,
  "persisted": true,
  "editPersisted": true
}
```

The check asserted that the attempt is active, not seeded, that the document is
HTML, that a direct write changes it, and that a second `CanvasSessionService`
loading the same directory projects the edited bytes. The temporary script,
probe, and storage directory were removed afterwards.

### 7.5 Live Electron

The scenario is `--studio-only` in
`apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs`. It launches the
built Electron app against the in-process acceptance gateway, creates a real
gateway session from the sidebar, opens the right rail through the command
palette action the UI advertises, generates a document, edits it in the Studio
editor, saves it, and reopens the pane.

```text
NODE_OPTIONS=--max-old-space-size=1024 \
  node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs --studio-only
```

At the time of the run, `npm run build`'s renderer typecheck was blocked by an
unrelated `action.next` key in `DecisionCard.tsx` added by another session. The
Electron and renderer artifacts were produced with the same steps minus that
typecheck: `node scripts/build-electron.mjs && npx vite build`.

The first runs exposed two product defects and one harness gap:

1. The titlebar right-rail button executed `view.toggleRightSidebar`, an action
   with no registered handler in the new shell, and the rail state lived in a
   second store the workspace never read. The rail now derives from
   `$workspaceLayout`, and `toggleRightRail`/`setRightRailOpen` delegate to
   `toggleRightPane`/`openRightPaneTab`/`closeRightPane`.
2. `RendererIpcTransport.call` sent `gateway:call` with `ipcSend` and waited for
   `gateway:response`, but the main process only registered an `ipcMain.handle`
   handler and never emitted the response channel. Every renderer gateway call
   hung until the 60 s transport timeout, so no session and no document could
   be created. `GatewayIpcBridge` now answers the send channel with the
   correlated result or the serialized gateway error, and
   `tests/gateway-profile-ipc.test.ts` covers both answers.
3. The scenario read the session id from `session.list`, which is scoped to the
   control socket's current session. It now reads the id from the created
   sidebar item and asks `canvas.document.read` for that exact session.

The Playwright click on the sidebar action can stall while Chromium swaps the
welcome surface for the session view even though the click is delivered. The
harness therefore bounds that click, verifies the session by its real id, and
falls back to the palette action only when no session exists.

Final run:

```json
{
  "ok": true,
  "providerMode": "deterministic-loopback",
  "gateway": { "state": "connected", "sessionCount": 0, "codexCount": 0 },
  "sessionId": "b21c988b-bb03-4331-b679-693c1f8e90d7",
  "generatedChars": 477,
  "previewVerified": true,
  "editPersisted": true,
  "reopenedVerified": true
}
```

The run verified, in order: the sidebar created a gateway session; the command
palette opened the rail; `canvas.document.generate` produced the document; the
preview iframe carried the generated bytes and the stable anchor
`data-zv-id="live-studio-heading"`; `canvas.document.read` returned the same
document; `canvas.document.write` persisted the edit
`<p data-zv-id="live-studio-edit">`; and switching away and back re-rendered the
saved edit from the gateway.

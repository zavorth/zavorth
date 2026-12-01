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

To be completed with the exact commands and results. A claim without an
executed command is not evidence.

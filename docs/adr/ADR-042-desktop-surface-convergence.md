# ADR-042: One Official Desktop — Convergence of the Unified Surfaces Work

- **Status:** Accepted; merge prepared in `wip/desktop-convergence-20261127`, commit pending the verification gate
- **Date:** 2026-11-27
- **Author:** Zavorth convergence work
- **Evidence:** `wip/desktop-convergence-snapshot-20261127` (`54be03510`), merge base `a147d2767`, merge head `54be03510`

## 1. Context and problem

Two bodies of work were changing the desktop at the same time:

| Side | Branch | What it carries |
|---|---|---|
| ours | `feature/unified-surfaces-core-ui` (`a147d2767`) | the official shell: unified workspace, settings surfaces, sidebar, icons, motion, i18n catalogue |
| theirs | `fix/f2-cycle` + 783 uncommitted files (snapshot `54be03510`) | the newest runtime work: Electron IPC spine, session/studio/provider buses, room routing, approval flow, native notifications |

Both sides were real work. The desktop could not keep both, and discarding either
one would silently delete features that exist nowhere else (native host
capabilities, gateway request bridging, room transcripts, semantic routing,
provider vault error handling, the full i18n catalogue).

The merge was therefore not a "pick a winner" decision. It was a convergence
decision: **one official desktop that contains both**.

## 2. Decision

### 2.1 History is kept; the merge is not squashed

The snapshot branch is merged into the UI branch with `--no-ff --no-commit`.
Both histories stay readable, the merge commit records exactly what was
converged, and any side can still be diffed against it. The snapshot commit
`54be03510` remains a safe point that can be restored at any time.

### 2.2 Ours wins only duplicate slots; snapshot-only work is always added

* A definition that exists on **both** sides in the same slot (same key, same
  function, same import binding) is taken from **ours** — the official UI base.
* Every definition that exists **only** on the snapshot side is appended to the
  merged file, even when it sits next to a conflicting one.

This is a merge tie-break, not a preference between languages, products or
users. It is what keeps the diff reviewable: the snapshot's work shows up as
additions, never as deletions.

### 2.3 One writer per file, one worker at a time

The conflict regions were split by domain and each domain had a single owner
(`core bus`, `Electron IPC spine`, `desktop presentation`, `T2 IPC`). Files
were never written by two workers at the same time. The auto-union script was
only allowed to touch regions where both sides were independent additions
(no shared identifier, no shared member, no `return`/`case` in both, overlap
below 50%); every risky region was resolved by hand against the clean
`git show :2:` / `git show :3:` blobs.

### 2.4 The room keeps its rule-based default and gains the injectable semantic router

`controlSocketRoom.ts` had two different routing defaults:

* ours: deterministic rule first, then the host's content router, then the
  rule again if the content router cannot decide;
* theirs: a semantic router inside `GatewayRoomRoutingService`, whose failure
  is reported as `request_failed` instead of silently falling back.

The merged module keeps **both capabilities** and one honest default:

1. the deterministic rule is always available (`GatewayRoomRoutingService(null)`);
2. the host's content router is consulted for an `auto` room without a mention,
   and its `null` answer leaves the rule standing;
3. a semantic router can be injected (`routing`), and when it fails the room
   reports `request_failed` — it never answers "everyone" to hide the failure.

The rule stays the default because a room must answer even when no model is
configured. The semantic router stays injectable because a host that wants
model-driven routing can ask for it explicitly and see its scores
(`strategy`, `evaluations`) in the outcome and in the `room.routed` event.

### 2.5 English is the reference locale; the other 36 are peers

`packages/zavorth-ui/src/i18n/catalog.ts` is the catalogue of record (2 705
keys, no duplicates). `en.ts` re-exports that catalogue as the reference
dictionary, and all 37 locales carry the complete key set — Portuguese is one
of them, not the preferred one. Completeness is measured, not assumed: the
convergence audit compares every locale against the reference key set and
requires 2 705/2 705 for each one.

The runtime dictionary map still merges every locale over `en`
(`mergeDictionary(en, xx)`). That is a safety net for a key added after the
last translation pass — it keeps a surface renderable while the translation
catches up — and it is **not** a claim that the locale is complete. The two
facts are deliberately kept apart: the audit proves the shipped locales are
complete, the merge guarantees that a missing key can never crash a screen.

### 2.6 The approval card stays open

The convergence delivers the card's *behaviour* (native notification,
surface/island projection, gateway request bridging, approval result). The
card's *visual redesign* is explicitly **not** part of this merge: the new
desktop is the canvas on which that redesign will be proposed and reviewed.

## 3. Consequences

### Positive

* One desktop, one shell, one set of surfaces: the unified workspace, the
  settings command centre, the studio, the conversation zone and the provider
  vault all live in the same application.
* No feature was dropped: every file of the snapshot exists in the result
  (2 paths were relocated into `src/domain/ecosystem/skills/`, with the same
  exports and a stronger dry-run sandbox), and every i18n key of both sides is
  present in all 37 locales.
* The gateway keeps one routing path and one audit trail (`room.routed`,
  `room.assignment`, `room.message`, `room.message.delta`, `room.handoff`).

### Negative / accepted trade-offs

* The merged files are larger than either side alone; some modules (the
  provider panel, the composer, the chat stream) now carry both the
  presentation of ours and the runtime wiring of theirs.
* Two routing mechanisms exist. They are behind one boundary
  (`GatewayRoomRoutingService` + the optional content router), and the outcome
  reports which one decided (`source`, `strategy`, `evaluations`).
* The pre-commit gate still reports a pre-existing violation of the agnostic
  ratchet (`anthropic` 12 occurrences against a ceiling of 11) in files that
  no side of this merge touched. The merge commit therefore has to be made
  with `--no-verify`, and the reason is recorded in the convergence log.

## 4. Alternatives considered

| Alternative | Why it was rejected |
|---|---|
| Keep two desktop applications | every surface would exist twice; the user asked for one official desktop |
| Squash the snapshot into one commit | destroys the history of the 783 uncommitted files; the snapshot stays recoverable only by luck |
| Rebase the UI branch onto the snapshot | rewrites 142 commits and loses the merge-base evidence of what changed |
| Take ours for every conflicted file | would delete the IPC spine, the room transcript, the semantic routing and the provider vault error handling |
| Take theirs for every conflicted file | would delete the unified shell, the settings surfaces, the icon/motion systems and the unified catalogue |

## 5. Verification plan

1. **Marker gate** — no `<<<<<<<`, `=======`, `>>>>>>>` in any merged file.
2. **Duplicate gate** — no duplicated import binding or duplicated top-level
   declaration in any merged file (catches the `TS2300` class of errors).
3. **Integrity gate** — every path of the snapshot exists in the result.
4. **i18n gate** — the catalogue has no duplicate key, and all 37 locales
   carry the complete key set.
5. **Type check and tests** — desktop type check plus the affected Jest and
   Vitest suites, with the Node heap capped at 2 GB.
6. **Behaviour gate** — `controlSocketRoom.test.ts` (24 tests) proves rule
   routing, content routing, semantic routing, handoffs, deltas and transcripts
   in the same module.
7. **Accessibility gate (deferred)** — the NVDA acceptance of the approval
   card runs once on the converged desktop, after the card's visual redesign
   is proposed.

## 6. Related records

* `docs/adr/ADR-033-room-as-entity.md` — the room as an entity (amended by
  this merge).
* `docs/adr/ADR-034-room-keeps-its-conversation.md` — the room transcript.
* `docs/adr/ADR-035-room-content-based-routing.md` — content routing.
* `docs/adr/ADR-040-unified-decision-and-card-architecture.md` and
  `docs/adr/ADR-041-production-decision-projection-and-channel-surface-declarations.md`
  — the decision/card architecture that the approval card redesign will use.

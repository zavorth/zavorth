# ADR 0002 — Session Context Anchor and Memory Scope by Identity

- Status: accepted (Milestone 1 — Fases 1.0–1.9 implemented and verified)
- Date: 2026-11-03 (doctor decision added 2026-11-05)
- Author: Zavorth memory work (`feat/memory-scope`)

## Context and problem

Memory today is global by omission. Measured at the baseline (tag `memory-audit-baseline`,
`docs/memory-audit.md`): 61,5% of `user_memory` rows have no workspace at all, so they are visible
to every project of the user. When a scope does exist it is the **last path segment**
(`deriveWorkspaceScope`), so `/work/api` and `D:\outro\api` collide. The scope is re-derived
**every turn** from a hint the surface happens to send (`workspaceScopeBySession`, "most recent
wins"), so a session that wanders into another folder splits its memory mid-conversation.
Channels without a project receive no context at all and write globals.

The gateway already owns the truth that solves this: `projects.db` binds sessions to projects,
`projects.for_cwd` resolves a folder to a project, `projects.set_active` keeps an active project
per profile, and the runtime already enforces a workspace root (`allowedWorkspaceRoots`,
`session.cwd`). The memory layer simply never asks.

## Alternatives considered

- **A. Reinforce optional hints** — rejected: nothing changes by default and it fails in silence.
- **B. Delete global memory** — rejected: destroys legitimate knowledge without a replacement.
- **C. Ask the user to govern memory (opt-in, whitelist, "approve this fact?")** — rejected:
  it governs *on top* of the user. A non-technical person does not understand "scope" or
  "whitelist", and in practice it fails silently — the user approves what they did not read, or
  stops using the feature. It also requires the user to keep their own usage tidy, which is
  exactly what a system must not ask.
- **D. One anchor per session + a scope ladder + evidence-based classification** — **chosen**.

## Decision

1. **One anchor per session, resolved once.** Surfaces report facts only (session-project binding,
   cwd-resolved project, workspace root, git remote, active project). A single resolver in the
   domain core decides, in this order: session project → cwd project → repository signature →
   workspace root → profile active project → profile scope. The first rung is recorded as the
   anchor source and never re-derived, so a session cannot drift scope mid-conversation.
2. **Scope identity is an identity, not a path.** `profile:<id>/project:<id>` for projects,
   `profile:<id>/repo:<remote signature>` for repositories, `profile:<id>/path:<sha256>` for plain
   folders. Renaming or moving a folder therefore does not create a new scope. The label is
   display only.
3. **Three levels, all automatic.** `session` (ephemeral, not persisted), `anchor` (the project),
   `profile` (the user's own facts — the only shared level, and it never leaves the profile).
   Recall is `anchor + profile`; it never reads another profile.
4. **Evidence decides the level, not a guess.** Structural binding (which paths the agent touched),
   graph reachability (`mcc_nodes`/`mcc_edges`), an abstaining pluggable classifier with a safe
   default of `anchor`, and promotion by accumulated reuse across two or more anchors. Semantics
   are deduplicated across scopes; the most specific wins and the other becomes a shadow.
5. **A misclassification never discards memory.** A write is never rejected because of its scope.
   The worst case is a memory stored in the wrong place, which stays readable, stays visible in
   receipts and is corrected by accumulation or by the doctor. Promotion to `profile` requires
   evidence (it is asymmetric to writing), and a relevance gate at recall time prevents a project
   fact misfiled as personal from leaking into other projects.
6. **No null scope exists.** `scope_id` is NOT NULL and uniquely indexed as
   `(user_id, scope_id, key)`. A recall without a scope is an invalid query, never "see everything".
7. **No legacy, no compat.** The launch starts empty, so old memory data is deleted and the old
   code paths (`deriveWorkspaceScope`, last-scope-wins, `workspaceHint`, the `NULL = global`
   filter, the legacy gateway workspace resolver, the single `mnemos_vault` collection) are
   removed in the same commit as their replacement. There is no `compat` flag and no data
   migration code; rollback is `git revert` plus a rebuild of the database.
8. **The doctor is the only governance path.** `zavorth doctor` reads what the memory wrote and
   reports it; `zavorth doctor --fix` (also `--repair`) repairs it. The operator is never asked
   to classify, approve or clean a memory. The repair only **demotes, hides and re-homes**: a
   duplicated fact becomes a shadow, a project fact in the personal profile goes back to its
   project, a memory without a receipt gets one. Nothing is erased — the garbage collector only
   demotes too.
9. **A check that could not run is skipped, never healthy.** The doctor distinguishes "the facts
   say there is nothing wrong" from "the facts were unreachable": the first is a passing check,
   the second is a check named in `skipped`. The vector vault is inspected through a trusted
   MCP path that bypasses the model-call enrichment, because the enrichment would answer about
   the scope of the current session instead of the whole plane.

## Consequences

Positive: real isolation across projects in every surface with one implementation; zero
configuration and zero consent from the user; the anchor survives renames; memory stops being
global by omission; every memory can be traced to the evidence that placed it.

Negative: classification is evidence-based but still heuristic, so it can err (bounded,
visible and auto-corrected); the resolver depends on project facts, so new facts require an
extension of the generated gateway contract (an explicit cross-repository dependency); the old
behaviour disappears at once instead of being retired gradually. The doctor can only demote a
fact towards a scope it can see in the plane: a fact of a project that has no other memory yet
stays where it is, because the target scope has no known identity to move it to.

Reversal cost: low. `git revert` restores the previous behaviour and the empty database makes
data loss impossible; no compatibility path is left to maintain.

## Implementation status

Milestone 1 is complete: Fase 0 (audit + legacy inventory) and Fases 1.0–1.9 are implemented and
verified. The plane ships the `MemoryScope` value object, the `SessionContextResolver` +
`SessionAnchorRegistry` (one immutable anchor per session), the schema with the scope columns and
the recall ladder, the evidence-based write classification (`MemoryWriteScopeResolver` +
`MemoryRelevanceGate`), the Mnemos vault with one collection per scope, the unified brain over
`user_memory`, the channels that resolve the scope from the identity, the doctor of the memory
plane (`MemoryScopeDoctorService`, reached through `zavorth doctor --fix`/`--repair`) and the
quality gates that keep the old paths gone.

The verification of the milestone is recorded in `docs/memory-schema-receipt.md`, in the isolation
suite (`tests/memory/MemoryScopeIsolation.e2e.test.ts`), in the scale benchmark
(`tests/benchmarks/memory/BenchmarkScale100k.test.ts`) and in the CI job that runs the memory
groups (`npm run test:ci:memory`, `npm run test:ci:memory-bench`) together with the textual purge
gate (`npm run memory:legacy-purge:check`) and the schema receipt
(`npm run memory:schema:receipt`). The purge gate reads the tracked tree (`git ls-files`): it
judges the code the repository ships, so the compiled output of a local build never counts as a
residue and the same commit always gives the same answer.

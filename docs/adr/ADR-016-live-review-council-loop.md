# ADR-016 — Live Review Council loop (reviewers actually review)

- **Date:** 2026-11-01
- **Author:** codex/studio-phase1-audit-fixes (with the operator)
- **Status:** accepted

## Context and problem

`review_council` is the agent-callable council. Measured end to end against the real
engine (`POST /api/experience/ask`, Gemini backend), the council answered
`Verdict: approved` in ~7 s with **zero reviewer invocations and zero context files**:

- `ReviewCouncilService.run` calls `GovernedReviewService.run`, which never executes
  actions (`execution: createEmptyExecution()`), so `launch-live-agents` is never
  requested and no reviewer model is ever called.
- The review context is only what the caller provides. The council tool passes no
  diff, no files and no instructions, so `ReviewContextCollector` records
  `0 context file(s)`.
- Findings only enter the pipeline through structured `rawFindings`. Nothing turns
  reviewer output into findings, so the verifier has nothing to discard and the
  Phase A contract line `Dismissals (with reasons):` can never render.

The result is a green shell: an approval-shaped verdict over empty evidence. The
council's own description ("several independent reviewers examine the change,
findings are verified against the real code") was not what the code did.

## Alternatives considered

1. **Keep the council planning-only and relabel the output.** Rejected: it hides the
   gap behind wording and still reports a verdict the operator would act on.
2. **Launch reviewers through a new dedicated review runner.** Rejected: it would be
   a second parallel path next to the swarm scale plane, which the project rules
   forbid ("nenhum caminho paralelo ao swarm central").
3. **Feed heuristic findings only, no live reviewers.** Rejected: heuristics are a
   floor for headless runs, not a substitute for the reviewers the operator asked
   for; it would reproduce the same green-shell problem with more decoration.
4. **Chosen: close the loop through the existing governed pieces** — collect the
   workspace diff read-only, launch the reviewer roster through the swarm scale
   plane under an approval-harness decision, extract findings from reviewer output,
   and let the existing verifier/reconciler produce verdict and dismissals.

## Decision

Four pieces, all behind ports so any of them can be swapped without touching the
others ("trocar de coração"):

1. **`ReviewWorkspaceContextPort`** — read-only review context (files + diff text).
   Default implementation collects the pending git diff; a GitHub PR source, an
   explicit patch, or a test double replaces it without changing the council.
2. **Live reviewer dispatch through `SwarmScalePlanePort`** — the council roster is
   launched as explicit agents (the plane already accepts a roster), read-only,
   `allowMutatingTools: false`, each reviewer carrying its own resolved model and an
   instruction that demands a strict findings JSON. The blind reviewer keeps its
   isolated context (the plane already isolates context per agent).
3. **Governed approval** — before launching, the council consults
   `UnifiedApprovalHarness.evaluateAutoApproval` with a `low` read-only risk and the
   session id, exactly like the governed skill auto-invocation already does. The
   resulting approval id is what the review policy gate requires. No mandate, no
   launch: the council then reports the approval requirement instead of inventing
   findings.
4. **`CouncilFindingsExtractor` port** — parses one reviewer's output into findings
   with a Zod contract. Fail-closed per reviewer: unparseable output yields no
   findings from that reviewer plus a receipt naming the reviewer and the parse
   failure, never a fabricated finding and never a silent drop.

The existing `ReviewFindingNormalizer` / `ReviewFindingVerifier` /
`reconcileCouncilFindings` pipeline then runs unchanged on the extracted findings,
which is what produces findings, verifier discards, challenges and the
`Dismissals (with reasons):` section.

## Consequences

Positive:

- The agent-facing council performs a real review and its verdict is backed by
  reviewer receipts; the Phase A contract can render in a real agent response.
- Every new dependency sits behind a port: git today, GitHub tomorrow, another
  extractor or another plane later, without touching the council.
- Launch stays approval-gated and read-only; no new mutation or egress surface.

Negative / honest limits:

- Reviewer quality is bounded by the models the operator configured; the default
  headless assignment is the first catalog reasoning model, which may be a weak
  free model. Reviewer models should be pinned per workspace for serious reviews.
- The extractor is strict: a reviewer that answers in prose contributes nothing
  (recorded as a parse-failure receipt). That is deliberate — a noisy parse would
  invent findings.
- Cost: one live call per reviewer per council run. The council is not free.
- No streaming progress yet; the run is synchronous inside the tool call.

## Reversal cost

Low. The ports mean the git collector, the plane, the approval consult and the
extractor can each be replaced independently. Removing the live loop returns the
council to planning-only by not requesting the launch — the planning path stays
intact and tested.

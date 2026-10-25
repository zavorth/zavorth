---
name: review-council
description: Run a multi-reviewer governed review with isolated specialist lenses, a blind reviewer, cross-verification against real code, and an approval-gated fix loop.
license: Zavorth-Internal
---

# Review Council

Use this native skill when a change needs deep review: several independent reviewers examine the same change, each blind to the others, and a synthesis pass verifies every finding against the real code before a verdict. For a single-pass review use the code-review skill instead.

## Model Selection

- Resolve one model per reviewer from the configured providers.
- Resolution order: model pinned for the reviewer role, then model pinned for the council, then automatic pick from healthy providers.
- Automatic pick prefers the largest available reasoning model on a provider that answers.
- If only one provider works, every reviewer runs on that model. Never block or fail a review because a second model family is unavailable.
- When the author model equals the reviewer model, state the reduced independence in the verdict and review anyway.
- Model choice is never surfaced as a requirement to the operator; it is an internal resolution detail.

## Council Composition

Compile reviewers through the governed review agent orchestrator using the existing role kinds, with these lenses:

| Lens | Role kind | Brief |
| --- | --- | --- |
| Correctness | bug-review | Logic errors, broken conditions, nullability, unhandled paths |
| Security | security-review | Authorization bypass, injection, data exposure, unsafe operations |
| Regression | regression-review | Callers of changed functions, contract breaks, missing migration paths |
| Policy | policy-review | Project conventions, approval boundaries, contract violations |
| Robustness | bug-review | Runs blind: edge cases, silent drops, unbounded growth, failure modes |

The robustness lens receives no intent briefing. Intent suppresses scrutiny of paths the author declared intentional, and hardening gaps hide exactly there.

## Isolation Rules

- Each reviewer runs in a fresh context with only its lens brief and the review input.
- Reviewers never see each other findings, prompts, or intermediate output.
- The blind reviewer receives the raw diff only: no commits, no plan, no justification.
- Every reviewer is read-only. No reviewer edits files, applies fixes, or writes outside the review workspace.

## Execution Flow

1. Collect scope: diff, changed file list, base ref, and intent from commits and project rules. Record the workspace under the governed temp area.
2. Dispatch all lenses in parallel as subagents with identical input and per-lens instructions, so wall time is bounded by the slowest reviewer.
3. Normalize findings into records: title, severity, confidence, file, line, evidence, recommendation, source lens.
4. Verify: open every cited file and line against the real code. Discard findings whose citation does not exist. Re-rate severity from what the code actually does.
5. Reconcile: group findings by file and line. Independent agreement across lenses raises confidence. Disagreement opens a refutation round where the challenged reviewer must defend with code evidence or retract.
6. Verdict: produce the report described below.

## Reconciliation Rules

- Two lenses independently flagging the same defect is strong signal and ranks at the top.
- One lens flagging a defect another lens cleared is a disagreement, not a dismissal: run refutation before deciding.
- Every dismissal carries a one-line reason. Silent dismissal is prohibited.
- A dismissal that rests on an assumed data shape or size is only valid after the assumption is measured against real data.
- When verification requires a manual check, encode the invariant as a test even when the finding is dismissed.

## Verdict Rules

- Severity scale: critical, high, medium, low, info.
- Only evidence-backed findings survive verification.
- Approve when no critical or high findings survive the flow. Revise when any critical or high finding survives.

## Fix Loop

- Fixes are never applied inside a review round. The council reports; the operator decides.
- After operator approval, route each fix through the governed action pipeline: preview, scanner, approval when required, execution, receipt.
- Re-dispatch the council on the fixed scope, limited to five rounds total.
- Expect severity to decline each round. A round that repeats prior critical findings means the fix missed the cause; report it instead of applying another patch.

## Anti-Mutation

- Capture the repository status snapshot before dispatch and after collection.
- If a reviewer or verification step modified tracked files, stop before any fix and surface the diff. The artifact under review may have been silently mutated.
- Untracked build leftovers are reported but do not stop the round.

## Degradation

- A reviewer that fails by quota, timeout, or empty output is marked unavailable in the report.
- The council continues with the surviving reviewers; a single surviving lens still produces a verified verdict.
- Environment failures are terminal for the round, not for the review: re-dispatch with a fresh scope when the operator asks.

## Output

Return a council report containing: scope and base ref, reviewer roster with resolved models and availability, verified findings ordered by severity with confidence and evidence, disagreements with their refutation outcome, dismissals with reasons, and the final verdict with the approval state for proposed fixes.

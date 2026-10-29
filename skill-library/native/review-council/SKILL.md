---
name: review-council
description: Run a multi-reviewer governed review with isolated specialist lenses, a blind reviewer, cross-verification against real code, and an approval-gated fix loop.
license: Zavorth-Internal
---

# Review Council

Use this native skill when a change needs deep review: several independent reviewers examine the same change, each blind to the others, and a synthesis pass verifies every finding against the real code before a verdict. For a single-pass review use the code-review skill instead.

## Reviewer Registry

The roster is data, not code. Reviewers live in `config/review-council.json`
(product default) and can be overridden or extended in
`.agents/review-council.json`. Each entry declares id, name, objective (the
lens prompt), kind (governed review role), blind (receives the raw diff
only), and a free-text model preference.

- Add, edit, reorder, or retire reviewers (`enabled: false`) by editing the
  registry file, or by asking the assistant in natural language, which edits
  it through the governed self-modification path.
- Adding a reviewer requires no engine change: the planner compiles whatever
  the registry declares, the reconciler groups by whatever reviewers report,
  and one worker runs per reviewer.
- Retiring is preferred over deleting, so intent stays reviewable.

## Model Selection

- The engine never matches models itself. The assistant resolves each reviewer's free-text preference ("usa o modelo X do provider Y", "auto") into a concrete { providerId, modelId } against the provider catalog and hands the references to the engine.
- Operator pins recorded in the request report as operator-pinned; assistant resolutions as llm-resolved; headless runs fall back to the catalog's first reasoning-capable model (default); a reviewer without any model stays unresolved and flags the plan degraded.
- Never demand a second provider or model family; degrade and report instead.
- When the author model equals the reviewer model, state the reduced independence in the verdict and review anyway.

## Invocation

- Agent tool: `review_council` with the request text and the model references the assistant resolved; add `fix` for the structured fix brief, `target: pr` with `pr` for pull requests. Registered in the coding tool runtime, so it is available on every surface that speaks the tool protocol.
- Terminal: `zavorth review --council` or `zavorth review-council`.
- Any surface: "revise isso com o conselho" in natural language, naming models and providers in the same sentence.
- The council runs read-only by default; fixes stay behind the approval gate.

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

## Presentation

- When delivering the council result, present it visually via widgets using PrismUI macro-templates: `metric-card` for the counters (reviewers, findings, blocking findings, rounds), `data-table` for the verified findings (severity, file, line, confidence, evidence, source lens), and `timeline-view` for the fix-loop rounds and next actions.
- The `review_council` tool calls `zavorth_show_widget` with these macro-templates using the snapshot from `ReviewCouncilZavorthControlPresenter`, and records each generated widget in the `WidgetRenderTranscript` so session history is preserved across turns.
- Use `request` with models resolved from operator instructions (e.g. `{"security": "provider/model"}`).
- The `review_council` tool output also includes the structured text report and the council control snapshot as a JSON block, so non-rendering channels receive the complete text without information loss.
- Name a motion token from the universal vocabulary only on surfaces that declare entrance motion; the answer is never animation code.
- On surfaces that cannot render widgets, the output degrades cleanly to structured text with the honest reason.
- Prism templates default to data-driven declarative schemas (`bodyHtml` with mustache-style tokens and `{{#each}}` loops). For complex custom visualizations, declarations can provide a sandboxed `renderer` executed in an isolated VM sandbox (`vm.createContext(Object.create(null))` without access to `process`, `fs`, `fetch`, or `require`). Should a dynamic renderer encounter a runtime exception, the factory degrades gracefully to the static declarative `bodyHtml` and text representation.

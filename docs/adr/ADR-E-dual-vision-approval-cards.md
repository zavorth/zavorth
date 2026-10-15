# ADR E: Approval cards are dual-vision — untrusted AI layer plus inviolable deterministic layer

- Status: Accepted (recorded; not implemented — deferred by design)
- Date: 2026-10-15
- Scope: approval card rendering, semantic approval classification, operator surfaces

## Context

Approval UX is drifting toward natural-language assistance: the semantic
approval pipeline classifies free-text operator answers, and cards are
increasingly summarized or narrated by model output. A card whose
actionable content (what is being approved, scope, expiry, risk) is produced
by an LLM layer is a prompt-injection surface: whoever controls the text
that feeds the narrator can steer what the operator believes they are
approving.

## Decision

Every approval card must be rendered as two strictly separated layers:

1. **AI layer (untrusted).** Model-produced prose: explanations, context
   summaries, "why this matters" narration. Content of this layer is
   never authoritative and may be influenced by untrusted input; it must
   be visually demarcated as advisory.
2. **Deterministic layer (inviolable).** Machine-rendered, code-produced
   facts: capability tags, scope, risk class, expiry, decision tokens,
   receipts. Rendered only by deterministic code paths from governance
   contracts (ApprovalPostureResolver results, mandate limits, queue
   items). No model output can enter this layer.

Only the deterministic layer may carry the actionable controls (approve /
deny tokens, scope choices, deadlines). Any mismatch between the two layers
resolves in favor of the deterministic layer, and the card must surface
the mismatch rather than hide it.

## Consequences

- Prompt injection can at worst degrade prose quality, never decision
  integrity.
- Operator trust anchors on a layer that is reproducible from contracts
  and auditable in the proof ledger.
- Card renderers must treat model output as untrusted content (taint
  discipline applies).
- Requires a token/style contract for the deterministic layer across
  surfaces before implementation; recorded now so card evolution does not
  regress into single-layer narration.

## Relations

- Depends on the taint quarantine discipline enforced in the Sentinel
  (CORRECTION A) for the untrusted layer.
- Pairs with ADR C (envelopes bounded by resource limits) — the
  deterministic layer renders exactly those bounded descriptors.

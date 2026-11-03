# ADR-017 — Council request detection without pattern matching

- **Date:** 2026-11-03
- **Author:** codex/studio-phase1-audit-fixes (with the operator)
- **Status:** proposed

## Context and problem

`review_council` was reachable from natural language only through
`parseReviewCouncilDirective` — a fixed list of eleven regular expressions
covering Portuguese and English (`conselho`, `council`, `review team`,
`deep review`, `vários revisores`, …). It is wired in two places that push
`requestedTools: ['review_council']` into the agent request:
`SurfaceOperationalIntentService.classify` and
`ExperienceCoreService.resolveExperienceRequestedTools`.

Measured consequences:

- A request in French, German or any uncovered phrasing silently does not
  reach the council. The operator gets prose, not a review, with no signal
  that anything was missed.
- Adding a language means adding patterns. The list grows without bound and
  still misses phrasing inside a covered language ("quero uma segunda
  opinião de dois modelos diferentes antes do commit").
- It is a rigid rule doing a semantic job, which the project rules ban for
  this class of decision.

The deeper fact the fix has to respect: `review_council` is a tool the agent
can already call. It is registered, security-classified, effect-classified
and allowed in the built-in profiles. It is simply not discoverable enough
for the model to choose it — it is absent from `ToolGroupCatalog` and from
the literal-request heuristics, so the only bridge from free text to the tool
was the keyword list.

## Alternatives considered

1. **Keep the pattern list and grow it.** Rejected: the failure mode is a
   silent miss in an uncovered language; it does not converge.
2. **Add an LLM classifier call before routing.** Rejected for now. It adds
   a mandatory model call to every request, and because a fallback is banned
   the council would become undetectable whenever no provider is configured.
   It also duplicates the decision the model's own tool call already makes.
3. **Expose the council as a first-class agent capability and let the model
   decide.** Chosen.

## Decision

Remove `ReviewCouncilDirective` and both call sites. Council detection
becomes the model's tool call:

- The engine exposes `review_council` in the agent tool catalog with a
  description that states when to use it, and keeps it allowed in the
  built-in profiles.
- The only deterministic routing the engine keeps is literal tool naming —
  the operator types the tool id or a shape of it (`use review_council`).
  That is shape matching over an identifier, not keyword intent matching,
  and it is language-independent by construction.
- Everything else — "revisa isso com o conselho", "quero uma segunda
  opinião", "second opinion from two models before commit", in any language
  — is the model's decision, made with the tool description, the
  conversation and the catalog.

## Consequences

Positive:

- Truly language-agnostic: nothing in the engine enumerates vocabulary.
- Removes a whole class of silent misrouting; an unhandled phrasing now
  fails as "the agent did not use the tool", which is visible and fixable,
  not as "the engine did not understand".
- Deletes code and its tests instead of adding a parallel mechanism.

Negative and honest:

- Detection quality is now the model's, bounded by the tool description.
  A poorly described tool is a silent miss again.
- No deterministic routing when the model does not call the tool. That is a
  UX gap, not a correctness gap — the council is advisory.

## Reversal cost

Low. Re-adding a detector is additive. The absence of the detector has to be
re-validated against the live model, which is the gate below.

## Verification gate (must pass before the detector is deleted)

With the detector removed, a natural-language council request in pt-BR and
English must make the live agent call `review_council`. If it does not, the
work belongs in tool exposure and description first — never in a new
detector.

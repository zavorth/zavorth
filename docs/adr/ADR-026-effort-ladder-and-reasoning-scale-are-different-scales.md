# ADR: The effort ladder and the reasoning scale are two different vocabularies

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The product exposes two scales that both answer "how hard should the model
work", and a third that a provider calls its own knob.

- The **effort ladder** is a Zavorth concept: `low`, `standard`, `high`,
  `ultra-code`. It says how much effort a *run* is allowed to spend, and it
  carries a budget, a routing decision and an approval verdict.
- The **reasoning scale** is the vocabulary users and providers talk about:
  `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra`. It says
  how hard the *model* should think, and a host may cap it.
- The **provider reasoning effort** is what a provider actually accepts. It
  is a smaller vocabulary still.

The two scales share four words — `low`, `medium`/`standard`, `high` and the
top of the range — which is enough to make a single enum look reasonable and
be wrong.

Collapsing them produces a bug that is hard to see: a user who asks for `low`
reasoning gets a run that is allowed to spend `low` effort, which is a
different promise, and the approval verdict is computed against the wrong
number.

## Alternatives considered

1. **One enum for everything.** Rejected: it collapses three questions —
   how much may this run spend, how hard should the model think, and what
   does the provider accept — into one value. The approval verdict, the
   budget and the provider request would all read the same number and mean
   different things.
2. **Keep them separate, and map explicitly.** Chosen.

## Decision

The scales live in separate modules with separate types, and they meet only
through explicit mapping functions:

- `normalizeEffortLevel` resolves any spelling to a ladder level;
- `mapEffortToProviderReasoning` maps a ladder level to the provider
  vocabulary;
- `mapEffortToInternalEffort` maps a ladder level to the internal budget
  vocabulary;
- `decideReasoningScale` resolves a requested reasoning scale against a cap
  and says *why* it landed there: `as-requested`, `capped` or `fallback`.

The reasoning scale carries a decision reason because a user who asked for
`ultra` and received `high` has to be able to learn that the request was
capped. The ladder does not carry one because it is a budget, not a
negotiation.

## Consequences

- The approval verdict is computed against the ladder and the provider
  request is computed against the reasoning scale. Neither can silently
  change the meaning of the other.
- A surface that shows an effort level and a reasoning level side by side has
  to label them, because they look alike.
- The mapping functions are the only place the vocabularies touch, so a
  change in either one is a change in one place.
- A new provider scale is a change to the provider vocabulary and to the
  mapping, not to the ladder.

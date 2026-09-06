# Effort Router

`EffortRouterService` compares registered execution capabilities before a
mission runs. It prefers a direct API or script over browser automation, and
browser automation over desktop perception when confidence, availability,
cost and latency support that choice.

The router does not discover or invent capabilities from free text. A caller
provides registered candidates with:

- capability id and route kind (`api`, `script`, `browser`, `desktop`, or `manual`)
- availability and confidence
- estimated latency and cost
- whether the route mutates state
- optional risk category

The result explains the selected route, all excluded candidates, the score, and
the active policy decision. When a risk posture is `approval`, the route may be
selected but remains approval-gated. When it is `blocked`, all matching routes
are excluded.

The same decision is available through the Action Harness as
`execution.effort-route`, so CLI, dashboard, channels and LLM callers receive
the same explainable route and receipt.

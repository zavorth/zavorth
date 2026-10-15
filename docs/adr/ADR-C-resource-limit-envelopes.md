# ADR C: Future envelopes are bounded by resource limits, not raw arguments

- Status: Accepted (recorded; not implemented — deferred by design)
- Date: 2026-10-15
- Scope: approval request envelopes ("cards"), tool budgeting, mandate delegation payloads

## Context

Approval cards and delegation envelopes today carry the raw arguments of the
requested operation (command strings, file contents, arg maps). That couples
the approval surface to the shape of every tool's input schema, leaks
sensitive payload material into queues, receipts and operator surfaces, and
lets an oversized request smuggle itself past human review as an
innocuous-looking line item.

## Decision

When envelope evolution is taken up, approval and delegation envelopes must
describe the operation by **resource limits** — the quantitative envelope of
the effect — rather than by raw arguments:

- what class of capability is requested (capability tags, never literal
  tool names);
- bounded descriptors such as target scope, byte ranges, object counts,
  wall-clock ceilings, estimated cost tiers and risk class;
- payload references (hashes / vault handles) instead of inline payloads,
  with the operator surface resolving them only on explicit demand.

Raw arguments stay with the executor. Envelopes carry what a human needs to
judge the blast radius.

## Consequences

- Operator cards stay compact, comparable and leak-resistant.
- Envelope size is naturally bounded; no card can embed unbounded payloads.
- Tool schemas evolve freely without breaking the approval contract.
- Requires a payload vault (or equivalent reference resolution) before this
  can ship; that dependency is the reason it is recorded and not built now.

## Relations

- Extends the capability-tag consult introduced in
  `UnifiedApprovalHarnessService.consultMandateDelegation` (FASE 1).
- Pairs with ADR E (deterministic card layer renders the same envelope
  inviolably) and ADR F (secret masking on reads).

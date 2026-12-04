# ADR-001: Z-Canvas Engine — Node Schema, Tolerance Policy and Decoupling

- **Status:** Accepted
- **Date:** 2026-10-12
- **Scope:** `src/domain/surface/canvas/` (Marco G1-G4)

## Context

The Studio needs to generate screen documents from natural language. LLM
output is inherently untrusted: payloads may be malformed, contain unknown
node types, duplicate ids, or mixing languages. A broken document must never
reach the Studio renderer.

## Decision

### D1 — Five node families in a recursive discriminated union

The document plane is modeled as `CanvasDocument { schemaVersion, canvasId,
title, nodes }` over a Zod discriminated union of five node families:
**container** (recursive, layout grid/stack/columns), **card**, **metric**,
**flow** and **ticker**. Extensibility: a new family is one schema object +
one member in the union + tests; `schemaVersion` gates contract evolution.

### D2 — Tolerance policy: partial salvage, not all-or-nothing

The generation pipeline validates the whole document first (fast path). On
schema failure it performs a recursive node-by-node salvage walk:

- Valid nodes survive untouched (containers keep their salvageable children).
- Unrecoverable nodes are REPLACED by informative diagnostic cards (type
  `card`) carrying the original id and the failure reason — the Studio
  renders them, making data loss visible instead of silent.
- The full fallback document (single degradation card) engages only when the
  payload shape is unrecognizable or ZERO nodes are salvageable.
- Duplicate ids are dropped whole-document (first occurrence wins).

Rejected alternative: coercing invalid fields to defaults — hides data
problems from the operator; we discard with diagnostics instead.

### D3 — Decoupling through ports and adapters

The generation service depends exclusively on
`ICanvasGenerationProviderPort`; providers return UNTRUSTED payloads of any
shape. `LlmCanvasGenerationAdapter` is the only SDK-aware component (narrow
structural chat port — any ILlmProvider-shaped client fits). Transport
failures propagate as typed errors so the defensive fallback engages
upstream.

### D4 — Output language contract

The enriched context carries `outputLanguage` (default `'pt'`, the canonical
registry tag; regional variants such as `pt-BR` resolve onto it through
`LOCALE_ALIASES`). The adapter enforces it STRICTLY in the system message for
every human-readable text (titles, bodies, labels, values, deltas, steps,
ticker items).

## Consequences

- The Studio renderer never receives an invalid document.
- Partial salvage trades strictness for availability: a payload with one bad
  node yields a usable canvas with a visible warning card instead of a
  blanket failure.
- Providers stay swappable; the canvas domain holds no SDK imports.
- Adding a node family requires: one Zod schema, one union member, salvage
  walk coverage (automatic — it validates by schema), and renderer support
  in the frontend.

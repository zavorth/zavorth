# ADR-058 — Native tool delivery on OpenAI-compatible routes

- **Status:** Accepted
- **Date:** 2026-12-11
- **Authors:** OpenCode (audit + real-call verification session)

## Context and problem

A real desktop chat turn (NVIDIA `nemotron-3.5-super-vl-120b-a12b` through the
Zavorth gateway) produced a plain-text answer with **no tool calls at all**,
even though `zavorth_show_widget` and `web_search` declare
`exposure: 'always'` and the model emits native `tool_calls` when the same
tools are sent directly to the NVIDIA endpoint (verified 2026-12-11).

Root causes found by tracing the request path:

1. OpenAI-compatible adapters attach `tools` to the request body **only**
   through the constrained-decoding payload
   (`buildEnabledOpenAiConstrainedPayload`), which requires
   `options.constrainedDecoding.enabled === true`.
2. No production caller ever sets `constrainedDecoding` (only tests do), so
   native tools never reach any OpenAI-compatible model. The textual
   emulation fallback is the only path left, and models routinely ignore it.
3. The constrained negotiation also conflates structured-output support with
   native tool calling: an `openai_compatible` route without declared
   `structured_output` negotiates `unsupported` → `dsl_fallback`, and the
   broker then strips the request — even for tool-only calls the route could
   honor natively.
4. The constrained formatter always emits `strict: true` on tool schemas.
   Strict OpenAI mode requires fully-required schemas, which general product
   tools do not satisfy; strict must be opt-in per call.
5. `web_search` has an extra resolver gate (`shouldExposeWebSearch`) that
   ignores its declarative `exposure: 'always'`, and the desktop web-search
   toggle was never wired into the send payload.

## Alternatives considered

1. **Prompt-only fix** (instruct the model harder). Rejected: proven
   insufficient — with tools actually sent, the same model calls them; with
   tools not sent, no prompt can conjure a widget or an image search.
2. **Set `constrainedDecoding` in the agent executor.** Viable, but spreads
   negotiation knowledge into every caller. The broker already owns the
   "how will tool calling work on this route?" decision.
3. **Attach tools unconditionally in every OpenAI-compatible adapter.**
   Rejected: models without tool support would 400, and it bypasses the
   capability negotiation the F9 design deliberately centralizes.

## Decision

- The **UniversalCapabilityBroker** synthesizes a constrained-decoding
  request (`{ enabled: true }`) when the caller did not provide one, tools
  are present, and the route's model declares native tool support
  (`tool_call`). The existing gate forwards it to the inner adapter only on
  a `native_constrained` receipt, injecting the synthesized flag when the
  caller omitted it.
- **Negotiation** treats a tool-only request (no JSON schema) on a
  tool-capable route as natively constrainable regardless of declared
  structured-output support. Structured-output requests keep today's rules.
- **Strict mode becomes opt-in** (`ConstrainedDecodingRequest.strict`,
  default `false` for tool payloads). Structured-output `response_format`
  keeps `strict: true`.
- When the plan is `native_constrained`, the broker **skips textual
  emulation prompt injection** — native schemas carry the contract.
- `web_search` exposure respects its declarative `exposure: 'always'`
  unless the caller explicitly disables web tools in metadata; the desktop
  toggle is wired end-to-end (protocol params → port → stores → SessionBus).
- Conversational onboarding: when LLM extraction fails but the latest user
  message clearly answers the pending question, the raw reply is recorded
  deterministically instead of re-asking forever.

## Consequences

Positive: declared always-exposed tools actually reach models on
OpenAI-compatible routes; one negotiation owner; models without native tool
support keep the emulation path unchanged.

Negative: routes whose catalog `tool_call` flag is wrong will now receive
tools and may 400; the runtime fallback chain already retries other
routes, and the tracker can demote the route after observed failures.
Strict-mode structured-output callers must opt in explicitly.

## Reversal cost

Low: remove the synthesized request in the broker and the tool-only
negotiation branch; behavior returns to emulation-only.

## Challenge questions (summary)

- Light case: one chat turn, one capable model — tools attached, model may
  call or answer directly. Medium: 252 registered tools — exposure pinning
  keeps always-exposed tools first. Extreme: catalog lies about tool
  support — endpoint errors feed the existing fallback/tracker demotion;
  no silent stub answers are fabricated.
- Malformed input: empty tool set negotiates nothing. Concurrent sessions:
  negotiation is pure per call.
- Swap test: changing provider family changes only negotiation inputs
  (protocol family + catalog flags), not caller code.
- User surface: unchanged; widgets/search appear when the model uses them.
- Honest limitation: a model may still choose a plain-text answer; this ADR
  makes tools *reachable*, it does not force calls.

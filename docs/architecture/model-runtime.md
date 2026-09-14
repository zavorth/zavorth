# Model Runtime Architecture (Canonical LLM Execution Backbone)

This document describes the unified model runtime: one canonical backbone shared by
CLI, desktop, dashboard, ACP, Telegram, other channels, cron, the AI Gateway and
external agents. It is operational documentation — no secrets, no vendor SDK names
in the core.

## Layers

```text
surfaces & transports (CLI / desktop / dashboard / ACP / channels / cron / gateway)
        |
        v
composition root  -- src/runtime/agent/RuntimeCompositionRoot.ts (ONE engine per process)
        |
        v
canonical runtime -- src/services/llm/LlmRuntimeService.ts (implements CanonicalModelRuntime)
        |          -- src/runtime/agent/AgentRunNativeToolLoopService.ts (official tool loop)
        |          -- src/runtime/agent/AgentLLMRuntime.ts (compat facade, legacy-escape only)
        v
route resolution & policy
        |          -- src/services/llm/RuntimeRouteResolver.ts   (provider/model/protocol/endpoint/credentialRef, late-bound)
        |          -- src/services/llm/RuntimeFailurePolicy.ts   (taxonomy-driven retry/fallback + bounded backoff)
        |          -- src/services/llm/ToolCallingCapabilityPolicy.ts (observed > catalog > unknown, confidence + TTL)
        |          -- src/services/llm/ToolCallValidationBoundary.ts (name/args validated, JSON repaired)
        v
adapters & plugins
                   -- src/providers/ProviderFactory.ts (registry -> adapter)
                   -- src/providers/plugin/ProviderPluginSeam.ts (public provider plugin seam)
                   -- src/providers/EmulatedToolCallingProviderDecorator.ts (single emulation mechanism)
```

## Contracts

Defined in `src/contracts/runtime/model/` (single source of truth):

- `ResolvedModelRoute` — providerId, modelId, protocol, normalized baseUrl,
  `credentialRef` (an env VAR NAME like `env:OPENAI_API_KEY`, never the value),
  toolCalling/streaming/structuredOutput modes, capabilities, routeReceiptId.
- `ModelCapabilities` + `CapabilityEvidence` — every capability value carries a
  source (`catalog` | `adapter` | `probe` | `observed`), a confidence and an
  optional expiry (`expiresAt`) for learned (behavioral) evidence.
- `NormalizedModelRequest` / `NormalizedModelResponse` — the one request/response
  shape; native and emulated tool calls leave the runtime in the SAME shape
  (`metadata.toolCallOrigin` records provenance for diagnostics only).
- Failure taxonomy — every surfaced error has exactly one class
  (`authentication`, `authorization`, `not_found`, `rate_limited`,
  `invalid_request`, `provider_unavailable`, `network`, `malformed_response`,
  `aborted`, `unknown`) with a human next step attached
  (`RuntimeModelFailureError`, message `... Next step: ...`).
- `RuntimeRouteReceipt` — ONE receipt per call linking route + attempts
  (provider, model, status, fallback flag, duration, sanitized error). Emitted on
  the canonical result metadata under `routeReceipt`.

## Runtime behavior guarantees

- **Late binding** — provider, model, protocol, endpoint and credential
  reference are resolved together at execution time; nothing is frozen at
  import time. Surfaces pin nothing.
- **Fallback is policy, not silence** — only the failure taxonomy decides model
  retries and provider hops. `authentication`/`authorization` never hop providers.
  A pinned hop (`allowFallback: false` or composition pin) surfaces immediately.
- **Bounded resilience** — retry timing comes from
  `RuntimeFailurePolicy.retryDelayMs`: provider `Retry-After` wins (capped),
  otherwise exponential backoff capped at 8s; the sleep is abort-aware.
- **Tool calling** — native calls are never passed through a text repairer;
  models without native tools use the existing emulation decorator. Every call
  (native or emulated) passes the same validation boundary: the name must be in
  the declared set, arguments must be a plain object (broken JSON is repaired or
  the call is REJECTED — never executed, never fabricated).
- **Credential isolation on fallback** — a fallback provider always uses its own
  default model and its own credential ref; a provider-specific model or secret
  never crosses to another endpoint.
- **Secret-free artifacts** — routes, receipts, diagnostics and telemetry carry
  references and sanitized messages only.

## Surfaces & loops

- `AgentRunLlmRuntimeExecutor` + `AgentRunNativeToolLoopService` are the official
  agent loop: per-round receipts (`AgentRoundReceipt`) and a normalized turn
  state (`AgentTurnState`: native/emulated/repaired/retried/compacted metrics,
  `approvalDeferred`, `aborted`) attached to run metadata along with the
  canonical route (`metadata.canonicalModelRuntime`).
- `AgentLLMRuntime` is a compatibility facade: canonical engine by default; the
  legacy adapter cascade runs only for explicitly injected registries after a
  canonical failure, counted in `getUsageMetrics()`.
- External agents (ACP > MCP > HTTP > CLI) keep their transport chain, but
  negotiation is decided by `TransportNegotiationPolicy`: visible degradation
  notices (`transportNotices` on receipts) and canonical failure classification.
- Supervisor graph and subagents delegate every model call to the canonical
  runtime (parent/child model-call receipts); personas may pin a different
  provider/model through the same pipeline.

## Provider plugins & future providers

A future provider registers through `ProviderPluginSeam` (metadata + own
client/protocol). It does not touch surfaces, catalogs or the core. Capability
declarations (including rejections: no tools, no streaming) are honored
verbatim in the canonical route. See
[runbooks/provider-onboarding.md](../runbooks/provider-onboarding.md).

## Diagnostics & observability

- `ModelRuntimeDiagnosticsService` (source:
  `src/services/llm/ModelRuntimeDiagnosticsService.ts`) — snapshot of engine
  identity, route, capabilities evidence, circuit breakers, telemetry summary
  and per-surface connectivity; never throws, always secret-free.
- CLI: `zavorth doctor model-runtime [--json] [--provider <name>] [--model <id>]`
  (exit 1 when the canonical route is unresolvable).
- Runbook: [runbooks/model-runtime-troubleshooting.md](../runbooks/model-runtime-troubleshooting.md).

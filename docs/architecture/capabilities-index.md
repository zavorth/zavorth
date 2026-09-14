# Canonical Capabilities Index

Single vocabulary for what a model route can do. Contract source:
`src/contracts/runtime/model/ModelCapabilities.ts`; resolution owner:
`RuntimeRouteResolver` + `ToolCallingCapabilityPolicy`
(`src/services/llm/`). Surfaces consume, never decide.

## Capability fields (`ModelCapabilities`)

| Field | Meaning | Who sets it (evidence source) |
|---|---|---|
| `chat` | completion available | `adapter` (runtime-supported route) |
| `tools` | tool calling available (natively or via emulation) | `observed` (behavior tracker) → `catalog` (`tool_call`) → plugin declaration → `unknown`(=false) |
| `structuredOutput` | native structured/JSON output per catalog | `catalog` (`structured_output`); repair boundary is separate |
| `streaming` | token streaming reachable | `adapter` (projection = adapted); plugin `streamingMode: 'native'` upgrades; plugin rejection forces `false` |
| `vision` | image input | `catalog` (`attachment`) |
| `reasoning` | reasoning output | `catalog` (`reasoning`) |
| `promptCaching` | provider prompt-cache support | `adapter` (anthropic-family protocols), plugin declaration |
| `maxInputTokens` | input window bound | `catalog` (`limit.context`) |
| `maxOutputTokens` | output bound | `catalog` (`limit.output`) |

## Mode fields on the route (`ResolvedModelRoute`)

| Field | Values | Notes |
|---|---|---|
| `toolCalling` | `native` \| `emulated` \| `unknown` | observed behavior wins while fresh; never invented; `unknown` ⇒ `tools: false` |
| `streaming` | `native` \| `adapted` \| `unsupported` | `adapted` = terminal-event projection of non-streaming adapters |
| `structuredOutput` | `native` \| `repaired` \| `unsupported` | `repaired` reserved for the Phase 3+ JSON/schema boundary |
| `credentialRef` | `env:VAR_NAME` \| `''` | reference only — never a value |

## Evidence model (`CapabilityEvidence`)

Each capability claim carries: `capability`, `value`, `source`
(`catalog` | `adapter` | `probe` | `observed`), `confidence` (0–1) and — for
learned/behavioral evidence — `observedAt` + `expiresAt` (TTL). Expired
observations degrade to `unknown`, never stale-confidence claims.

## Where capabilities surface

- Canonical chat result: `metadata.capabilityEvidence` (route-linked) and
  `metadata.routeReceipt` (schema-validated at emission).
- Agent turn: run metadata `agentTurnState` (native/emulated/repaired/retried/
  compacted metrics) + `canonicalModelRuntime` (route + contract version).
- Supervisor turns: per-model-call receipts with `emulated` flag.
- Operator view: `zavorth doctor model-runtime` renders capabilities with
  sources and expiry — see [../runbooks/model-runtime-troubleshooting.md](../runbooks/model-runtime-troubleshooting.md).

## Adding capabilities (future phases)

New capabilities enter as contract fields + evidence sources evaluated by the
resolver/policy — never as per-surface `if (provider === ...)` checks, and
never as hardcoded model name maps (provider-agnostic rule, plan §7.1).

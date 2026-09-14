# Model Runtime Unification — Final Certification Report (Phase 12)

Companion to [model-runtime-production-checklist.md](model-runtime-production-checklist.md).
All numbers below are from actual runs on this repository state.

## Verdict

The canonical model runtime unification (Phases 1–12) is **certified**: one
canonical backbone shared by every surface, with provider-agnostic adapters,
governed tool calling, unified receipts/failure taxonomy, and full gates green.
No temporary feature flags were introduced by this unification, so no flag
removal was required.

## Certification gate results

| Gate | Result |
|---|---|
| Typecheck (`npm run typecheck`, full project) | EXIT=0 |
| Lint (`eslint` over all unification dirs + touched files) | EXIT=0, zero warnings |
| Unit suites (LLM services, contracts, docs sanity) | 297 passed / 31 suites |
| Provider contract matrix (`tests/providers`, agent-smartness, fallback chain, consensus) | 581 passed / 27 suites |
| Loop/facade/composition integration (agent loop, executor, gateway smoke, orchestrator/supervisor, telegram gateways, external agents) | 236 passed / 44 suites |
| E2E (`ZavorthAdvancedCapabilitiesE2E`) | 26 passed (~10 min) |
| Failure injection matrix (all taxonomy classes + malformed/abort) | green in `ModelRuntimeCertification.phase12.test.ts` |
| Performance baseline (200 route resolutions + 20 snapshots < 1.5 s each) | green (asserted in-suite) |
| Production-like smoke (real composition root, no mocks) | PASS: engine identity holds across canonical + facade; route failure degraded honestly with next step; snapshot secret-free |
| `git diff --check` | clean (repo-wide pre-existing CRLF warnings belong to other pending work, not this unification) |

## Coverage of the unification modules

Collected by running the unification suites against the new/changed modules:

**92.6% statements · 81.6% branches · 98.2% functions · 92.5% lines**

Highlights: contracts barrel (route/receipts/taxonomy/schemas) ~100%;
`NormalizedToolCallMapper`, `RuntimeReceiptMapper`, `CanonicalModelRuntimeFactory`
100% statements; `ToolCallValidationBoundary` 100% (branches 89%);
`RuntimeRouteResolver` 90% (guard/fallback branches account for most of the gap);
`ModelRuntimeDiagnosticsService` 83% (defensive try/catch paths).

## Controlled cleanup performed (confirmed-orphans only)

| Item | Evidence | Action |
|---|---|---|
| `LlmRuntimeService.resolveProviderChain` (deprecated private) | zero references in src+tests | removed |
| `unknownModelCapabilities()` (Phase 1 contract export) | zero references in src+tests; 'unknown' capability is produced honestly by `ToolCallingCapabilityPolicy` | removed |
| `ProviderPluginSeam.list()` had no consumer | — | wired as the plugin inventory in runtime diagnostics (real operational consumer) |
| `AgentLLMRuntime` legacy adapter cascade | proven consumers: `src/cli/main.ts` (injected plugin registry) | **kept** (removal condition: zero legacy usage metrics across a release window — see checklist) |
| `FallbackRouter` (planner retry) | NOT an LLM-runtime component; was referenced by `TelegramExecutionPlanningService` via a broken relative `require` (`src/gateways/channels/agents/FallbackRouter.js` never existed) | **fixed** — replaced by a static import of the real `src/agents/FallbackRouter.js`; `planWithRedundancy` behavior unchanged (limitation #6, resolved this pass) |

## No competing runtimes (final audit)

All remaining direct constructions are documented legitimate roots:
`RuntimeCompositionRoot` (the process root), `CanonicalModelRuntimeFactory`
(explicit composition), `AgentLLMRuntime` (facade default),
`ModelRuntimeDiagnosticsService` (default engine for diagnostics), and the
provider-pinned factories/wrappers (`ZavorthCliLiveNamespaces`,
`KillerMissionExecuteService`, `ZavorthLlmRuntimeService`,
`ZavorthToolRuntimeService`, `SkillCuratorPlaneService`,
`LiveUserProviderHarness`). Every other surface consumes the shared instance.

## Explicit remaining physical limitations

1. Native token streaming is implemented for the HTTP protocols that expose it
   (`openai_compatible`/`local_openai_compatible` SSE, `ollama_native` NDJSON);
   `gemini_native`/`claude_native` routes still report `streaming: adapted`
   (single-event terminal projection) until their native stream parsers land.
2. `probe` evidence is now produced by the live provider canary (a passing
   direct chat probe records source `probe`, which the resolver merges over
   adapter/catalog guesses); only the `chat` capability is probed — tool and
   structured-output probes are future work.
3. Behavioral tool-calling learning keys the tracker by provider+model by
   design (observations are protocol-independent); protocol participates in the
   evidence key, not the stored observation key.
4. Canonical `responseFormat` is enforced by the structured-output boundary
   (repair + schema validation, `malformed_response` on failure); providers
   that natively honor `response_format` are not yet sent the upstream field —
   the boundary guarantees shape, not upstream enforcement.
5. Bespoke non-HTTP transports route canonically through the provider plugin
   seam with protocol `bespoke` and a URL-less endpoint (Claude Agent SDK is
   registered there); the SDK's own stream callback still bypasses the
   canonical `streamChat` iterator, so token streaming on bespoke routes is
   terminal-projection only.
6. Resolved this pass: `FallbackRouter` require-path defect fixed (static
   import of the real module in `TelegramExecutionPlanningService`).
7. E2E now has its own CI lane (`npm run test:ci:e2e`, group `e2e`) so
   per-commit loops run `integration` without the ~10-minute suite.

## Rollback (documented, surgical)

Every phase is additive over the shared engine — no state/schema migration was
introduced, so rollback is per-concern file removal, never destructive:

| Phase | File set to revert | Dependencies between phases |
|---|---|---|
| 1 | `src/contracts/runtime/model/` + its contract test | none (pure types) |
| 2 | `RuntimeRouteResolver`, `RuntimeFailurePolicy`, `RuntimeReceiptMapper`, `CanonicalModelRuntimeFactory`, canonical members + policy wiring in `LlmRuntimeService` (the `isSecondaryModelRetryableError` regex is the exact prior behavior if restored) | 3–12 |
| 3 | `ToolCallingCapabilityPolicy`, `ToolCallValidationBoundary`, `NormalizedToolCallMapper`, tracker `getEvidence`, wiring points | 2 |
| 4 | receipt/turn-state types in loop + executor metadata keys | 2–3 |
| 5 | `AgentLLMRuntime` facade (pre-facade default was the adapter cascade; its original file content is in git) | 2 |
| 6 | `RuntimeCompositionRoot` + per-file `getRuntimeCompositionRoot()` call sites (each is a one-line restore to `new LlmRuntimeService(...)`) | 2, 5 |
| 7 | `TransportRouteMapper`, `TransportNegotiationPolicy`, `TransportDegradationNotice`, notices/`canonicalRoute` fields (all optional → old consumers unaffected) | 1–2 |
| 8 | `modelCalls`/`engine` fields in supervisor + persona pin (optional fields) | 2–4 |
| 9 | `retryDelayMs` + abortable delay call + `failureReasonFromCanonical` (removing the delay restores prior immediate retries) | 2 |
| 10 | `ProviderPluginSeam` + factory/resolver/availability hooks (no registrations shipped in core; removal is inert) | 2 |
| 11 | `ModelRuntimeDiagnosticsService`, `doctor model-runtime` branch, docs/CHANGELOG entries | 2–10 |
| 12 | report doc only (cleanups: `resolveProviderChain`, `unknownModelCapabilities`, plugin-list wiring) | — |

Rollback order must be newest-first (each upper phase imports the one below).
`git revert`/`git checkout` of individual files is the method; never
`reset --hard` (would destroy concurrent pending work).

## Final state per plan §10 acceptance criteria

- Architecture: single composition root ✅, canonical contract ✅, canonical
  route resolution ✅, canonical tool loop ✅, surfaces never build competing
  runtimes ✅, replaceable adapters + plugin seam ✅.
- Features preserved: native/emulated tools ✅, JSON repair ✅, capability
  tracking ✅, compaction ✅, approvals/leases/risk ✅, receipts ✅, graph/swarm/
  subagents ✅, external agents/transports ✅.
- Security: no secrets in routes/receipts/diagnostics/telemetry ✅; auth never
  hops providers ✅; fail-closed preserved ✅.
- Operation: diagnostics + CLI command + runbooks + production checklist ✅;
  late binding tested ✅; reversibility documented (above) ✅.

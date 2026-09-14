# Model Runtime Unification — Production Checklist & Migration Notes

Scope: the canonical runtime unification (backbone, routes, receipts, tool
calling, loop, facade, composition, gateways/transport, supervisor, plugins,
observability). Read together with
[../architecture/model-runtime.md](../architecture/model-runtime.md).

## Go-live checklist (run per environment)

- [ ] `zavorth doctor model-runtime` exits 0; route shows expected
      provider/model/protocol and a `credential: env:NAME` ref (never a value).
- [ ] `zavorth doctor model-runtime --json` captured as the baseline snapshot;
      contains no secret material (`grep` for key prefixes used in your org).
- [ ] Every surface smoke: same prompt through CLI and dashboard/ACP returns the
      same route decision in result metadata `canonicalModelRuntime.route`.
- [ ] Tool path: one native-tool answer and one emulated-tool answer produce
      identical internal `toolCalls` shape; undeclared/invalid calls rejected
      with `toolCallValidation` diagnostics (never executed).
- [ ] Fallback policy: simulate `429`/`5xx` (transient) → user stack advances
      with backoff honored; simulate `401` → NO provider hop, error surfaced
      with `Next step:`.
- [ ] Circuit breaker: repeated transient failures open a provider; another
      provider remains attemptable; recovery after reset window.
- [ ] Cancellation: abort mid-request/mid-stream yields `AbortError`, no
      fallback, no partial claim (voice barge-in / live steering included).
- [ ] Agent loop metadata: run shows `agentTurnState` and `agentRoundReceipts`
      with max-rounds, approvals deferred, compaction counted.
- [ ] External agents: degradation notices visible on receipts
      (`transportNotices`, canonical class per failure); no raw error text.
- [ ] Receipt forensics: pick any `routeReceiptId`, reconstruct the chain.
- [ ] Logs/telemetry audit: search for key prefixes and prompt payloads — none
      should appear in runtime receipts/diagnostics/telemetry.
- [ ] Provider plugins (if any): capabilities (including rejections) honored in
      route; credential refs only; egress guard verified through
      `doctor` + a deliberate secret echo test.

## Migration notes

- **No behavior removals.** Legacy entry points (`chat`/`chatDetailed` with run
  options, `AgentLLMRuntime` facade, plugin-registry adapter cascade, channel
  transports) remain functional.
- **Intentional behavior changes (hardening):**
  1. `authentication`/`authorization` failures no longer fall through to the
     next provider — surfaced immediately (policy §7.6).
  2. Canonical `chatDetailed`/`streamChat` reject `responseFormat` explicitly
     until the structured-output boundary lands (no silent drop).
  3. Undeclared tool names and unrepairable arguments are rejected with
     diagnostics instead of being forwarded.
  4. `AgentLLMRuntime` defaults to the canonical engine; its adapter cascade
     only runs for explicitly injected registries, counted in `getUsageMetrics()`.
  5. Secondary-model retries now wait bounded backoff (Retry-After honored,
     capped 8s, abort-aware) instead of firing immediately.
- **Compatibility kept on purpose:** bespoke non-HTTP transports (e.g. the
  Claude Agent SDK adapters) are not canonical-route resolvable yet; they keep
  working through the preserved legacy loop and become provider plugins in the
  plugin seam (Phase 10) when adapted.
- **Composition rule going forward:** surfaces/services receive the runtime
  from `getRuntimeCompositionRoot()`; constructing a competing runtime is a
  review finding.
- **Rollback:** each phase is independent and additive; reverting a phase
  leaves the next contract intact (no schema/state migration was introduced).

## Remaining known limitations (honesty list)

- Native token streaming covers `openai_compatible`/`local_openai_compatible`
  (SSE) and `ollama_native` (NDJSON); `gemini_native`/`claude_native` remain
  `adapted` (terminal projection) until their native stream parsers land.
- `probe` evidence is produced today by the live provider canary for the
  `chat` capability only; tool/structured-output probes remain future work.
- Behavioral tool-calling learning is keyed provider+model by design (protocol
  is part of the evidence key, not the tracker key).
- `responseFormat` is enforced post-response by the structured-output boundary
  (repair + validation); upstream `response_format` passthrough is not wired.
- Legacy-usage counters must be observed across a release window before the
  facade's adapter cascade can be removed (Phase 12 cleanup input).

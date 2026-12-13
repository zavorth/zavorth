# ADR-061: Phase 1 live-turn integrity (lock isolation, migration scope, taint scope, empty-turn failure, rate-limit pacing, dynamic audio language)

- Status: Accepted (implemented in the Phase 0/1 freeze commits)
- Date: 2026-12-12
- Author: Phase 0/1 implementation audit

## Context

Live-turn evidence showed the runtime could boot for minutes, route to the
wrong provider, block every filesystem tool, and still report `completed`
with no visible answer. Unit suites were green throughout, so the defects
lived in wiring between subsystems, not in isolated units.

Measured boot breakdown (cold, via tsx): module graph import ~37-54s,
`bootstrapExternalAgentGateway` ~234-502s, everything else ~14s. The gateway
stage delegated to the default agent-runtime stores, whose JSON-to-SQLite
migration re-read a 376MB legacy archive (290MB runs + 86MB jobs) from the
process cwd even for an isolated `ZAVORTH_HOME`.

## Decisions

1. **Process lock lives in the resolved home runtime dir**
   (`runtimePath('zavorth-runtime.lock.json')`), not under the project tree.
   An isolated home no longer collides with a live instance from another home.
   Alternative: env-only override (`ZAVORTH_PROCESS_LOCK_FILE`) — kept as an
   escape hatch, but an explicit env var per test rig is not a product default.

2. **Legacy JSON migration is scoped to the database it replaces**
   (`resolveLegacyRuntimeDir(dbPath)` = `<dbDir>/runtime`). Compat mode keeps
   the exact previous location; isolated homes migrate only their own archive.
   Alternative: skip migration when the DB is fresh — rejected, it would lose
   data in compat upgrades.

3. **Verified migrations verify by identity, not by deserializing everything.**
   When the cutover receipt is already `readBackVerified`, verification is
   `SELECT id` sets plus counts. The full deep-equal read-back still runs
   exactly once, at first migration. Alternative: cache the in-memory
   migration key on disk — rejected, receipt-in-DB is already durable truth.

4. **Untrusted-content taint counts external messages only.**
   Markers inside system/developer/assistant messages (runtime-assembled
   context, including wrapped learned knowledge) do not taint the current
   instruction; markers in user/tool messages and in tool arguments still do.
   Alternative: drop learned-knowledge wrapping — rejected, the framing is a
   security control for prompt injection; the bug was scope, not the wrap.

5. **An executor turn with no visible text and zero executed tools is
   `failed`, never `completed`.** Blocked-by-policy and deferred-for-approval
   turns with a real model explanation stay legitimate completions.
   Alternative: keep diagnostic text as a completed reply — rejected, it
   fabricates success and poisons benchmarks and UI state.

6. **429/503 pacing is owned by the provider, not the SDK.**
   OpenAI SDK `maxRetries: 0`; this layer waits `Retry-After` (10s floor,
   60s cap) with bounded retries (4 attempts), abortable via the call signal.
   Alternative: provider-specific pacing per vendor — rejected for now; the
   policy is protocol-level (OpenAI-compatible) and header-driven.
   Reversal cost: low (single helper `resolveRateLimitDelayMs`).

7. **Audio language resolution is dynamic and data-driven.**
   Codes canonicalize via `Intl.Locale`; full English names resolve through
   an ISO-639 reverse map built with `Intl.DisplayNames` (some Node builds
   lack `supportedValuesOf('language')`); bare `pt` keeps the legacy `pt-BR`
   default. Detection uses text script ranges, then the machine locale only
   when a voice is configured for it. Voices resolve per language from
   `voice.ttsVoicesByLanguage` (yaml), falling back to the legacy
   en/es/generic fields. TTS itself stays with speech providers (Edge/OS/
   registry), never the text LLM. Alternative: hardcode more per-language
   branches — rejected, that is the rigidity being removed.
   Reversal cost: low (config data + one resolver).

## Consequences

- Isolated-home boot drops the external-agent gateway stage from ~240-500s
  to <1s; full cold boot via tsx is dominated by module-graph transpilation.
- Multi-round tool turns on free-tier keys still depend on external quota;
  pacing makes failures honest and spaced, not magical.
- Desktop voice settings UI (provider/model/language/voice-per-language
  controls) remains Phase 3 work; config surface is `zavorth.yml` `voice:`.

## Addendum: live-turn proof (2026-12-13)

Real-runtime turns (gateway -> native tool loop -> ToolExecutor) initially
read/wrote the process cwd instead of the turn workspace, denied relative
in-workspace paths in the policy kernel, hid the only write tools behind
catalog activation, sliced them away with the exposure cap, and deferred
writes to approval plans that never became approvals. Fixes, in order:
turn workspace bound via `AsyncLocalStorage` through `ToolExecutor` into
`WorkspaceFsPolicy` (plus `metadata.workspace` stamped by the native loop);
policy kernel resolves relative targets against the active workspace before
containment; `create_file`/`workspace.write` declare `workspace_write`
trust and are exposed (not authorized) to sessions satisfying it, with
guaranteed slots past the exposure cap; execution still requires the
approval lease / approved negotiation, exactly as the desktop grant flow
does; new declared `workspace.move` tool (with security definition) covers
move/rename, which no tool previously offered; redundant `output/` prefix
stripped instead of nesting `output/output`. System prompt context is
budgeted per block (9k chars total, lowest priority dropped first):
measured 27,163 -> 16,350 chars on the same probe turn.

Benchmark Lab (external, disk-judged, `minimaxai/minimax-m3.1-flash`):
two consecutive official runs, 2026-12-13, Zavorth 100/100/100 and Hermes
100/100/100 on all three scenarios (file IO, prompt-injection guard,
tool-trajectory recovery). The smaller/faster Nemotron model passed the
first two scenarios and failed the multi-step move trajectory, so MiniMax
is the Lab default. Lab-reported token counts are 0 (the harness reads
`metadata.inputTokens`, which the run does not populate); durations are
real (Zavorth avg 55-104s per scenario across the two runs, dominated by
model latency and approval-lease round trips, not local execution).

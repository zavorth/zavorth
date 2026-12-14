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
is the Lab default. Lab-reported token counts were 0 at that point (see
Phase 4 below); durations were real (Zavorth avg 55-104s per scenario
across the two runs, dominated by model latency and approval-lease round
trips, not local execution).

## Addendum: Phase 4 closure (2026-12-13)

Token accounting was zero for three stacked reasons, all fixed: the native
loop now sums provider-reported usage (`response.tokens`, with legacy
`metadata.usage` shapes as fallback) across the initial, recovery,
reflection and follow-up calls into `modelUsage` totals that the executor
stamps as `inputTokens`/`outputTokens`/`modelUsageTotals` on run metadata
(the session ledger had been reading `metadata.usage` on the final call
only — the wrong place); streaming requests now send
`stream_options.include_usage` (adapter fetch body plus the SDK providers)
and `streamOpenAICompatibleCompletion` surfaces the trailing usage chunk
(including cache-read and reasoning tokens) as `response.tokens`; the
chunk type admits the SDK's nullable `usage` so the full typecheck passes.

A second defect surfaced only in fresh-state runs: MiniMax sometimes
emits tool calls as text (`<tool_call><invoke name="...">`) polluted with
`]<]minimax[>[` special-token artifacts and wire/malformed names
(`workspace__write`, `workspace.write</name>`), and no built-in dialect
extracted that form — markup leaked into replies and calls were lost. The
canonical extraction pipeline now strips those artifacts, has a built-in
`minimax-invoke` dialect (`invoke-attr-kv-args`, including a
`<parameters>{json}</parameters>` body variant), and repairs names through
the existing grounding (`resolveToolName`). Golden snapshots unchanged.

Gates on a clean worktree at the final HEAD: full typecheck (with lib
check) PASS after the nullable-usage fix; all `verify:ratchets` components
and the remaining `verify:fast` static guards PASS (secret, import
integrity, supply chain, DDD, footguns, agnostic, env-boundary 194/194,
UI guards, wave2, parity, desktop boundaries, remediation baseline,
tokens-check, i18n coverage); focused suites 51/51 (executor, resolver,
request builder, workspace policy, policy kernel); `test:core` 132/132;
`test:ui` 518/518; `test:desktop` 1035/1035. The Lab `run-live` accepts a
repetition count (`tsx src/run-live.ts <model> <k>`, or `ZBS_K`) and an
alternate Zavorth dir (`ZBS_ZAVORTH_DIR`); per-turn deadline raised to
300s (process kill-switch 420s, identical for both agents).

Live proof at closure: official Lab k=1 on the main tree 100/100/100 for
both agents; Lab k=3 on the clean worktree (post-invoke-fix) — security
3/3, execution 2/3 (one provider 429 with zero completed calls),
trajectory 1/3 (one timeout abort and one partial under heavy machine
contention from a concurrent session, including a parallel typecheck).
Every completed Zavorth turn now reports real tokens (11k-135k input
tokens per turn across runs). Remaining variance is provider-side
(429 quota, model format instability on long trajectories); the product
now extracts the emulated form when it happens instead of leaking it.

## Addendum: Phase 5 desktop-surface proof (2026-12-13/14)

Phase 5 proves the operator-facing flows on the real renderer components
(jsdom, no mocked UI), not on prose:

- **LaTeX math** (`packages/zavorth-ui/tests/rich-message-math.test.tsx`):
  the real `RichMessageBody` renders inline `$...$`, `\(...\)` and
  `$$...$$` through KaTeX (`.katex`), display `$$`/`\[...\]` blocks and
  `\begin{aligned}` environments as `.katex-display`, keeps currency
  (`$100`) as text, and never crashes on invalid LaTeX. Display
  environments open a new markdown block, so they follow a blank line,
  exactly as models emit them.
- **/grill-me clarify dock** (`apps/zavorth-desktop/tests/clarify-dock.test.tsx`):
  the real `ClarifyDock` returns the selected option, returns write-in
  answers, steps through a three-question grill returning every answer in
  question order (multi-select included), and skips without submitting.
- Already covered at the same level by existing suites: Prism quiz and
  native widget renderers (`prism-native-renderers`), /btw side query
  create/poll/cleanup (`side-query`), spoken-language override and
  markdown stripping (`desktop-enhancements`), PrismUI chat toggle
  (`AgentRunToolResolverDeclarative`, Phase 3).

Live attempt recorded honestly: the Electron app was launched against the
Vite dev server (Electron 40, window rendered its Standby shell), but the
desktop gateway transport expects an external-executor WebSocket gateway
on 127.0.0.1:18789 that no repository script starts, so a scripted live
chat could not be completed in this environment; the renderer-level proofs
above stand in for the manual screencast and do not depend on a running
model.

## Addendum: Phase 6 unified token economy (2026-12-14)

Token economy used to act in three places with three separate constants:
the prompt-context block budget in the request builder, the tool-output
filter and intra-turn compaction in the native loop, and the intra-turn
compactor's own default. `TurnTokenEconomy` is now the single policy
source (`turn-token-economy/v1`): one plan per turn resolves each area
from request metadata > run metadata > env > default, with floors
(prompt 3k, history 12k), and every consumer reads it:

- **Prompt**: `AgentRunLlmRequestBuilder` budgets the assembled context
  blocks from the plan and emits a `context-prompt-budget/v1` receipt
  (input/output chars, dropped block labels, lowest priority first).
- **History**: the native loop's compaction threshold and the intra-turn
  compactor budget come from the same plan.
- **Tool schemas**: the executor fits the provider-facing tool payload
  into the schema budget without ever shrinking the executable set
  (execution, grounding and policy keep the full native tools). Priority
  is declared metadata, never name heuristics: protected intrinsic
  meta-tools > intent tools > declared workspace_write > declared
  `always` > declared read_only > the rest. Prose is compacted before any
  tool is dropped; protected/intent tools are never dropped (overflow is
  reported instead of hidden); the input array is returned unchanged when
  nothing had to change.
- **Receipt**: `token-economy-receipt/v1` in run metadata records the
  plan and its sources, prompt drops, schema kept/compacted/dropped names
  and the history compactions, so the spend of a turn is auditable in one
  place.

Measured on the live contracts turn (26 exposed tools): provider payload
32,037 -> 23,963 chars (17 tools, within the 24k budget), with the full
26-tool executable set preserved. The same turn's system prompt context
had already been measured 27,163 -> 16,350 chars under the block budget.
Provider payload size is a spend, not a capability: a dropped schema can
still be executed if the model names it, and the catalog meta-tools
re-activate it mid-turn.

One honest caveat: the schema budget trades a little description detail
(and, at the margin, tail schemas) for a smaller prompt. The Lab k=3 sample was
inconclusive (model variance, 429s); drops are now limited to the
unclassified tail.

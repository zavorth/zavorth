# ADR — U0.5b Security Hardening: lease integrity, trusted tool identity, and audited fallbacks

- **Status:** Accepted (U0.5b scope, 2026-10-27)
- **Date:** 2026-10-27
- **Author:** U0.5b security-hardening lane
- **Supersedes:** the fail-open corrupt-lease acquisition rule and the args-level `actorId`
  identity sources documented in earlier U0.5b.1–U0.5b.4 notes.

## Context

U0.5b.1–U0.5b.4 shipped the human-takeover browser lease (`BrowserControlLease`), the
actor-isolated credential vault (`UserCredentialVaultService` ownership + scoped ports),
automated site sign-in over opaque SecretRefs (`SiteSignInService` / `SiteSignInTool`),
and the governed adapter registrations (`bootstrapToolRuntime.Network.GovernedAdapters.ts`).

A security audit over that surface found six gaps, in priority order:

1. **CRITICAL — lease bypass via `site_sign_in`.** `PlaywrightActionTool.getSession()` had no
   lease gate; `SiteSignInService.signIn()` calls it directly and drives the browser
   (navigate, inject credentials, submit, screenshot), fully bypassing the human takeover.
   Only the `execute()` path asserted the lease.
2. **HIGH — agent acquire fail-open over a corrupt lease.** `BrowserControlLease.acquire()`
   treated a corrupt lease document as "no holder", so a crash or corruption while the human
   holds control let the agent's next `acquire_control` silently regain control.
3. **HIGH — args-level `actorId` spoofing in `vault_manage`.** The globally registered tool
   accepted `actorId` in its args, so any model could list, store-as, or delete another
   agent's credentials by naming that agent.
4. **HIGH — identity inversion in `site_sign_in`.** `args.actorId` took precedence over the
   trusted identity, allowing impersonation to consume another agent's login credential.
5. **HIGH — no trusted execution context for tools.** `ToolExecutor` called
   `tool.execute(effectiveInput)` with no context, despite already resolving a trusted actor
   from invocation metadata; tools that needed an actor had to guess one from args.
6. **MEDIUM — no-actor vault call in the bank rail.** `DynamicBankRailEnvelope` resolved the
   global vault with no actor and silently fell back to env on `AccessDenied`.

This ADR records the decisions taken to close those findings, including the two deliberate
deviations kept in `DesktopSandboxRuntime` and the known limitation of the semantic judge,
each with alternatives and reversal cost.

## Decisions

### 1. Corrupt-lease policy: agent acquire fails closed; only explicit human action re-establishes

`BrowserControlLease.acquire('agent')` over a corrupt lease document is refused (`false`,
logged at warn with the lease path). Target `'human'` keeps the fail-open path: an explicit
operator `acquire('human')` — like `humanTakeover()` — re-establishes a valid lease document.
The pre-rename re-check inside `acquire()` applies the same rule if the document turns corrupt
between the read and the atomic replace. `status()` and `assertAgentMayAct()` keep throwing
`BrowserLeaseCorruptError`.

- **Alternative A (previous behavior): treat corrupt as "no holder" for every acquirer.**
  Rejected: corruption is most likely exactly when it is most dangerous — a crash while the
  human has the wheel — and fail-open hands control back to the agent silently.
- **Alternative B: fail closed for the human too (require deletion of the file by hand).**
  Rejected: it would deadlock the operator out of the recovery path, and the human is the
  trusted principal in this model.
- **Reversal cost:** low — a single branch in `acquire()` plus tests.

### 2. Tool identity model: trusted (tool-level | execution-context) actor only

`ToolExecutor` now passes a `TrustedToolExecutionContext { actorId: string | null }` as the
second `execute` argument, with the actor resolved from `metadata.actorId` ONLY
(string-trimmed; blank/non-string → `null`). `input.actorId` is never part of the trusted
context. `ZavorthToolAdapter` forwards the context to the inner tool.

- `VaultManageTool` identity resolution is now **constructor tool-level actor ??
  execution-context actor ?? null (operator)**; `actorId` was removed from its parameter
  schema. Precedence: the constructor-level actor (a scoped tool instance) wins over the
  context actor.
- `SiteSignInTool` identity resolution is now **execution-context actor ?? constructor-level
  actor ?? null**; `actorId` was removed from its parameter schema. Precedence: the trusted
  runtime identity wins over the pinned constructor identity.
- The globally registered instances are operator surfaces (cross-actor listing,
  operator-owned stores, legacy deletes); agents reach the vault through scoped ports
  (`UserCredentialVaultService.getAgentCredentialVault`), never through this tool's args.

- **Alternative A (previous behavior): keep args-level `actorId` with tool-level override.**
  Rejected: the global registration has no tool-level actor, so the args surface was live for
  every model — spoofing was one `"actorId": "other-agent"` away.
- **Alternative B: per-agent tool instances instead of removing the args surface.**
  Deferred: it requires a trusted per-agent tool factory wiring that does not exist yet; the
  scoped ports already provide the agent path today.
- **Reversal cost:** cheap — re-adding args-level `actorId` is a schema line, but it must only
  come back together with a trusted per-agent tool factory (never as an identity source on
  the global instance).

### 3. Legacy ownerless credentials stay resolvable by any actor; delete stays operator-only

Kept intentionally: credentials without `ownerId` (pre-ownership-model items) remain
resolvable by any actor for retrocompat, while deleting them stays operator-only (a scoped
actor may only delete credentials it owns). This is an accepted risk with an audit trail
(every resolve/delete emits a vault audit receipt, and denials name the rejected actor), to be
revisited at U2 scoped-port wiring when migration/ownership backfill can be scheduled.

- **Alternative A: block legacy resolution entirely.** Rejected: it would break every
  pre-existing operator credential in one release.
- **Alternative B: auto-assign owners to legacy items.** Rejected without a migration story:
  guessing an owner is strictly worse than an explicit, audited exception.
- **Reversal cost:** medium — requires an ownership backfill migration plus a policy flip;
  the audit receipts make the affected set enumerable.

### 4. `getSession()` lease gate: gate the runtime session seam, not only the execute path

`PlaywrightActionTool.getSession()` now calls `this.controlLease.assertAgentMayAct()` before
session resolution, so every consumer of the shared runtime — including
`SiteSignInService.signIn()`, which drives the browser through this seam — fails closed while
the human holds the lease. The `execute()` path keeps its own gate as defense in depth.

- **Alternative A: gate only `SiteSignInService`.** Rejected: the next consumer of
  `getSession()` would silently reintroduce the bypass; the seam, not its callers, is the
  trust boundary.
- **Alternative B: gate inside `execute()` only (previous state).** Rejected: that is exactly
  the audited bypass.
- **Reversal cost:** none worth recording — removing the gate is a deletion, but doing so
  would re-open the CRITICAL finding.

### 5. `DesktopSandboxRuntime` hardening deviations (ADR'd, not accidental)

Two deliberate deviations from `DockerSandboxRuntime.buildHardenedArgs()`:

- **No `--network none`:** a desktop session must publish its VNC port to be usable. The
  publish is loopback-only (127.0.0.1), never 0.0.0.0. **Decision:** this deviation is
  accepted for now and closes at the U2 sparks wiring, where desktop sessions get a
  **per-agent network** (not the default bridge) — i.e. the fix is segmentation per agent,
  not a global network kill-switch that would break the VNC contract.
- **No `--read-only` rootfs:** Xvfb and the VNC server need writable X11 runtime state
  (`/tmp/.X11-unix`). **Decision:** the flag is dropped; the compensating controls are the
  existing resource caps (memory/cpu/pids), `--cap-drop ALL`, and
  `no-new-privileges`, which stay applied.

- **Alternative A: `--network none` + VNC over a unix socket.** Deferred with the U2 wiring:
  it changes the supervisor/transport contract today.
- **Alternative B: `--read-only` + tmpfs only where Xvfb writes.** Rejected for now: it is
  fragile against X11 state location changes and still needs the same U2 revisit.
- **Reversal cost:** low — both deviations are argument-level in `buildHardenedArgs()`; the
  per-agent network lands behind the U2 sparks wiring.

### 6. Semantic judge: deny-vs-ask vocabulary mapping, and the English-intent-extractor limitation

The semantic classifier keeps its own outcome vocabulary (`allow | ask | deny`) and maps it
onto the kernel vocabulary at the seam (`deny → hard_deny`, `ask → soft_deny`,
`allow → allow`); every fail-closed outcome of the judge (throw, deadline overrun) converts
to an explicit `ask`, never a silent allow.

Known limitation, accepted for now: `ExplicitIntentExtractor` matches English verbs/markers
only. Operator text in PT-BR can fail to declare an external-send intent, and the judge then
**hard-denies** a legitimate send ("tool can push data to external endpoints but the request
declares no external-send intent") instead of asking. The planned principled fix is the
LLM-backed judge: intent extraction moves from English string markers to the model, keeping
the conservative-by-design rule (absence of evidence never implies permission) and the
fail-closed-to-ask deadline behavior.

- **Alternative A: add PT-BR (and further) verb lists to the extractor.** Rejected as the
  primary fix: every new language re-opens the gap and the lists rot silently.
- **Alternative B: map the extractor miss to `ask` instead of `deny`.** Rejected as a blanket
  rule: it would soften genuinely dangerous requests whose intent simply was not stated.
- **Reversal cost:** low for the mapping (a table in the seam), medium for the LLM-backed
  judge (needs the model plumbing, prompt evaluation, and deadline budget).

### 7. Semantic judge LLM delegation (addendum, 2026-10-27)

The planned LLM-backed judge from §6 is wired. `SemanticClassifierModel` gains an injectable
async delegate (`llmJudge`) consulted by `ToolExecutor` through the new
`judgeSemanticAsync()` on every kernel allow/defer, before the tool executes:

- **Envelope, not text scraping.** The delegate receives a Zod-validated
  `SemanticJudgeEnvelope` — the `PolicyContext` (userText passes through as-is: it is
  operator text), the extracted `ExplicitIntent`, and a compact summary of the kernel
  signals (detector ids + rules only, never matched content). No regex ever runs over user
  text; the structured fields are the typed inputs.
- **Fail-closed above all.** An LLM rejection, a deadline overrun (`Promise.race` on the
  same `timeoutMs` budget), or a non-conforming reply converts to an explicit `ask`
  (`semantic/llm-judge-error` / `semantic/llm-judge-timeout`). The LLM judge can never
  allow by failing — unlike the fail-open `LLMIntentClassifier` whose port pattern it
  shares, the judge delegate fails closed.
- **Deterministic floor underneath.** The sync structured judge is unchanged. An LLM
  abstention (null) falls through to it — never a bare allow; with no delegate configured
  the runtime reproduces today's behavior exactly. An LLM verdict outranks the floor.
- **Judge model, provider-agnostic.** The delegate calls the same `ILlmProvider` port
  `LLMIntentClassifier` uses, resolved lazily via `ProviderFactory` (never at boot, so a
  provider-less process still boots and falls back to the floor). Model pin:
  `judgeModelId` option → `ZAVORTH_SEMANTIC_JUDGE_MODEL` → the runtime default model. No
  vendor or model string is hardcoded.
- **PT-BR defect fixed at the root.** The judge model reads the envelope and understands
  the operator language natively, so "envie o relatório pro João" is judged as the
  external send it is instead of being hard-denied by the English-only
  `ExplicitIntentExtractor` (§6). The extractor stays as the floor's typed input — it is
  no longer the only reader of intent.

- **Alternative A: extend `ExplicitIntentExtractor` verb lists.** Still rejected (§6): the
  lists rot per language.
- **Alternative B: the canonical `AgentLLMRuntime` instead of `ProviderFactory`.** Viable
  (the transaction-plane model extractors use it); deferred to keep the judge on the exact
  second-opinion port pattern the cognitive firewall already established.
- **Reversal cost:** low — drop the delegate from the `bootstrapToolRuntime` composition
  and the classifier default-constructs back to today's sync-only judge; no call-site
  changes anywhere.

## Consequences

- Every consumer of the shared browser runtime is lease-gated at the seam; a human takeover
  now also blocks `site_sign_in`, by design.
- Corruption of `browser-lease.json` can no longer hand control back to the agent; the
  operator recovers with `acquire('human')` / `humanTakeover()`.
- No tool argument can name an acting identity anymore; identity comes from construction
  (scoped instances) or the executor's trusted metadata.
- Best-effort fallbacks (bank-rail env fallback, best-effort sign-in steps, telemetry drops)
  remain non-fatal but are now logged at warn with typed context — never silent, never
  secret-bearing.

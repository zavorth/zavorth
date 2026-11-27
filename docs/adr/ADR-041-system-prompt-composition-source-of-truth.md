# ADR-041: Layered System Prompt Composition with One Observability Spine

- **Status:** Accepted; Phase 0 complete and Phase 1 persona/language plus Phase 2 delegation behavior implemented in the working tree
- **Date:** 2026-11-26
- **Author:** Zavorth architecture audit
- **Evidence:** [System Prompt Phase 0 Inventory](../architecture/system-prompt-phase-0-inventory.md)

## 1. Context and problem

Zavorth already has a canonical prompt renderer, guarded workspace loaders,
personal/shared context, provider contributions and transforms, bootstrap and
prompt-build hooks, cache boundaries, budgets, and prompt reports. It does not
need another prompt engine.

The effective behavior nevertheless diverges across those existing layers:

- `SOUL.md` requests a direct, dryly ironic persona while shared `USER.md` asks
  for friendly/gentle behavior and an eligible GPT provider overlay defaults to
  a warm/supportive interaction style.
- Both workspace files declare English as primary while `USER.md` also records a
  Portuguese preference. The requested target is to answer in the user's
  language without installing another fixed preference.
- General tool guidance delegates only for concrete benefit, while main-session
  `prefer` guidance categorically delegates broad kinds of slow or multi-step
  work.
- Native bootstrap membership has a canonical list without `TOOLS.md`, but the
  context sorter retains a residual `TOOLS.md` position.
- `SessionSystemPromptReport` already provides useful evidence, but not complete
  rule-level lineage or unconditional final-dispatch proof.

Phase 0 must establish ownership and an extension path without changing runtime
behavior or pretending that current diagnostics prove more than they do.

## 2. Alternatives considered

### A. Consolidate everything into `SOUL.md`

**Rejected.** Workspace text cannot replace provider transforms, capability
facts, cache placement, authenticated personal context, or hook behavior. It
would also mix agent persona with human preferences and make every deployment
fork runtime policy.

### B. Build a new prompt compiler and inspection pipeline beside the runtime

**Rejected.** A parallel renderer would diverge from actual execution, duplicate
budget/cache/hook semantics, and produce reassuring but potentially irrelevant
reports. A second inspector would repeat the existing
`SessionSystemPromptReport`, `/context`, and UI infrastructure.

### C. Keep the existing layered runtime and make ownership explicit

**Accepted.** Retain the current renderer and execution path, assign each policy
to one owner, resolve known conflicts inside that path, and extend the existing
report/diagnostics additively.

## 3. Decision

### 3.1 Ownership by layer

| Layer | Owner and decision |
| --- | --- |
| Runtime execution policy | Existing `system-prompt*.ts` sections remain the product defaults. Providers may replace only their documented contribution sections. |
| Agent persona | `SOUL.md` owns the serious, direct, dryly ironic persona. `USER.md` does not redefine agent personality. Generic provider friendliness must not silently defeat this persona. |
| Human preferences | Shared `USER.md` owns shared human preferences; an authenticated personal `USER.md` can override conflicting shared human preferences only. It cannot override higher-priority runtime or safety policy. |
| Language | One dynamic rule owns the decision: an explicit language request wins; otherwise use the current user message's language. No fixed English or Portuguese primary-language preference is to be installed. Turn-varying guidance stays outside the stable cache prefix. |
| Delegation | `delegation-guidance.ts` and the existing renderer keep one task/benefit-based policy. `suggest`/`prefer` may affect emphasis, never mandate delegation solely because work is coding, investigation, shell/browser, long reads, or multi-step. Concrete independent/parallel benefit and dependency ownership decide. |
| Native bootstrap membership | `WORKSPACE_BOOTSTRAP_FILENAMES` remains canonical. Extra files enter through existing bootstrap hooks/declarations. Legacy ordering metadata must not act as a second native membership list. |
| Legacy `TOOLS.md` | It remains outside native membership. A later behavioral migration must align residual ordering through the existing doctor migration path and tests; Phase 0 does not delete or reinject it. |
| Provider behavior | `ProviderSystemPromptContribution` remains the provider seam. Provider-specific execution contracts stay there; generic human/persona preferences do not move into provider plugins. |
| Observability | `SessionSystemPromptReport`, existing diagnostics, `/context`, and current UI consumers remain the single observability spine. |

### 3.2 Conflict resolution is explicit, not order folklore

Later behavioral phases must resolve known conflicts by declared policy keys and
record the winner and reason. Text order alone is not a conflict resolver.
Persona, language, and delegation changes must be reconciled across core,
workspace, personal, provider, and hook layers before being considered complete.

### 3.3 Phase 3 extends evidence at real mutation stages

Phase 3 will add optional composition lineage to the existing report: source
identity, layer/stage, cache region, disposition, known conflict key, and winning
outcome. It will distinguish injected, missing, truncated, dropped, excluded,
and unknown states. It will record hashes where prompt text is actually mutated
or submitted instead of calling an early hash final.

Raw prompt text remains excluded by default. Unknown provider-side behavior
stays unknown. The `native_unverified` contract is not evidence of reachability;
its producer must be traced or its status documented honestly before any new
claim is made.

### 3.4 Rollout boundaries

1. **Phase 0 (this record):** inventory, ADR, challenge answers, and narrow
   characterization tests only.
2. **Persona/language behavioral phase:** reconcile workspace and provider
   sources; add focused composition tests and dynamic-language cache tests.
3. **Delegation behavioral phase:** unify guidance without changing spawn,
   completion, or session-routing mechanics; test both modes and direct-work
   cases.
4. **Phase 3 observability:** extend the existing report and consumers, then
   verify stage lineage at real execution boundaries.

Each behavioral phase requires its own explicit implementation authorization
and must preserve unrelated existing behavior.

## 4. Consequences

### Positive

- One execution path and one observability contract remain authoritative.
- Provider and workspace seams stay replaceable without a parallel compiler.
- Conflicts can be fixed at their actual sources rather than hidden by another
  layer of prompt text.
- Reports become more useful without storing raw prompts or inventing native
  provider receipts.
- Cache stability, privacy, and existing hook extension points remain explicit.

### Negative

- Several later, separately tested behavioral changes are required; editing one
  workspace file cannot complete the goal.
- Additive report lineage touches producers and consumers and needs backward-
  compatible handling of older session records.
- Known natural-language conflict keys require maintenance; arbitrary semantic
  conflicts cannot all be detected deterministically.
- Exact provider-side retention remains unavailable where the backend exposes
  no receipt.

## 5. Cost of reversal

- **Phase 0 documents/tests:** low; remove the three new files and the two exact
  F2 allowlist entries.
- **Additive diagnostic fields:** low to medium; old readers can ignore optional
  fields, but persisted records and projections need compatibility tests.
- **Unified policy wording/source ownership:** medium; prompts are behavior and
  need characterization across provider, session, and workspace combinations.
- **A parallel compiler/inspector:** high and intentionally avoided; it would
  create long-lived semantic and migration duplication.

## 6. Mandatory challenge questions

### A. Purpose and necessity

**1. What real problem does this solve, and is it what the user needs?**
It defines how to resolve contradictory effective instructions and make their
origins observable. A documentation-only cleanup would not fix provider or delegation
conflicts, so the layered decision addresses the actual need while keeping
Phase 0 non-behavioral.

**2. Is there a simpler sufficient approach?**
Editing only `SOUL.md`/`USER.md` is simpler but insufficient, as the provider
overlay and two delegation sections prove. The simpler sufficient architecture
is to reuse existing ownership seams, not add a new engine.

**3. Is the complexity necessary now?**
Only inventory, characterization, and the decision are needed now. Rule-level
lineage is justified by existing report consumers and observed cross-layer
conflicts; a general semantic conflict engine would be premature and is not
approved.

### B. Use cases from light to extreme

**4. What is the lightest case?**
One user, one shared workspace, no personal overlay, no provider contribution,
and one direct response. The renderer should add no user-facing complexity;
language follows the request and no delegation is required.

**5. What is the ordinary case?**
A main session with shared workspace files, available tools, a provider
contribution, and occasional bounded parallel work. Direct execution remains
the default, concrete-benefit delegation is allowed, and `/context` shows the
same report contract.

**6. What is the extreme case?**
Many workspaces/profiles, duplicated basenames, large bootstrap and hook files,
large tool/skill catalogs, and repeated permission refreshes. Existing bootstrap
limits and bounded caches constrain only their owned regions; provider/hook and
catalog size are not universally capped. Phase 3 must report that boundary, not
claim unbounded safety.

**7. What happens at 10x or 100x text/load?**
Native bootstrap content remains bounded by its configured limits, and report
hash/tool-summary caches are bounded. Total prompt latency and provider token
cost can still grow through other sections. No 10x/100x throughput or latency
SLO is established by this audit; live load proof is required before claiming
one.

**8. What if a critical provider is unavailable for minutes, hours, or days?**
Local file loading and static composition do not require a model request, but a
provider outage prevents that provider's completion. No hidden alternate
provider or rigid fallback is introduced. Cached reports describe prior runs,
not current provider health.

**9. What about malformed, empty, huge, or malicious input?**
Guarded reads, profile-ID validation, path/session filters, UTF-16-safe bounds,
and existing sanitization handle their documented boundaries. Workspace and hook
text can still contain adversarial instructions; layering and labels reduce
ambiguity but do not make hostile text trustworthy. Oversized personal context
is dropped rather than partially converted into policy.

**10. What about concurrent modification?**
Existing guarded workspace access and current-read preparation checks protect
their read windows; prompt refresh replaces owned regions by identity. Reports
remain snapshots, not live file watches. Phase 3 must timestamp/stage lineage
and must not merge an older result over a newer prompt generation.

### C. Coupling and component replacement

**11. Which layers depend on concrete systems?**
The renderer is runtime-owned, workspace loaders depend on local guarded file
I/O, provider contributions depend on the selected provider runtime, and native
backends can have provider-specific prompt transport. The core policy should not
depend on one model vendor.

**12. Which interfaces permit replacement?**
`ProviderSystemPromptContribution`, provider runtime hooks, bootstrap hooks,
existing tool/catalog inputs, and the persisted report contract are the seams.
New policy logic should consume these rather than import provider internals.

**13. What breaks if X becomes Y tomorrow?**
Changing a provider should change only its contribution/transform and transport,
not workspace persona, human preferences, bootstrap membership, or delegation
semantics. Changing storage requires preserving guarded loader behavior and
report source identity. Reversal costs are listed in section 5.

**14. Is a single point of failure being created?**
The canonical renderer/report is an intentional consistency point, not a new
external service. No network dependency is added. Later diagnostic failures
must be surfaced through existing error/diagnostic behavior and must never
silently rewrite the prompt or fabricate a successful observation.

### D. Simplicity for the user

**15. What does the user see?**
Ordinary users see only responses and existing context views. The added lineage
belongs in detailed diagnostics, not routine replies or a new control plane.

**16. Is configuration direct?**
The target needs no new persona, language, or delegation subsystem. Existing
workspace calibration and agent delegation config remain the entry points;
conflicting duplicate knobs should not be added.

**17. Could a non-technical user understand the interface?**
A concise finding such as “personal preferences override shared preferences” or
“native injection is unverified” is understandable. Internal contribution IDs,
hashes, and cache stages stay in JSON/detail views for developers.

### E. Honesty and limitations

**18. What are the real limitations?**
There is no live-provider proof in Phase 0; the core-agent Vitest entry-point
harness is absent in this checkout; later hooks can mutate text after the
initial report; no `native_unverified` producer was located; arbitrary semantic
conflicts are not automatically solved; and provider-side retention cannot be
known without a backend receipt.

**19. Is any important limitation omitted from the final explanation?**
No. The Phase 0 handoff had to state that its audit changed no production
behavior and that its tests were narrow. The Phase 1/2 handoff must distinguish
the implemented persona, language, and delegation behavior from pending
observability work, and must disclose the typecheck, live-provider, and official
Cockpit-lint evidence gaps recorded in the inventory.

**20. What is the maintenance cost at 6, 12, and 24 months?**
At 6 months, the main cost is adding known contribution/conflict identities
while features evolve. At 12 months, compatibility with persisted reports and
provider plugins becomes the dominant cost. At 24 months, an unowned conflict
registry would drift; keeping ownership in the existing renderer/contribution
contracts and testing one observability spine is cheaper than maintaining two
prompt systems, but it is not maintenance-free.

## 7. Phase 1 implementation record

The implementation keeps the existing renderer and provider contribution seam:

- `resolveGpt5SystemPromptContribution` retains the GPT execution contract but
  returns no `interaction_style` override, including when legacy configuration
  requests `friendly`. Deprecated SDK exports remain available for compatibility;
  they are not a second canonical persona policy.
- `buildResponseLanguageSection` owns the single response-language rule. The
  canonical renderer emits it once below `SYSTEM_PROMPT_CACHE_BOUNDARY`, so the
  stable workspace/provider prefix remains unchanged between turns.
- Local and example `SOUL.md` files own the serious, direct, dryly ironic
  persona without a fixed primary-language field. `USER.md` stores UI language
  and other human preferences, not agent tone or a fixed response language.
- First-run personalization removes legacy USER fields when answers are applied,
  keeps preferred-tone calibration in SOUL, and no longer defaults the
  first-message ritual to `friendly`. Structured setup defaults include the same
  serious/direct/dryly ironic baseline without changing profile-specific needs.
- No second dynamic injection was added to the native harness helper: this
  checkout exposes that helper through the SDK but contains no internal producer
  for it. Delegation behavior and Phase 3 observability remain unchanged.

The challenge answers above describe the Phase 0 decision at its original audit
point; this record does not rewrite that baseline or claim live-provider proof.

## 8. Phase 2 delegation implementation record

The existing `delegation-guidance.ts` owner and canonical renderer remain the
only delegation-policy path:

- `prefer` now emphasizes `sessions_spawn` only for a bounded, independent task
  where parallel execution or independent review has concrete benefit. Work
  type, duration, complexity, or step count alone does not require delegation;
  direct execution remains the default. QA, research, coding, review, and test
  lanes are examples only after delegation is appropriate.
- `suggest`, minimal mode, the `## Delegation` heading, session routing, hidden
  versus supervised children, cron collection, completion notification,
  `sessions_send` continuation, yield/wait behavior, and parent reconciliation
  remain unchanged. Public builder/resolver signatures are unchanged.
- Default and per-agent configuration help now describes delegation as
  prompt-only emphasis with the same concrete-benefit threshold instead of a
  mandate to delegate non-trivial work.
- `tests/runtime/agent/DelegationGuidance.test.ts` exercises the real owner,
  not a copied prompt. Before the production edit, the new policy case failed
  and the three routing/completion/cron guardrails passed. After the edit, all
  four owner tests passed; the integrated Phase 1/2 run passed 6 suites and 29
  tests.

No spawn, session-routing, completion, or observability mechanism was added or
replaced. Phase 3 remains pending.

## 9. Verification strategy

- Pin shared/personal ordering and provider contribution behavior through the
  root Jest characterization suite added in Phase 0 and extended in Phase 1.
- For each later behavioral change, test the production builder at its narrowest
  real composition boundary; do not create a test-only prompt copy.
- Verify cache placement for static versus turn-varying rules and exact owned-
  region refresh behavior.
- For Phase 3, verify additive report compatibility, every disposition, stage
  hashes after real mutations, explicit unknown native states, and `/context`/UI
  projections without raw prompt persistence.
- Run focused checks during each phase and repository typecheck, lint, relevant
  tests, and scoped diff audit before its commit.

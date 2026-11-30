# ADR-041: Layered System Prompt Composition with One Observability Spine

- **Status:** Accepted; Phases 0-2 implemented. Phase 3's read side is implemented, relocated from the frozen cockpit to the official surfaces and verified on 2026-11-30 (§11.5). Its producer still lives in the frozen cockpit (§13), so Phase 3 is not complete.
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
replaced. Phase 3 remains a separate observability phase; its active
working-tree status and evidence limits are recorded in section 10.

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

## 10. Phase 3 working-tree implementation record

Phase 3 is **active, not complete**. The current working tree extends the
existing `SessionSystemPromptReport` with optional version-1 composition
lineage. Entries and stages share one monotonic sequence, retain bounded
omission counters, and use the declared dispositions without persisting prompt
text. Missing, malformed, and unsupported lineage remains unknown.

- The canonical renderer publishes declared provider/core source facts directly
  to the existing report builder. Bootstrap entries preserve measured
  injected/missing/truncated/dropped/excluded/unknown states and declared
  persona/personal-preference conflicts. There is no second renderer or prompt
  compiler.
- Prompt-build hooks are observed individually through the hook runner's
  existing `onHandlerResult` boundary, including empty results. Their opaque
  identities, sizes, dispositions, and declared system-prompt conflicts contain
  no plugin prompt text or raw plugin path.
- Embedded lineage records actual post-render refresh, prompt-build, model
  identity, dispatch, post-`onPayload` provider-request-payload, and encoded
  provider-wire-body observations; the encoder branch retains both identities in
  one worker preparation. CLI lineage records the finalized prompt and
  the real argv/file/plugin/node delivery only after the corresponding dispatch;
  resume without delivery creates no submission receipt.
- `/context` projects the lineage in its existing detail/deep surfaces and labels
  provider payload/wire sizes as bytes while logical prompts remain characters.
  Chat and Usage have a statically reviewed shared disclosure inside their
  existing breakdowns, fed by the pure projection over the same normalizer.
  Legacy reports remain unchanged; unreadable lineage is unknown. Conflict facts
  have explicit visual and accessible separators. Component tests are written
  but unrun, and no build or visual proof has completed. No parallel inspector
  has been introduced.

The reconciled tree has isolated green runs for all nine executable Phase 3 Jest
suites, totaling **49 tests**. This includes the corrected delegation
characterization, the 12/12 report/normalization suite with a red/green sequence-
collision regression, the 1/1 dual-identity encoder serialization test, and the
10/10 `/context` suite with a red/green provider-byte-unit regression. The
single-process integrated rerun remains pending memory headroom. Pure UI
projection and Chat/Usage component tests have not executed: the canonical UI
runner cannot start without Cockpit `node_modules`, and this checkout has no
Cockpit workspace/lockfile or Solid prerequisites. No frozen installation was
attempted in the dirty working tree. Generated boot/i18n checks, build, visual
proof, integrated typecheck/lint, and final review remain pending. Scoped diff
hygiene and phase-scope JSON parsing passed. Provider-side retention and native
injection remain unverified where no real receipt exists.

## 11. Phase 3 relocation to the official surfaces (working tree)

The Phase 3 read model was being observed from `apps/zavorth-cockpit`. That
surface is frozen, consumes an external project's conventions, and is not a
product surface this repository can ship. The observability spine therefore
moved to the official surfaces — `packages/zavorth-ui` and
`apps/zavorth-desktop` — without touching the cockpit or the legacy desktop.

### 11.1 Alternatives considered for the relocation

- **A. Embed the frozen cockpit panel and keep it as the source.** Rejected.
  It would make a retired application the only readable context view, keep its
  hardcoded numbers, and couple the product to a runtime (Solid 2) the official
  surfaces do not use.
- **B. Port the cockpit component into the desktop mechanically.** Rejected.
  A literal port brings its state ownership, its mocks, and a second copy of the
  breakdown mathematics into the renderer; the cockpit's data plumbing has no
  direct equivalent in the React shell.
- **C. Re-express the contract once and render it natively.** Accepted. The
  vocabulary, the defensive parse and the category projection live in
  `@zavorth/core`; the desktop owns the read lifecycle, and the panel is a plain
  React component over shared state.

### 11.2 Decision

- **Contract and read model live in `@zavorth/core`.** ADR-025 already made that
  package the canonical, framework-free home for cross-surface vocabulary.
  `buildSessionContextWeight` parses the recorded `contextWeight` once at the
  boundary and returns `undefined` when it cannot be trusted;
  `buildContextBreakdown` projects five categories with one documented ratio
  (`CONTEXT_CHARS_PER_TOKEN = 4`) and the 70/90 presentation thresholds. Sizes
  the producer did not prove stay `null`, including
  `injectionStatus: 'native_unverified'`; an unknown size never becomes zero.
- **The wire contract lives in `@zavorth/gateway-client-core`.**
  `sessions.usage` already accepts `includeContextWeight`
  (`SessionsUsageParamsSchema`), so the client gained the typed subset it needs
  (`SessionsUsageParams`, `SessionsUsageRow`, `SessionsUsageResult`) and a
  `getSessionsUsage` method. `contextWeight` is typed `unknown` on purpose: the
  protocol does not describe its shape, and the surface parses it once.
- **One owner of the read lifecycle.**
  `core/context/ContextWindowSync.tsx` is mounted once by `WorkspaceShell` and is
  the only caller of `loadContextWindow`; the rail and the statusbar read the same
  settled snapshot. The read is idempotent per session and reloads only when a
  finished turn changes the last prompt measurement (`{ reload: true }`).
- **Live inputs come from real records.** `usedTokens` is the `promptTokens` of
  the newest completed turn (`message.tokenomics`), not the `session.usage`
  event, which no code in this repository emits. The window size comes from the
  provider catalogue (`ProviderModelItem.contextLength`) for the model and
  provider named in the report; an unknown model leaves the limit `null` rather
  than assuming a default window.
- **The panel explains, it does not decorate.** `ContextRail` renders the
  measured breakdown with a proportional bar, expandable file/tool/skill rows,
  explicit loading, unavailable and failed states with a retry, and a connector
  card fed by the Gateway's MCP catalogue (`getMcpCatalog`). The statusbar and
  the composer gauge read the same snapshot and show an unknown value as an
  unknown value.
- **The mock that fed the old panel is gone.** `core/tokens/TokenMeter.ts` and
  `core/tokens/types.ts` were deleted; the hardcoded `24,400 / 200,000` sample and
  the four invented category sizes no longer exist anywhere. The composer's
  `CATALOG_MODELS`/`AVAILABLE_MODELS` fallback list was also removed:
  `ModelSelectorPopover` now shows only the Gateway/provider catalogue and an
  honest empty state.
- **Copy is catalogue-owned.** Ten keys were added to the English catalogue
  (`context.messages`, `context.files`, `context.skills`, `context.remaining`,
  `context.notMeasured`, `context.toolCount`, `context.noConnectors`,
  `context.unavailable`, `context.loading`, `context.usageAria`) and to the 36
  non-English dictionaries; the four dead keys of the retired rail
  (`context.chromeBridge`, `context.localFilesystem`, `context.projectMemory`,
  `context.conversationHistory`) were removed. `en` derives from the catalogue,
  so all 37 declared locales carry the new keys.

### 11.3 Consequences

**Positive**

- Every official surface explains the same numbers from the same parse, and any
  surface added later gets the same honesty rules for free.
- The breakdown cannot drift from the recorded report: it is a pure projection,
  not a second measurement.
- A missing, malformed or stale report degrades to an explicit state instead of
  plausible-looking zeros.
- The cockpit and `apps/zavorth-desktop-legacy` were not modified at all.

**Negative**

- The panel is only as precise as the `SessionSystemPromptReport` the runtime
  recorded; when the Gateway omits a size, the corresponding category stays
  unknown.
- `usedTokens` depends on a completed turn. A session with no recorded tokenomics
  shows an unknown window even when the limit is known.
- The window size depends on the provider catalogue containing the model; a
  catalogue miss shows an unknown percentage rather than a value.
- The same contract is still duplicated between the frozen cockpit and
  `@zavorth/core` until the cockpit is retired; retiring that copy is the exit
  gate, not a task of this phase.
- One small `sessions.usage` read is issued per finished turn.

### 11.4 Cost of reversal

Low. The change is additive to the read side: no protocol version, persisted
schema or runtime dispatch path changed. Reverting means deleting the core
modules, the three desktop context files, the two test files and restoring the
previous rail/statusbar/composer bindings; the catalogue keys can stay without
harm. Reversal does not invalidate any recorded report or any other surface.

### 11.5 Verification status (honest)

- The i18n migration **was executed**: a structural check over all 37 catalogue
  and dictionary files confirmed ten new keys per file, zero dead keys, no BOM,
  no CRLF and preserved non-ASCII (for example `de` still reads
  `Bestätigen`).
- The four suites named above **were executed on 2026-11-30** under a 1 GiB heap
  cap (`--max-old-space-size=1024`), one heavy process at a time:
  `@zavorth/core` reports **32/32** across `system-prompt-report`,
  `system-prompt-breakdown` and `system-prompt-composition`; the desktop store
  suite reports **12/12**; the rail suite reports **3/3**; and
  `gateway-client-sessions-usage` reports 1/1. The first attempt at the desktop
  run failed before any test executed — the pool never started its worker
  because the machine was down to 8 MB free while a parallel session ran its own
  suite — so those numbers come from runs that reached the test bodies.
- Type checking **was executed and is clean**: `@zavorth/core`
  (`tsc --noEmit`), `packages/zavorth-ui` (`tsc -p tsconfig.json --noEmit`), and
  the desktop's `tsconfig.json` and `tsconfig.electron.json`, all exit 0. The
  strict-null errors the new core tests first produced (`noUncheckedIndexedAccess`
  on `categories[0]` and `entries[0]`) were fixed in the tests, not silenced.
- The i18n parity suite in `packages/zavorth-ui` **passes 31/31**, which proves
  all 37 declared locales carry the ten new `context.*` keys and none of the four
  retired ones.
- The full desktop suite **passes: 75 files, 547 tests, exit 0**, so mounting
  `ContextWindowSync` in `WorkspaceShell` and rewiring the statusbar, composer
  gauge and rail did not regress an existing surface.
- Not executed, and therefore not proven: the production build (`vite build`
  plus `build-electron.mjs`), any lint target (the root `lint` script's scope is
  `src scripts tests`, and no package script covers these paths), and a visual
  run against a live Gateway. The panel's real appearance and its behaviour
  against a real `contextWeight` payload remain unverified.
- Remaining mocks in the desktop are inventoried, not fixed:
  `selectedModelStore` still starts from a hardcoded model in `SessionBus.ts`,
  `INITIAL_PROJECTS` still hardcodes a workspace, and `INITIAL_BOTS` is still a
  fallback. They are outside this slice and need their own decision, because
  changing them touches message dispatch and session bootstrap.

## 12. Mandatory challenge questions for the relocation

### A. Purpose and necessity

1. Why does the official surface need its own read model instead of reading the
   cockpit's projection? — Because the cockpit is frozen and not shipped; a
   product surface must not depend on a retired application.
2. What breaks if this is not done? — The only real context panel remains in an
   application nobody ships, and the shipped surfaces keep showing invented
   numbers.
3. Is a new panel necessary, or would a link to the cockpit do? — The cockpit does
   not run against this Gateway build, and its numbers are hardcoded; a link would
   expose unmeasured data.

### B. Use cases from light to extreme

4. **Light — brand-new session with no completed turn.** The report may exist but
   `usedTokens` is `null`; the limit is known. Expected: categories render where
   measured, percentage shows "—". Nothing becomes 0%.
5. **Light — Gateway disconnected.** Expected: `unavailable`, no stale numbers
   from a previous session.
6. **Extreme — a report with more than 512 files, skills or tools.** Expected: the
   oversized list is dropped whole (`[]`) rather than truncated silently; the
   category then shows unknown, which is honest about the missing detail. A
   partial list would look complete.
7. **Extreme — a report whose `usedTokens` is smaller than the measured
   system+tools cost.** Expected: the messages category is `null` (the report and
   the runtime disagree), never a negative and never zero.
8. **Boundary — `native_unverified` file injection.** Expected: `injectedChars`
   stays `null`; the file is listed, the files category and the system scaffold
   stay unknown, and no silent zero is produced.
9. **Boundary — the operator switches sessions while a read is in flight.**
   Expected: the late answer for the old session is discarded by the version
   guard; the new session owns the snapshot.
10. **Boundary — the same effect runs twice (React StrictMode, a retry).**
    Expected: the second call reuses the settled read unless it explicitly asks
    for a reload.
11. **Boundary — the provider catalogue has no entry for the reported model.**
    Expected: limit `null`, percentage `null`, used tokens still shown. The panel
    never invents a 200k window.

### C. Coupling and component replacement

12. Can the core read model be replaced without touching the renderer? — Yes; the
    renderer consumes types and two pure functions.
13. Can the panel be replaced without touching the Gateway? — Yes; it consumes one
    snapshot.
14. What happens when the cockpit is retired? — Delete its copy of the contract;
    `@zavorth/core` remains the only definition.

### D. Simplicity for the user

15. Does the operator see fewer numbers than before? — Fewer, but each one is
    measured; unknowns are labelled as unknowns.
16. Does the panel require configuration? — No; it reads the recorded report and
    the provider catalogue.

### E. Honesty and limitations

17. What is still not proven? — That the suites pass, that the build compiles,
    that the Gateway actually returns `contextWeight` under every query shape,
    and that a real provider reports `contextLength` for the configured model.
18. What would make this dishonest? — Filling an unknown size with zero, deriving
    `usedTokens` from a `session.usage` event no code emits, or assuming a default
    context window.

## 13. Producer status: the read side is proven, the producer is still elsewhere

This section records a gap the relocation exposed. It is deliberately written
before anything is built for it, so the gap is documented rather than papered
over.

### 13.1 What was verified

- `sessions.usage` is implemented **only** by
  `apps/zavorth-cockpit/src/gateway/server-methods/`. That handler fills the row
  from the session entry:
  `usage-session-selection.ts` line 588 does
  `row.contextWeight = entry.systemPromptReport`, and `usage.ts` decides whether
  to expose it from `includeContextWeight`.
- The canonical runtime under `src/` contains **zero** references to
  `systemPromptReport` and **zero** occurrences of the literal `sessions.usage`
  (exact searches run on 2026-11-30). `src/runtime/agent/` is five small files and
  assembles no such report.
- So the same desktop build behaves differently depending on which Gateway
  `ConnectionProfile` points at. Against the cockpit Gateway, the rail renders a
  measured breakdown. Against the canonical runtime, `sessions.usage` is not a
  known method and the rail renders the `failed` state with the Gateway's
  message.

### 13.2 Why nothing was faked to hide it

- **A. Derive the categories from the conversation client-side.** Rejected. That
  is a second measurement, it would disagree with the recorded report by
  construction, and it would silently reintroduce the invented numbers this slice
  removed.
- **B. Estimate from the provider catalogue in the desktop.** Rejected for the
  same reason: the catalogue knows a window size, not what was injected into it.
- **C. Make the runtime record the report.** Accepted as the only honest path.
  Deferred to its own slice because it changes the prompt-build path of the
  runtime that actually assembles prompts, and that path is currently being
  modified by other work in this tree.

### 13.3 Consequence, stated plainly

The panel is **correct but inert** against the canonical runtime today: it shows
`Context usage unavailable`, never a fabricated number. That is the intended
degradation, not a completed feature. Phase 3 is not finished until slice 4
lands, and no surface should claim otherwise.

Two consequences follow from the inventory above.

1. The panel is fed by real data today only because the frozen cockpit is also
   the Gateway process this desktop connects to. The cockpit is therefore a
   *producer dependency of a shipped surface*, not merely a retired UI.
2. Retiring the cockpit without moving the producer would leave `sessions.usage`
   with no `contextWeight`, and the rail would show its honest "unavailable"
   state forever: truthful, and inert.

`apps/zavorth-cockpit` and `apps/zavorth-desktop-legacy` were not modified by
this slice or by the relocation.


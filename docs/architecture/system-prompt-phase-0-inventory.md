# System Prompt Phase 0: Composition Inventory

- **Date:** 2026-11-26
- **Baseline:** `3293d4b37e1596fba88b555786388e4737741d77` (`fix/f2-cycle`)
- **Status:** Phase 0 audit complete; the addendum records the later Phase 1 working-tree behavior.
- **Decision record:** [ADR-041](../adr/ADR-041-system-prompt-composition-source-of-truth.md)

## 1. Scope and evidence standard

This phase records how Zavorth loads, orders, transforms, budgets, and reports the
system prompt. It does not implement the future personality, language,
delegation, or observability changes.

Evidence comes from the inspected production modules and the focused Jest
characterization suite listed in section 9. No live provider request was made.
Accordingly, this document distinguishes the prompt assembled by Zavorth from
any later provider-side transformation or truncation that cannot be observed in
this checkout.

The repository contains extensive unrelated working-tree changes. The audited
Cockpit agent sources had no scoped Git changes before this audit. New files
are limited to this inventory, ADR-041, and
`tests/runtime/agent/SystemPromptCompositionCharacterization.test.ts`. With
explicit user authorization, exactly those inventory and test paths were added
to the F2 allowlist in `config/phase-scope.json`; that file's pre-existing edits
remain outside the staged audit scope.

## 2. Effective composition pipeline

The runtime does not obtain its effective system prompt from one file or one
renderer call. The inspected path is:

1. **Native workspace reads.** `loadWorkspaceBootstrapFiles` reads the canonical
   filenames with guarded workspace I/O and returns them in canonical order
   (`apps/zavorth-cockpit/src/agents/workspace-file-read.ts:209-276`).
2. **Personal overlay.** When an authenticated session-selected profile is
   eligible, `users/<profile-id>/USER.md` is inserted immediately after shared
   `USER.md` (`workspace-personal-bootstrap.ts:16-61` and
   `bootstrap-files.ts:286-297`). A personal path is selected by an opaque,
   validated profile ID, not by prompt text.
3. **Execution-project instructions.** A separate execution project can add its
   root `AGENTS.md`; identity and memory files are not imported from that project
   (`bootstrap-files.ts:249-272`).
4. **Session and memory-provenance filters.** Bootstrap context can be omitted
   for lightweight/continuation/raw runs, and ineligible automatic memory
   context is excluded with warnings (`bootstrap-files.ts:150-220,275-397`;
   `attempt-bootstrap-prepare.ts:90-167`).
5. **Bootstrap hooks.** `agent:bootstrap` can replace the file list. Lexical,
   session, provenance, path, and deduplication filters are reapplied afterward
   (`bootstrap-files.ts:329-397`). Diagnostic projection can model declared
   extra files without executing hook handlers
   (`bootstrap-files-diagnostics.ts:32-44`).
6. **Budgeting.** `buildBootstrapContextFiles` applies per-file and aggregate
   limits before prompt rendering (`embedded-agent-helpers/bootstrap.ts:372-456`).
   Injection statistics compare source files with the actually injected context
   by source path (`bootstrap-budget.ts:129-168`).
7. **Canonical rendering.** `buildConfiguredAgentSystemPrompt` resolves config
   facts and calls `buildAgentSystemPrompt`
   (`system-prompt-config.ts:37-105`). The renderer places workspace/project
   context in the stable prefix and run-scoped capabilities, catalogs,
   delegation, and channel guidance after the cache boundary
   (`system-prompt.ts:587-630,632-896`).
8. **Provider contribution and transform.** Provider-owned stable prefixes,
   dynamic suffixes, and section overrides enter through
   `ProviderSystemPromptContribution`; the assembled prompt then passes through
   the provider transform (`system-prompt-contribution.ts`;
   `provider-runtime.ts:158-215`; `attempt-system-prompt-prepare.ts:250-277,404-466`).
9. **Attempt ownership and refresh.** Stable and dynamic regions are marked so a
   permission/tool refresh can replace owned regions without discarding external
   additions (`attempt-system-prompt.ts:17-92`). The report is rebuilt on that
   refresh (`attempt-system-prompt-prepare.ts:575-600`).
10. **Prompt-build hooks and model identity.** Later prompt-build hooks can
    replace the system prompt or prepend/append system context; model identity
    can also be appended (`attempt-prompt-build.ts:231-299`). These changes occur
    after the initial report build.

**Boundary:** the existing report is built after the provider contribution and
transform, and on owned prompt refreshes. The inspected hook/model-identity path
updates active session text without rebuilding the report hash. The report must
therefore not be described as unconditional proof of the exact bytes at the
final provider dispatch boundary.

## 3. Rule-to-source-to-inclusion inventory

| Concern | Current source and precedence | Inclusion and conflict behavior | Audit finding |
| --- | --- | --- | --- |
| Base assistant identity | `system-prompt.ts:601-618` | Stable prefix starts with the Zavorth assistant identity. | Runtime-owned default, not workspace-owned persona. |
| Agent persona | `SOUL.md`; loaded by the native list and rendered as Project Context | `system-prompt-context-files.ts:78-95` labels it as persona/tone, subject to higher-priority instructions. | `SOUL.md` requests direct, dryly ironic, non-servile behavior (`SOUL.md:19-57`). |
| Human preferences | Shared `USER.md`; optional authenticated personal `USER.md` | Personal text follows shared text and is described as overriding conflicting shared preferences, not higher-priority rules (`system-prompt-context-files.ts:4-5,62-65`). | Shared `USER.md` currently requests `friendly` tone and gentle challenge (`USER.md:18-30`), conflicting with the persona. Its own file boundary says agent personality does not belong there (`USER.md:47-62`). |
| Provider interaction style | `ProviderSystemPromptContribution.sectionOverrides.interaction_style` | Rendered before Project Context in the stable prefix (`system-prompt.ts:587-626`). | Eligible GPT-5/6 model IDs receive a warm, collaborative, supportive overlay by default; `off` suppresses that interaction override but retains the behavior contract (`gpt5-prompt-overlay.ts:58-117`). Editing workspace files alone cannot resolve this conflict. |
| Response language | Shared `SOUL.md` and `USER.md`; no dedicated resolver found in the renderer | Both declare `en-US` as primary (`SOUL.md:111-121`; `USER.md:10-17`), while `USER.md:39-43` also says Portuguese is preferred for explanations and UI-facing guidance. | There is no single effective language decision. Static text coexists rather than being resolved. The target is current-user-language behavior with no fixed Portuguese or English preference. |
| Direct execution | `buildExecutionBiasSection` | Stable prefix; provider `execution_bias` can replace it (`system-prompt-policy-sections.ts:18-30`; `system-prompt.ts:605-607`). | Existing policy says to act, continue to done or a real blocker, and ground final claims in evidence. |
| Delegation: general tool workflow | `system-prompt.ts:645-651` | Dynamic guidance when `sessions_spawn` is available. | Existing rule is direct execution by default; delegate only for a concrete parallel-execution or independent-review benefit. |
| Delegation: main-session preference | Config `agents.defaults/entries.*.subagents.delegationMode`; otherwise canonical main session resolves to `prefer` | `delegation-guidance.ts:7-34`; proactive orchestration forces `suggest` for this section (`system-prompt.ts:460-470`). | In `prefer`, the additional section categorically sends multi-step/slow investigation, coding, shell/browser, and long reads to children (`delegation-guidance.ts:113-146`). That conflicts with task/benefit-based delegation and duplicates the general workflow rule. |
| Native bootstrap membership | `WORKSPACE_BOOTSTRAP_FILENAMES` | Canonical native list: `AGENTS.md`, `SOUL.md`, `IDENTITY.md`, `USER.md`, `BOOTSTRAP.md`, `MEMORY.md`; `TOOLS.md` is absent (`workspace-bootstrap-policy.ts:18-39`). | This is the native membership source of truth. |
| Context ordering | Private `CONTEXT_FILE_ORDER` map | Sorts known basenames and preserves loader order for same-basename `USER.md` files (`system-prompt-context-files.ts:7-15,32-69`). | Residual `tools.md` ordering remains even though native loading excludes it. Hook-supplied legacy context can still exercise that entry. The ordering table must not become a second implicit native list. |
| Legacy `TOOLS.md` migration | Doctor-owned migration into the `AGENTS.md` Tools section | `doctor-tools-md-migration.ts` owns migration; it is not native prompt membership. | Future cleanup must use this migration path and characterization tests, not silently reintroduce or delete context. |
| Cache stability | Stable-prefix cache and explicit cache boundary | Workspace/bootstrap and provider stable content are above the boundary; capabilities and variable catalogs are below it (`system-prompt.ts:111-127,587-630`). | Future language and other turn-varying decisions belong below the boundary or in existing turn context, not in the cached prefix. |
| Prompt reporting | `buildSystemPromptReport` and `SessionSystemPromptReport` | Stores source, sizes, prompt hash, workspace-file stats, skills, tools, sandbox, and current-turn sizes; raw prompt text is not stored (`system-prompt-report.ts:176-237`; `session-system-prompt-report.ts:1-94`). | Existing infrastructure must be extended. It does not currently explain rule-level winners, conflicts, provider/hook lineage, or every final mutation stage. |
| Native injection uncertainty | `native_unverified` contract and `/context`/UI consumers | Unknown injected/truncated values are represented explicitly; `/context` warns about native Codex aggregate budgets (`commands-context-report.ts:317-395`). | No production assignment of `native_unverified` was found in this checkout. The state is supported by contract/consumers, but its producer and current reachability remain unverified. |

## 4. Workspace layers and budget facts

### Shared and personal layers

- Shared `USER.md` supplies defaults. The personal overlay is inserted after it,
  and same-basename sorting preserves that loader order.
- A personal overlay requires a selected profile and multiple session-sharing
  identities. Invalid, retired, unreadable, or unsafe profiles do not replace
  shared defaults (`workspace-personal-bootstrap.ts`).
- The ordering helper preserves the order supplied for two `USER.md` entries; it
  does not repair an incorrectly ordered input. The characterization fixture
  therefore models the actual loader sequence explicitly.

### Current limits

| Limit | Current behavior | Evidence |
| --- | --- | --- |
| Default per bootstrap file | 20,000 characters; positive finite config overrides are floored | `bootstrap-limits.ts:1-3`; `embedded-agent-helpers/bootstrap.ts:125-155` |
| Aggregate bootstrap context | 60,000 characters by default | `embedded-agent-helpers/bootstrap.ts:87,372-385` |
| `USER.md` | Effective cap is the lower of the configured per-file cap and 4,000 characters | `embedded-agent-helpers/bootstrap.ts:88-91,421-425`; `bootstrap-budget.ts:90-105` |
| Ordinary oversized file | Bounded head/marker/tail content; `AGENTS.md` has an additional policy digest | `embedded-agent-helpers/bootstrap.ts:208-360` |
| Oversized personal `USER.md` | The entire personal overlay is skipped with `Personal USER.md exceeds the bootstrap budget; using shared defaults.` It is not partially injected | `embedded-agent-helpers/bootstrap.ts:426-430` |
| Remaining aggregate budget below 64 characters | Additional bootstrap files are skipped with a warning | `embedded-agent-helpers/bootstrap.ts:415-419` |
| Reporting | Raw/injected sizes, truncation causes, near-limit state, and prompt warnings are calculated | `bootstrap-budget.ts:170-276` |

The native/declared bootstrap budget does not establish a universal cap for all
provider contributions, later hooks, tool catalogs, skills, or runtime context.
No such guarantee is claimed.

## 5. Conflict register for later behavioral phases

These are decisions for later phases, not changes made by this audit:

1. **Persona:** `SOUL.md` owns the serious, direct, dryly ironic agent persona.
   `USER.md` owns human preferences, not a competing agent personality. Provider
   interaction overlays must stop silently reintroducing a generic friendly
   persona; provider-specific execution contracts remain provider-owned.
2. **Language:** replace competing static `Primary language` statements with one
   dynamic rule: follow an explicit language request, otherwise the language of
   the current user message. Do not replace the current English preference with
   an equally rigid Portuguese preference.
3. **Delegation:** keep one task/benefit-based policy. Mode may change emphasis,
   but must not turn a category such as coding or long reads into mandatory
   delegation. Preserve direct execution, concrete-benefit delegation, result
   reconciliation, and existing completion mechanics.
4. **Native membership versus ordering:** keep native membership in
   `WORKSPACE_BOOTSTRAP_FILENAMES`; express legacy-extra ordering explicitly and
   remove the residual `TOOLS.md` divergence through a tested behavioral phase.
5. **Observability:** extend the existing report and diagnostics. Do not create a
   parallel prompt inspector, a second renderer, or an inferred native-injection
   success state.

## 6. Phase 3: consolidate observability, do not invent it

### Already present

- Persisted `SessionSystemPromptReport` with run/estimate source, prompt size and
  hash, Project Context split, workspace file origins and budgets, truncation,
  skills, tool schemas/provenance, sandbox, and current-turn sizes.
- `/context` text/JSON projections and existing UI consumers, including explicit
  unknown handling for `native_unverified`.
- Bootstrap diagnostics that project declared extra files without executing
  registered hook handlers.
- Prompt hashes and per-file raw/injected accounting without persisting raw
  prompt text.

### Missing or not proven

- A rule-level lineage from contribution source to inclusion, suppression,
  truncation/drop, conflict, and winning instruction.
- Explicit diagnostics for persona, language, and delegation conflicts across
  workspace, personal, core, provider, and hook layers.
- A complete stage hash or equivalent lineage covering later prompt-build hooks,
  model identity, and the actual provider dispatch boundary.
- A located production producer for `native_unverified` in this checkout.
- Proof of provider-side retained bytes when a backend exposes no such receipt.
- Automatic understanding of arbitrary natural-language conflicts. Known policy
  conflicts need declared conflict keys and deterministic resolution evidence;
  an LLM must not be presented as a deterministic authority.

### Architectural preparation for Phase 3

Phase 3 should add an optional, additive composition diagnostic to the existing
report and reuse the current `/context`, UI, and diagnostic paths. Contributions
need stable source identities, layer/stage, cache region, disposition, and known
conflict keys. Personal overlays need an explicit dropped outcome rather than
being indistinguishable from ordinary truncation. Final-stage hashes should be
recorded where the text is actually mutated or submitted; an early hash must not
be relabeled as final.

Raw prompt content should remain excluded by default. Diagnostics should store
hashes, sizes, source identities, dispositions, and conflict outcomes. Where a
provider cannot verify native injection, the report must retain an explicit
unknown state rather than converting absence of evidence into success.

## 7. Test-harness finding

The Cockpit contains many `*.test-support.ts` and `*.test-utils.ts` modules, but
support modules are not entry-point suites. No `*.test.ts` files under
`apps/zavorth-cockpit/src/agents` are present in HEAD or the working tree.
`apps/zavorth-cockpit/vitest.config.ts` re-exports
`./test/vitest/vitest.config.ts`, while that `test/` tree is absent from both
HEAD and the working tree. The UI has separate Vitest configs; they are not the
missing core-agent entry-point harness.

Rebuilding that absent upstream-style harness is outside Phase 0. The new
characterization coverage consequently uses the repository's runnable root Jest
harness and imports narrow production modules directly. Runtime import paths keep
the root test typecheck outside the Cockpit program graph; the suite still
executes the real production modules. It does not copy the renderer or
reimplement production policy in a test-only model.

## 8. Added characterization coverage

At the Phase 0 baseline,
`tests/runtime/agent/SystemPromptCompositionCharacterization.test.ts` pinned four
behaviors:

1. Loader-ordered shared `USER.md` remains before the personal overlay, and the
   rendered Project Context states the personal/shared precedence.
2. Residual `TOOLS.md` ordering still applies to externally supplied context;
   this does not assert that the native loader reads `TOOLS.md`.
3. Eligible GPT-5 prompts receive the friendly interaction overlay by default.
4. `personality: off` removes the friendly interaction override while retaining
   the provider behavior contract, and unrelated model families receive no
   overlay.

The suite deliberately does not claim end-to-end coverage of the full renderer,
live provider transforms, native injection, or every bootstrap budget branch.
Those remain named evidence gaps, not silently mocked successes.

## 9. Phase 0 verification record

- **Focused behavior:** `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/runtime/agent/SystemPromptCompositionCharacterization.test.ts --runInBand --no-coverage` — **4 tests passed**.
- **Static trace:** native loading, personal/shared layers, execution-project
  additions, hooks, budgeting, canonical rendering, provider transforms, prompt
  refreshes, later prompt-build hooks, reports, `/context`, and UI consumers were
  inspected at the paths cited above.
- **Scoped typecheck:** a temporary TypeScript project extending
  `tsconfig.typecheck.json`, rooted at the repository and including only the new
  test, completed with no errors. Runtime module paths prevent the root checker
  from recursively loading the Cockpit program. The temporary config was removed
  after verification.
- **Scoped lint:** `node node_modules/eslint/bin/eslint.js --parser-options '{"project":null}' tests/runtime/agent/SystemPromptCompositionCharacterization.test.ts`
  completed with no errors or warnings. Omitting the type-aware project is valid
  for this file because no type-aware override applies to it.
- **Global test typecheck limitation:** `npm run typecheck:tests -- --pretty false`
  exhausted its 6 GB Node heap without emitting a code diagnostic. The first
  project-aware lint attempt likewise exhausted its 2 GB heap. Neither global
  attempt is reported as passing; the successful scoped checks above are the
  evidence for the new artifact.
- **Diff hygiene:** scoped `git diff --cached --check` passed. Repository-wide
  pre-existing changes are not attributed to this audit.
- **Commit status:** no commit was created. The F2 phase-scope, secret,
  supply-chain, DDD, public-surface, test-ratchet, shared-core, portability, and
  agnostic checks passed in the attempted commit. The global env-boundary gate
  then failed on pre-existing files outside this diff (`behavioral` 199/195 and
  `secret` 1/0). The user explicitly chose to preserve the verified artifacts
  without a commit rather than bypass that hook.
- **Not exercised:** live provider/network behavior, provider-side prompt
  retention, the absent Cockpit core-agent Vitest entry-point harness, or any
  future Phase 1-3 behavior.

## 10. Phase 1 implementation addendum

Sections 1-9 remain the Phase 0 baseline, including behaviors that were current
at commit `3293d4b37`. The later working-tree implementation changes only the
persona/language conflicts registered in section 5:

- The canonical GPT contribution retains its execution contract and emits an
  empty `sectionOverrides` map for default, explicit `off`, and legacy
  `friendly` configurations. The deprecated friendly text remains only as a
  compatibility export, not as canonical renderer input.
- One `## Response Language` section is rendered below the cache boundary. An
  explicit language request in the current user message wins; otherwise the
  response uses that message's language. Workspace/profile language fields are
  human context rather than fixed response-language overrides.
- SOUL owns persona and USER owns human preferences in local files, examples,
  schema validation, and first-run writes. Applying personalization migrates
  legacy `Primary language` and `Preferred tone from the agent` USER fields to
  the UI-language-only schema and regenerates SOUL calibration without primary
  language.
- The first-message and structured conversational setup consumers are covered
  alongside the core composition suite. No delegation or observability behavior
  is included in this phase.
- The native harness base helper has no located internal producer in this
  checkout. It was inspected but did not receive a duplicate language injection.

### Phase 1 verification record

- **Integrated behavior:** the root Jest command covering composition,
  first-run personalization, schema validation, first-message onboarding, and
  structured conversational setup passed **5 suites / 25 tests**. The two extra
  onboarding cases were first observed failing for the old `friendly` and
  generic-tone defaults before their implementation changed.
- **Scoped lint:** direct ESLint with a 1 GB Node heap and no typed project
  passed for the covered root sources/tests and Jest config. Its complementary
  `--no-ignore` run also passed for the four Cockpit agent sources.
- **Native Cockpit lint:** Oxlint 1.95.0 passed for all four Cockpit agent
  sources with one thread, the repository rules, and unused-disable reporting.
  Temporary derived configs preserved the original rule/glob locations and only
  removed UI overrides whose Solid plugin is absent; they were deleted after the
  run. The official wrapper still cannot start because Cockpit `node_modules` is
  absent. Its type-aware mode also stops on two explicitly referenced test files
  missing from this checkout, so this is not claimed as an official type-aware
  wrapper pass.
- **Scoped typecheck:** root composition, first-run personalization, schema, and
  first-message slices passed with TypeScript 5.9 and a 1 GB heap. The structured
  setup slice passed with the temporary native TypeScript preview under a 1 GiB
  Go limit. The Cockpit native program emitted no diagnostic in any of the four
  changed agent files, but exited nonzero on the broader dependency graph:
  external packages and referenced test files are absent, with additional errors
  outside this phase. No full root/Cockpit typecheck pass is claimed. Earlier
  full checks were cancelled by host restarts; no command used the prohibited
  8 GB heap during this recovery.
- **Hygiene:** scoped `git diff --check` passed (apart from informational LF/CRLF
  warnings), and `config/phase-scope.json` parsed successfully after the exact
  Phase 1 paths were added. Phase 1 staged no files and made no commit or push;
  the preexisting index remains preserved.

### Phase 2 delegation implementation and verification record

- `delegation-guidance.ts` now makes `prefer` a concrete-benefit emphasis rather
  than a categorical mandate. Direct execution remains the default; only a
  bounded, independent task with a parallel-execution or independent-review
  benefit is delegated. The default and per-agent help strings use the same
  contract. Mode resolution, routing, spawn, completion, collection, and parent
  reconciliation were not changed.
- **Red/green:** the new real-builder policy test failed before the production
  edit while the three routing/completion/cron guardrails passed. After the
  two-line policy change, the owner suite passed **4/4 tests**. The final
  integrated Phase 1/2 Jest run passed **6 suites / 29 tests**.
- **Typecheck:** the new root test passed its isolated TypeScript 5.9 slice with
  a 1 GB heap. The native Cockpit program emitted no diagnostic in either
  `delegation-guidance.ts` or `schema.help.core.ts`, but exited nonzero on the
  same unavailable broader dependency graph documented for Phase 1. No Cockpit
  program pass is claimed.
- **Lint:** native Oxlint passed for both Cockpit sources with one thread and
  unused-disable reporting; root ESLint passed for the new test. The same
  official-wrapper and type-aware limitations above remain unchanged.
- **Scope:** the two production paths and new test were added to the existing F2
  allowlist without staging. No delegation mechanism or Phase 3 observability
  file was touched.

The Phase 0 limitations above remain applicable to live providers, native
injection, and later prompt-build mutation stages. In particular, the 29 passing
tests are composition/onboarding/delegation evidence, not live-provider or live
model-behavior proof, and not a claim that every repository gate passed.

## 11. Phase 3 observability addendum (active)

Sections 1-9 remain the historical Phase 0 inventory. The current Phase 3
working tree now records the later boundaries that section 2 could only identify
as missing evidence:

| Boundary | Working-tree evidence owner |
| --- | --- |
| Bootstrap source and budget | `system-prompt-report.ts` projects the real injection statistics into bounded composition entries, including personal-overlay drop and declared preference/persona outcomes. |
| Canonical provider/core render | `system-prompt.ts` publishes declared source facts to `buildSystemPromptReport`; these facts survive owned tool refreshes without duplication. |
| Individual prompt-build hooks | `plugins/hooks.ts` observes each handler result through the existing `onHandlerResult` policy callback; `system-prompt-provenance.ts` appends only opaque identities and measured facts. |
| Post-render mutations and dispatch | `attempt-prompt-build.ts`, `attempt-prompt-submit.ts`, and `system-prompt-lineage.ts` record prompt-build, model-identity, and actual dispatch hashes without replacing the legacy initial report hash. |
| Provider request boundaries | `provider-prompt-state.ts` distinguishes the stable post-`onPayload` request-payload digest from the serialized wire-body digest. Neither proves provider-side retention or response behavior. |
| CLI finalization and delivery | `cli-runner/system-prompt-lineage.ts` records post-strip prompt bytes and the effective argv/file/plugin/node delivery. Resume without a real submission creates no delivery stage. |
| Existing consumers | `commands-context-report.ts` projects composition in `/context`; Chat and Usage reuse the pure UI projection in one statically reviewed disclosure inside their existing breakdowns. Component tests, generated boot/i18n artifacts, and visual proof remain pending. |

Phase 3 is not complete. The reconciled tree has isolated green runs for all
nine executable Phase 3 Jest suites, totaling **49 tests**: characterization
6/6, report/normalization 12/12, bootstrap 4/4, hooks 3/3, embedded 4/4,
provider serialization 1/1, CLI 5/5, `/context` 10/10, and persistence 4/4.
The corrected delegation characterization and dual-identity encoder assertion
are included. A new normalization regression first reproduced acceptance of a
recorded sequence colliding with the next append and then passed after rejecting
sequences greater than or equal to `nextSequence`. A `/context` unit regression
likewise failed with `chars=64` before provider scopes were corrected to display
`bytes`, then passed 10/10. The single-process integrated rerun remains pending
memory headroom.

Chat/Usage visual integration and its conflict separators are statically
reviewed, but the pure projection and component tests have not executed. The
canonical UI runner stops before discovery because Cockpit `node_modules` is
absent; this checkout also has no Cockpit workspace/lockfile or Solid
prerequisites, so no frozen installation was attempted in the dirty working
tree. Generated boot/i18n checks, build, visual proof, integrated typecheck/lint,
and final review remain pending. Scoped diff hygiene and phase-scope JSON parsing
passed. No live-provider or `native_unverified` receipt has been invented.

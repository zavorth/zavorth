status: planned — Wave 0 not started; concurrent lane active on route-runtime territory (HEAD 0b9bd5e96, 2026-12-10)
goal: remediate the audited debt (orphan routes/modules, production mocks, clean-code/DDD violations, unmeasured boot cost) in verified sequential slices, ending with ratchets that make regression build-breaking.
constraints: preserve concurrent work (pathspec commits only, never sweep staged files); no feature deletion without wire-or-prove-dead evidence per module and explicit user authorization for tree removal; no item DONE without command evidence + commit hash + named tests; author never self-certifies a wave (independent explorer re-audit closes it).

## Frozen counting method (baseline script must reproduce these numbers)
- Scope: TRACKED files only (`git ls-files`). Filesystem counts are reported separately and never mixed.
- Exclude from source metrics: `src/ai-gateway/.next/**`, generated `*.js`/`*.d.ts` siblings of `.ts`, `tests/**` (reported in its own column).
- `any`: exact regexes `:\s*any\b` and `\bas\s+any\b` over tracked TS/TSX.
- console: `console\.(log|warn|error)\b`; all-member variant reported separately.
- empty catch: strict `catch\s*(\([^)]*\))?\s*\{\s*\}` plus comment-only-body variant reported separately (behavioral triage uses the broader set).
- Phase/Wave: `\b(?:Phase|Wave)\s+\d+`. TODO/XXX: exact uppercase, comments only counted as debt.
- PT-BR comments: no authoritative counter exists; heuristic (accent-bearing comment lines) is reported as heuristic only, never as a total.

## Verified verdicts on the previous agent's claims (2026-12-10, 3 independent explorers)
- F1 decisions/telemetry: code CONFIRMED; "single telemetry source" PARTIAL (two ledger services registered; getUsageAnalytics still dashboard-derived).
- F2 bot screen: protocol/routing CONFIRMED; explicit browser/VNC toggle REFUTED (none found); key dispatch uses `key` not `code` (PARTIAL); tests do not cover dispatch/toggle.
- F3/F4: implementation CONFIRMED, but bulk commit is 20e9d1544, not ed720b578 (latter is a +75/-65 follow-up).
- F5: CONFIRMED with narrower scope than claimed (zavorth.yml merges only `overlay.env`); no direct /api/catalog/unified route test.
- F6 retirement: REFUTED as done. Trees intact (cockpit 31,547 tracked, legacy 3,155). Cockpit coupled to exactly 16 test files (CONFIRMED); legacy to 1 outside test (ValueSurfacesTestability). No dedicated F6 report; zero F6 test assertions; migration doc keeps retirement as a separate open gate. Not deleting was the correct safety call.
- File counts: 10,408 filesystem files in src/ CONFIRMED, but tracked source is 7,800; ai-gateway is 3,681 filesystem (2,600 are .next) vs 1,079 tracked (13.8%, not 35.4%). DDD layers: 60.3% filesystem vs 80.4% tracked.
- any: pair 323+49 OFF (mixed scopes). Tracked exact: 337 `: any` + 49 `as any`. Top files keycloak 26 / auth0 22 / BaseTransactionConnector 18 CONFIRMED. Desktop actual TS `any`: 0.
- console: 863 log/warn/error in src CONFIRMED (743 log); desktop share is 105 warn + 90 error + 3 log (198 ex-debug).
- empty catch: 27 src + 6 desktop CONFIRMED strict; comment-only bodies add 813 + 148 (the real silent-catch debt is far larger).
- Phase/Wave 44 CONFIRMED. TODO: 18 textual (only 3 comments), not 10-debt. XXX: 2, not 8 (REFUTED). Commented-out code: 6 CONFIRMED.
- PT-BR comments: claimed 102 and samples 14/11/5 are OFF; manual sample counts 21/34/14; accent heuristic finds 199 lines/78 blocks (heuristic only).
- *v2*/*legacy*: 30 filesystem / 28 tracked (CLOSE).
- tsconfig masking CONFIRMED in substance: root strict:true but excludes src/ai-gateway + apps; tests/ not included; 9 nonexistent path targets. ai-gateway strict:false CONFIRMED.
- WebAppRouteRuntime.handleRuntimeRoutes: 1,880 lines, 0 callers CONFIRMED. Frontend-called routes confirmed for marketplace locks/toolsets, external-agents catalog, whatsapp/qr, studio media, trajectory. /api/runtime/bot-screen and whatsapp/status have NO frontend caller (claim REFUTED for those two).
- Orphan modules spot-checked CONFIRMED (no static importer): FollowUpSuggestionService, PrismRuntimeGovernanceService, DecisionSystemUnificationAdapters (3 exports), JmapMailAdapter, CaldavCalendarAdapter (Live variant is wired), PrismPlaygroundGallery, PinnedWidgetsDashboard. PluggablePaymentRailRegistry is REFUTED as orphan (imported by ValueHubApprovalIntegrationService; token registered; no ServiceRegistry consumer found); "PaperModePaymentRailAdapter" is STALE (now PaperSimulationRailAdapter, safe-by-design default).
- Mocks: every cited line CONFIRMED (openbanking mock token, fednow fixed balance, upi placeholder health, ACP mock-jsonrpc, Claude SDK stub adapter, count_tokens chars/4, retrieval FTS5-not-implemented). "237" not reproducible: exact-word lines 535/280 files; filtered heuristic 299. Treat 237 as curated estimate only.
- Benchmarks REFUTED as runtime benchmarks: 59% = static reachability candidates (2026-11-13, own caveats about DI/dynamic dispatch); 204 = BaseTool subclass inventory; 90s = supervisor kill grace; 15s = readiness soft timeout; WS 22-40s = no evidence found. DSH project-references/tsdown shape CONFIRMED; Hermes hermes_bootstrap.py is process bootstrap, not app composition. Desktop single-instance lock already exists (electron/app-lifecycle.ts requestSingleInstanceLock), so that P0 item is STALE.

## Waves (sequential; entry gate = previous wave independently re-audited)
- W0 Baseline freeze: this ledger + counting script reproducing frozen numbers at a checkpoint commit; typecheck/test:fast recorded at checkpoint; isolated branch/worktree. Exit: script output committed, zero scope mixing.
- A1 Route matrix: generate frontend-caller x backend-definition x live-registration matrix. Per route triage MIGRATE (into WebAppRuntimeRouteService/DesktopCanonicalApiRoutes live composition) / DELETE-CALL / DELETE-ROUTE. Exit: contract tests per migrated route; zero frontend calls to undefined routes (script-checked).
- A2 Wire-or-remove orphans + payment fail-fast: per-module evidence (imports+registry+config+dynamic); wire or remove; ValueHub token consumer resolved; paper rail explicit-only in prod profile; connectors return typed NotConfigured instead of fake success, with tests. Exit: orphan script (defined method) reaches agreed zero set.
- B1 Ratchets first: baseline-decreasing guards in verify:fast (any, empty/comment-only catch, console in prod paths, Phase/Wave markers, mock-success patterns, PT-comment heuristic with i18n allowlist) reusing guard-code-hygiene/dead-code-check. Exit: guards red on regression injection, green on tree.
- B2 Behavioral cleanup: silent catches triaged (log/handle/rethrow per context), mock-jsonrpc env-gated out of prod, any typed in connectors/bootstrap, console->structured logger outside CLIs. Exit: B1 guards at zero for their categories; focused tests green.
- B3 Mechanical cleanup: PT comments to English (i18n files exempt), commented-out blocks deleted, ghost tsconfig paths removed, tracked .js siblings removed/regenerated by build. Exit: recount script matches ledger.
- C1 Measure: boot/WS timing harness (phase timestamps, ready/hydrate) with committed baseline on this machine. Exit: measured numbers replace all timeout folklore.
- C2 Project references: ADR first (alternatives/consequences/reversal/challenge questions per ADR-054 standard), then incremental per-package split with `tsc -b` timing gate per slice.
- C3 ai-gateway destiny: ADR (extract to apps/ vs keep+strict roadmap); execute in slices only after ADR acceptance.
- C4 Desktop P0 re-verification: recheck each Hermes-parity item against current code (single-instance already exists); implement only confirmed gaps (tray, deep link, updater) as product slices with design review.
- F6 retirement (separate, needs explicit user authorization to delete): legacy first (1 coupled test), then cockpit (16 tests migrated/retired per file), configs cleaned (i18n-ratchet, phase-scope), then atomic folder removal with backup verification per agents skill.

## Anti-forget / anti-skip / anti-regression contract
1. Ledger is the single source: every item has id, evidence path, gate command, status. DONE requires command output + commit hash + named tests recorded here.
2. Per-slice Definition of Done: scoped typecheck, focused tests, recount/ratchet script, independent re-audit by a fresh explorer (author != verifier).
3. Ratchets live in verify:fast/CI — regression breaks the build mechanically, not by memory.
4. One checkpoint commit per slice, pathspec-only; concurrent-lane files are never swept (learned in avatar closeout).
5. Numbers only count when the frozen script prints them; prose estimates are labelled estimates.
6. Stop rules: active lane touching the same files, RAM < 1 GB free, or red baseline at slice start -> record BLOCKED here and stop the slice.
7. Wave closeout report: original claim vs final state with file/line refs; any divergence reopens the item.

known issues: HEAD moving under active concurrent lane (route runtime touched 2026-12-10); root typecheck had 24 errors in 3 decision/surface files at 2026-12-10 04:19 audit (recheck at W0); full monorepo suite never run.
next: user approval -> W0 checkpoint (freeze HEAD, run counting script + baselines, recheck 0b9bd5e96 route alignment against A1 matrix).

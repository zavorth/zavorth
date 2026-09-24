# Zavorth — Session Handoff (Plugin System Rebuild)

## Purpose
This document records everything done in this session so a new session can resume
exactly from here. Read this fully before doing any work.

---

## 1. Global Context

- Repo: `C:\DEV WORKSPACE\Projetos\Zavorth`
- Branch: `chore/brand-neutral-cleanup`
- Reference repo (read-only, comparison only — never copy code from it):
  `C:\DEV WORKSPACE\Projetos\hermes-agent`
- No subagents available (0 credit). All work done directly by orchestrator.

## 2. Mandatory Rules (from skills `agents` + `clean-code`)

- No dead code, no Hermes/OpenClaw branded residue inside Zavorth.
- Code in English; i18n for user-facing strings.
- Strict typing: no `any`, typed errors, boundary validation.
- Feature preservation: never drop existing behavior silently.
- Checkpoint commits per completed phase; verify with tests before commit.
- Tests: root uses **Jest** (`npx jest <test> --runInBand`, needs
  `node --experimental-vm-modules` when applicable); desktop uses **vitest**
  (`npx vitest run --project electron|ui` inside `apps/zavorth-desktop`).

## 3. User Decisions (already given — do not re-ask)

- Neutralize external delegation ("call hermes" semantic routing removed).
- Denylist tests must be agnostic: import terms from
  `src/services/externalAgentProductNames.manifest.ts`, zero hard-coded literals.
- Plugin catalog: removed 121 branded entries; kept 6 neutral ones +
  `mnemosyne.yaml` (paraphrased). `removed.yaml` kept empty.
- Plugin system must be **Zavorth-native**, nothing copied from Hermes.
- Pre-existing Windows electron test failures (file modes, symlinks, EPERM,
  `/bin/sh`, pwsh) are NOT from this work — do not chase them.

## 4. Completed Work (commits on this branch)

### Brand cleanup waves (Ondas 0–6) — ALL DONE
- `a01746802` — Onda 2: remove desktop backend env builder + venv command unwrap.
- `91d368d` — Onda 3: comments/JSDoc/CLI hints/wake phrase/cookies.
  Incident: first attempt carried 11 unrelated i18n deletions from another lane;
  fixed via `git reset --soft` + `git restore --staged` and a clean recommit.
- `e21bf991c` — Onda 4: plugin catalog, 121 YAML dropped, `mnemosyne.yaml`
  paraphrased, `removed.yaml` empty, `integrations/hermes-catalog` subdir kept
  as upstream fact.
- `81d4526a5` + `64ee868f3` — Onda 5: agnostic denylist,
  `CapabilityLoopGovernanceService.ts:201` neutralized, renderer/e2e fixtures.
  My PowerShell script corrupted 15 files once — all restored and redone via
  edit tool.
- `ef6398c65` — Onda 6: e2e bridge `zavorthDesktop`, Zavorth titles, packaged
  binary paths, fixtures, catalog README (`requires_hermes` removed).
  Green gates: typecheck, full `npm run build`, jest 19+13, vitest 378+104.

### Plugin rebuild plan F0–F6
Comparative analysis Zavorth vs Hermes delivered; plan agreed in phases.

- **`745f2c31d` — F0 baseline clean state. DONE.**
- **F1: manifest** — existing `src/plugin-sdk/manifest.ts` validated with
  jest 8/8 plugin-sdk tests. DONE, no changes needed.
- **F2 (PARTIAL — committed but typecheck FAILS)**: `26e7e09c6`
  `feat(plugins): introduce curated catalog + native installer provider`
  - New: `plugins/catalog/zavorth-curated.json` (schema
    `zavorth.plugin-catalog.v1`, entries: sales-pack, sec-skill, journey-skill).
  - New: `src/services/plugins/PluginCatalogService.ts` — currently reads
    `plugin-catalog/*.yaml` (DIRECTION CONFLICT with the new JSON catalog).
  - New: `src/services/plugins/PluginInstallService.ts` — spec
    `catalog|github|local`, `preview()` catalog-only, `install()` with git
    clone/pull/copyLocal, manifest via `PluginManifestValidator`, npm build hook.
  - New orphan: `apps/zavorth-desktop/tsconfig.plugins.json`.

## 5. F2 — COMPLETE (finalized in the follow-up session)

- `PluginCatalogService.ts` rewritten: reads bundled JSON
  `plugins/catalog/zavorth-curated.json` (schema `zavorth.plugin-catalog.v1`).
  No YAML dependency, typed entries `(id, name, version, summary, category,
  tags, tier, source, hash)`, `PluginCatalogError` on unknown schema,
  injectable fs for tests.
- `PluginInstallService.ts` rewritten: spec `catalog | github | local`.
  - catalog → delegates to `SkillInstallPipelineService.preview/apply`
    (consent required), no git-clone duplication.
  - github → clone/pull into `%ZAVORTH_HOME%/.zavorth/plugins`, manifest via
    `PluginManifestValidator`, `npm run build` hook (`npm.cmd` on Windows).
  - local → copy into the plugins dir, same manifest validation.
  - fixed imports `../../plugin-sdk/*`, removed unused `PluginSandbox`,
    removed the non-existent `plugin-catalog-local.js` helper, typed
    package.json scripts.
- Orphan `apps/zavorth-desktop/tsconfig.plugins.json` deleted (was untracked).
- New tests `tests/services/plugins/PluginF2Services.test.ts` — 8/8 green.
  NOTE: root jest config has an allowlist in `testPathIgnorePatterns`; run with
  `--testPathIgnorePatterns "node_modules"` for files outside the allowlist.
- Gates: `tsc --noEmit` (strict, nodenext) clean on both services;
  `plugin-sdk/PluginManifestValidator.test.ts` 5/5 green (F1 unchanged).

## 6. F3 — COMPLETE (CLI wiring)

- New handler `src/cli/plugins/ZavorthCliPluginsNativeCatalogHandler.ts`:
  `zavorth plugin native-catalog [list [query] | show <id> | preview <id> |
  install <id> --consent]` (alias `ncat`). Uses `PluginCatalogService` +
  `PluginInstallService`, output via shared `render()`, JSON with `--json`.
- Wired in `src/cli/plugins/ZavorthCliPluginsNamespace.ts` before the lifecycle
  fallback; help lines added in `ZavorthCliPluginsHelp.ts`.
- Tests `tests/cli/plugins/ZavorthCliPluginsNativeCatalog.test.ts` — 6/6 green
  (picked up by default jest config, no allowlist override needed).

## Resume (next session)

1. `git branch --show-current` FIRST. A parallel lane (`chore/i18n-v2-unification`)
   shares this working tree and once switched the checkout mid-session. My work
   belongs on `chore/brand-neutral-cleanup` (HEAD `c985a8d67`). NEVER commit the
   other lane's uncommitted files (`package.json`, `src/providers/*`,
   `src/services/localization/*`, `scripts/i18n-placeholder-check.mjs`,
   `tests/services/localization/*`).

## 7. F4 — COMPLETE (agent surface)

- `src/services/PluginOsAgentSurfaceService.ts` now merges the F2 bundled
  catalog (`PluginCatalogService`, injectable via runtime) into
  `firstPartyCatalog`: dedupe by id, additive only, broken/missing catalog
  never breaks the surface (try/catch), existing `PluginCuratedMarketplaceService`
  behavior untouched. Added an agent-consumable native-catalog hint.
- Tests `tests/services/PluginOsAgentSurfaceF4.test.ts` — 3/3 green
  (override `--testPathIgnorePatterns "node_modules"`). Existing
  `PluginOsAgentSurfaceService.test.ts` still green (no regression).

## 8. F5 — COMPLETE (observability)

- `PluginInstallService` now accepts `telemetry?: PluginOsTelemetryService` and
  records a `catalog-apply` event for every catalog install attempt (soft-fail;
  never blocks installs). Meta: channel=native-catalog, source, receiptId,
  status, targetDir. Result notes now include the durable receipt id and the
  real targetDir from the pipeline receipt.
- Aggregates show up automatically in `zavorth plugins telemetry` (generic
  `byKind` rollup in `PluginOsTelemetryService`, no CLI change needed).
- Test: `PluginF2Services.test.ts` now 9/9 green (added telemetry ledger test
  using a temp-root catalog + reading the JSONL ledger).

## 9. F6 — COMPLETE (sandbox enforcement)

- `src/plugin-sdk/sandbox.ts`: `PluginSandbox` now enforces via real call sites:
  - `network.http` → `fetch()` (already existed; egress + safeFetch kept);
  - `filesystem.read`/`filesystem.write` → `readFile()/writeFile()` confined to
    the plugin root (`options.rootDir`, default
    `%ZAVORTH_HOME%/.zavorth/plugins/<pluginId>`), parent traversal blocked
    (posix + windows separators);
  - `shell.exec` → `exec()` via `execFile` (shell:false, cwd = plugin root,
    bare command names only, `async` so denials are Promise rejections);
  - `network.websocket` → `assertWebSocket()` (permission + ws/wss scheme +
    same egress policy via `UrlSafetyService`).
- Remaining cooperative permissions (audio.capture/playback, screen.capture,
  memory.read/write, session.read) stay documented; ratchet test
  `PluginSandbox.test.ts` updated with the new enforcement inventory and
  behavioral tests for all new guards.
- `PluginSandbox.isEnforced()` exposes the enforced set (ratchet derives it).
- No caller changes needed: constructor 3rd arg optional
  (`registry.ts` untouched).
- Gates: plugin-sdk suite 18/18 green; scoped tsc clean.

## 10. F6.1 — COMPLETE (guards exposed on PluginContext)

- `src/plugin-sdk/types.ts`: `PluginContext` now carries the sandbox guards:
  `fs: PluginFileSystemGuard` (readFile/writeFile), `exec(command, argv,
  options)`, `assertWebSocket(url)`. Additive interface change; the only
  concrete construction site is `registry.ts` (test doubles cast, unaffected).
- `src/plugin-sdk/registry.ts`: context binds the sandbox guards so plugins
  route privileged actions through enforcement instead of node:fs directly.
  Sandbox root = `%ZAVORTH_HOME%/.zavorth/plugins/<pluginId>` (matches the F2
  installer layout).
- Test: `PluginSdkRegistry.test.ts` gained a guard-exposure test (temp
  ZAVORTH_HOME, confinement + denial checks). Suites: plugin-sdk 19/19 green;
  scoped tsc clean.
- Note: the parallel i18n lane landed `8fbdf4938` on this branch; remaining
  dirty files (`src/core/config/LLMAdapterConfig.ts` etc.) are theirs.

## 11. F6.2 — COMPLETE (runtime routing to sandbox) + Marketplace unification

- `contracts/core/PluginRuntimeContract.ts`: registration context gains
  `sandbox: ZavorthPluginSandboxGuards` (+ `ZavorthPluginSandboxExecResult`),
  contract-local types (no contract→sdk import).
- `PluginLoadService`: builds a `PluginSandbox` per loaded plugin, confined to
  `plugin.packageDir`, with contract permission kinds mapped to enforceable SD+
  permissions (`CONTRACT_TO_SDK_PERMISSION`: filesystem.read/write,
  network.external→http, network.local→websocket, process.spawn→shell.exec,
  memory.read/write). SDK manifest synthesized from contract manifest.
- Guards exposed on registration ctx (`ctx.sandbox.readFile/writeFile/exec/
  assertWebSocket`); record stores `sandbox` (optional field in
  LoadedPluginRuntimeRecord); public getter `getPluginSandbox(pluginId)`.
- Marketplace unification: `PluginCuratedMarketplaceService.list()` now merges
  the bundled v1 catalog (`plugins/catalog/zavorth-curated.json`) as
  first-party `bundled` source BEFORE `config/plugin-marketplace-curated.json`;
  bundled wins on id conflicts; legacy config (74 community entries) untouched
  — remaining functionality preserved (sources kind union extended with
  'bundled').
- Tests: PluginLoadService 13/13 (2 new F6.2), marketplace bundled tests 3/3,
  remote test + scaffold + definePlugin green (rest sandboxes, no regressions).

## 12. Gates + E2E smoke (done)

- `npm run architecture:contracts` run: exit 1, but all 12 errors are
  pre-existing runtime-profile/capability-config issues from other lanes
  (`browser:*`, `chat:*` overrides, `ai-gateway`, sidecar limits — configs in
  `config/runtime-profiles` / `capability-manifests`, untouched by us). Zero
  errors reference plugin-sdk/contracts/services; safe for our changes.
- E2E smoke `tests/cli/plugins/ZavorthPluginsNativeCatalogE2E.test.ts` (2/2):
  - consent path flows CLI → PluginInstallService → SkillInstallPipelineService
    → durable receipt (notes expose receipt id + status decision by policy) +
    `catalog-apply` telemetry row (policy may block; that IS the governed path).
  - no-consent path: blocked early with consentRequired=true, zero disk/ledger
    writes.

## 13. Root-cause fix: catalog installs were always blocked + repo pollution

Attention-point resolved (it was a real defect, now fixed in `eb5de18ee`):
- `detectSource('skill-library/native/x')` returned `unknown` (relative path) →
  pipeline scored it as untrusted remote → `band=deny` even with consent.
  Fix: `PluginInstallService.resolveEntrySource()` resolves repo-relative
  catalog sources to absolute paths before preview/apply; receipts now surface
  `reason:` in the result notes.
- `SkillGitRegistry` hardcoded `process.cwd()/skills` as install target →
  catalog installs landed in whichever cwd ran the command (test pollution).
  Fix: registry accepts `skillsRoot` option (containment still enforced);
  `SkillInstallPipelineService` wires `skillsRoot: this.skillsDir`
  (projectRoot-scoped). E2E now asserts applied + containment via realpath.

## 14. architecture:contracts gate now green (12 errors fixed)

Root cause: `config/capability-manifests/ai-gateway.json` declares
`id: "zavorth-control"` (label "AI Gateway"), while builtin profiles referenced
the legacy id `ai-gateway`, and new manifest capabilities
(capability-spine, governed-ops, native-*, productization-*) had no explicit
boot-mode in any profile. The doctor requires explicitOpt per capability.
- `MinimalRuntimeProfileRegistry`: removed `ai-gateway` key; every builtin
  profile now spreads `extensionBootMode()` covering all new capability ids
  with semantics per profile (minimal/safe-8gb: disabled; chat on-demand minus
  heavy packs; browser on-demand with zavorth-control on-demand → sidecar
  count error cleared; desktop/dev/full keep gateway as sidecar).
- `MinimalRuntimeContractService`: requirement vocabulary extended
  ({process, shell, screen}) to accept device-control manifests (F26).
- Gate: `npm run architecture:contracts` → EXIT=0, zero errors/warnings.

## 15. Docs + final verification (F7 absolute close)

- Deprecation: `PluginCuratedMarketplaceService.list()` emits a deprecation
  finding whenever legacy `config/plugin-marketplace-curated.json` carries
  entries; new docs `plugins/catalog/README.md` define the v1 schema, CLI,
  trust flow + migration guidance; `plugin-catalog/README.md` cross-links it.
- supply-chain guard: `file:` spec calibrated — intra-repo sibling specs
  (`file:../shared`) inside the workspace root are accepted; absolute/UNC stay
  rejected. verify:fast supply-chain section green.
- Gates run at close-out: `npm run typecheck` EXIT=0; `architecture:contracts`
  EXIT=0; jest scoped suites green (plugin-sdk 19/19; plugins+cli+e2e+surface
  +marketplace 38/38).
- Known residual (NOT ours, other lanes' shared-tree state): env-boundary
  ratchet ceilings exceeded (behavioral 343/340, runtime 65/63, dynamic 74/73)
  by code in src/ai-gateway/speech adapters and other lanes' uncommitted
  changes. Ceilings intentionally left untouched — do not bump to mask
  in-flight work; fix owner lanes instead.

## STATUS: plugin roadmap (F0–F6.2 + gates + docs) COMPLETE.

## 7. Environment Notes / Pitfalls

- PowerShell `Set-Content -Encoding utf8` writes BOM (EF BB BF) — strip it.
- PS single-item arrays unwrap to strings; force `@(...)` where needed.
- edit-tool oldString issues with em-dash (8212) / ellipsis (8230) — byte-dump
  first.
- Bash timeouts on recursive scans — chunk per directory.
- `.zavorth/worktrees/tool_wt_1789205805591` is an ACTIVE worktree
  (branch `agent/worktree-*`) — do NOT remove.
- Another lane (i18n) deletes `src/services/plugins/I18nService.ts` + locales —
  never include those deletions in my commits.
- `dist/` is gitignored.

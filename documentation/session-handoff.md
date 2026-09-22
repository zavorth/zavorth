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

## 5. F2 — Known Defects (must fix next)

Typecheck on the new files fails with 13 errors:

1. `PluginCatalogService.ts`
   - `Cannot find module 'yaml'` — decide: drop YAML dependency entirely and
     switch service to read the new **JSON** curated catalog (preferred, aligns
     with F2 intent), or add simple JSON-only parsing.
   - TS1192/TS1259: wrong `import fs from 'fs'` / `import path from 'path'`
     (no esModuleInterop default) — use `import * as fs from 'fs'` style or the
     repo's existing pattern (check sibling services under `src/services/`).
2. `PluginInstallService.ts`
   - Wrong relative imports `../plugin-sdk/...` — must be `../../plugin-sdk/...`.
   - References non-existent helper `./plugin-catalog-local.js` — either create
     `plugin-catalog-local.ts` or remove the reference.
   - `pj.scripts` unknown typing on package.json read — type it properly
     (no `any`).
   - Unused `PluginSandbox` import.
3. `tsconfig.plugins.json` is orphaned — either wire it into a build or delete.

## 6. Resume Steps (next session)

1. `git status` + `git log --oneline -5` to confirm branch state (expect
   `26e7e09c6` at HEAD).
2. Fix F2 defects listed in §5:
   - Align `PluginCatalogService.ts` to `plugins/catalog/zavorth-curated.json`
     (JSON, schema `zavorth.plugin-catalog.v1`).
   - Fix all imports, remove unused, create or drop `plugin-catalog-local`.
3. Gates: `npx tsc --noEmit` (repo typecheck), plugin-sdk jest tests,
   desktop vitest if touched.
4. Commit fixups as a single F2 completion commit.
5. Then continue F3–F6 (plan in-session; F3 was next: wire catalog+installer
   into runtime/discovery layer — reaffirm scope with codemap of
   `src/services/plugins/` before writing).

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

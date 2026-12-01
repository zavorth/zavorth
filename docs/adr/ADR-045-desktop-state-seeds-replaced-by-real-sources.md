# ADR-045: Desktop state seeds are replaced by the sources that already exist

- **Status:** Accepted; projects, runtime-owned values and the agent catalogue
  implemented. Studio's seeded editor tabs are recorded as remaining work in §9.
- **Date:** 2026-11-30
- **Author:** Zavorth architecture audit
- **Related:** ADR-041 (the same rule, applied to context observability: a value
  nobody proved is unknown, never zero)

## 1. Context and problem

The desktop renderer starts its session bus with invented values. They are not
previews of a loading state: they are judged, rendered and acted upon as if a
source had reported them, and in one case they are written to disk as if the
operator had chosen them.

The rule this ADR applies is the one ADR-041 already established for the context
rail: **a value no source proved is unknown, not a plausible default.** A seed
that looks like data is worse than an empty state, because nothing in the UI
tells the operator which is which.

## 2. Evidence

Searched on 2026-11-30 in `apps/zavorth-desktop`. Line numbers are the ones at
the time of the search.

| Seed | Location | What it claims |
| --- | --- | --- |
| `INITIAL_PROJECTS` | `src/core/session/SessionBus.ts:65-121` | Four projects with fixed paths, branches (`feature/unified-surfaces-core-ui`, `master`, `develop`), worktrees and `dirtyCount: 2` for QuantBrasil. |
| `projectsStore` | `src/core/session/SessionBus.ts:123` | Starts with those four projects, so the sidebar shows them before and instead of persistence. |
| `activeWorkspaceStore` | `src/core/session/SessionBus.ts:1087` | Starts as `INITIAL_PROJECTS[0]`, i.e. `c:\DEV WORKSPACE`. |
| `INITIAL_BOTS` | `src/core/session/SessionBus.ts:390-535` | Four agents (Atlas, Pulse, Forge, Scout) with roles, mandates, colours, tools and model preferences. |
| `legacyBotsStore` + `?? INITIAL_BOTS` | `src/core/session/SessionBus.ts:538, 546, 577, 659, 803, 1491` | The seed re-enters as a fallback in six places even when `FEAT_REAL_BOTS` is on. |
| `INITIAL_BOT_GROUPS` | `src/core/session/SessionBus.ts:671-699` | Three "pods" (`launch-team`, `core-mesh`, `security-audit`) whose members are the seeded bots. |
| `pinnedBotIdsStore` | `src/core/session/SessionBus.ts:712` | Pins `launch-team` and `atlas` before any agent exists. |
| `selectedModelStore` | `src/core/session/SessionBus.ts:1071-1075` | `deepseek-v4` / `DeepSeek-V4.1-Flash` / `DeepSeek`. |
| `effortLevelStore` / `permissionModeStore` | `src/core/session/SessionBus.ts:1083, 1085` | `high` and `Workspace Auto`, directly under a comment saying the Gateway owns every value below. |
| `syncModelForBot` | `src/core/session/SessionBus.ts:640-650` | Invents a provider by substring-matching a free-text model name. |
| `loadSavedProjects` first run | `electron/bridge/SystemBridge.ts:122-159` | **Writes** three fabricated projects into `~/.zavorth/desktop-projects.json`, so the mock survives restarts and becomes indistinguishable from operator data. |

Two asymmetries make this a defect rather than cosmetic:

1. The main process already exposes `WORKSPACE_LIST_PROJECTS`
   (`electron/bridge/IpcContracts.ts:404`, handled at
   `electron/bridge/SystemBridge.ts:403`), and the renderer calls only
   `WORKSPACE_ADD_PROJECT` and `WORKSPACE_DELETE_PROJECT`
   (`src/core/session/SessionBus.ts:969, 987`). The renderer therefore never
   reads the list it is writing to: a project added in one run disappears from
   the sidebar in the next, and a deleted one returns.
2. The runtime already publishes model, effort, permissions and workspace through
   `RUNTIME_GET_STATE`, and `initRuntimeSync`
   (`src/core/session/SessionBus.ts:1119-1156`) already applies them — but only
   when the snapshot arrives. Until then the seeded values are shown, and when
   the snapshot omits a field the seed stays forever.

## 3. Decision

Replace every seed in §2 with the source that already exists. Nothing new is
invented, and no new protocol method is added.

1. **Projects** come from `WORKSPACE_LIST_PROJECTS`, mapped to `WorkspaceProject`
   once at startup. The store starts empty; the renderer's add/delete continue to
   write through the bridge and then re-read the list the bridge returns, so the
   two sides cannot disagree.
2. **The first-run project** is the discovered workspace root, not fabricated
   siblings. `findZavorthProjectRoot` already resolves it; it is the only project
   the main process may create, and it creates exactly one.
3. **Active workspace** is `null` until the gateway snapshot names one or the
   list supplies a first entry. Consumers render an explicit "no workspace"
   state instead of a path nobody selected.
4. **Model, effort and permission mode** start as `null` and are set only from
   `RUNTIME_GET_STATE`. `null` means "the gateway has not said", which is exactly
   what the UI must show; it does not mean "use DeepSeek at high effort".
5. **Agents and groups** come from the gateway only. The `FEAT_REAL_BOTS` flag
   keeps its meaning for the *source*, but its "off" branch yields an empty list,
   not a demo team. `INITIAL_BOTS`, `INITIAL_BOT_GROUPS` and the six `?? INITIAL_BOTS`
   fallbacks are deleted.
6. **`syncModelForBot`** is deleted. A free-text preference is not a model id;
   the dispatch carries the preference and the gateway resolves it. The composer
   keeps showing the model the gateway actually selected.
7. **The agent creator's model list** is `$allAvailableModels`, the catalogue
   the providers store already exposes. The literal list of five model names is
   removed; an existing preference the catalogue does not contain stays visible
   as its own option instead of being silently replaced by the first entry.

## 4. Alternatives considered

- **Keep the seeds as a "first-run experience".** Rejected: the seeds are
  indistinguishable from real state, they include a false `dirtyCount`, and one
  of them is persisted to disk. A first-run experience is a designed empty
  state, not fake data.
- **Hydrate projects lazily and keep `INITIAL_PROJECTS` as a fallback when IPC
  fails.** Rejected: a failed IPC read is a fact to report, not a reason to show
  four projects that do not exist on this machine.
- **Make the stores nullable only in the type and cast at the call sites.**
  Rejected: that moves the dishonesty into casts and leaves the UI rendering an
  empty string as a path.
- **Derive the active workspace's branch and dirty count in the renderer.**
  Rejected: the desktop is not the owner of git state; showing a number nobody
  measured is the defect this ADR removes.

## 5. Consequences

- The type of `activeWorkspaceStore`, `selectedModelStore`, `effortLevelStore` and
  `permissionModeStore` becomes nullable. Eleven call sites across nine
  components gain an explicit unknown branch. That is the cost of the honesty,
  and it is paid once.
- A desktop started without a gateway shows an empty project list and no model.
  That is the truthful state; the copy must say so.
- `ensureBotSession`, `spawnBotSession`, `spawnBotGroupSession` and
  `syncModelForBot` lose their seed fallbacks and must fail with a typed error
  naming the unknown agent — the pattern `ensureBotSession` already uses
  (`Unknown agent: ${botId}`).
- The persisted `desktop-projects.json` of an existing install still contains the
  rows a previous demo seed wrote. They are removed on read **by id only**
  (`quantbrasil`, `app-mobile`): `handleAddProject` generates `proj-<timestamp>`
  ids, so those two ids cannot name a project the operator added. The rewritten
  file is logged. A project the operator did add is never touched, even when it
  shares a directory with a seeded row. The seed's `dev-workspace` row is left
  alone because the new first-run root uses the same id; its path is visible and
  the operator can delete it through the real list.

## 6. Cost of reversal

Reverting restores the four-project and four-agent seeds and the fabricated
first run. It also restores the divergence between the sidebar and
`desktop-projects.json`, which is the bug this ADR exists to close. No schema or
protocol changes are involved, so the reversal is mechanical; the only loss is
the honest empty state.

## 7. Mandatory challenge questions

1. **Light:** if the IPC list returns an empty array on a fresh install, what does
   the sidebar show? — The single project the main process created for the
   discovered workspace root, or an explicit empty state if even that is absent.
2. **Light:** what does the composer show before `RUNTIME_GET_STATE` answers? —
   No model name. Not a placeholder model. A disabled selector with an
   "unavailable" label is acceptable; a name is not.
3. **Light:** who writes `desktop-projects.json` after this change? — Only the
   main process, and only for real add/delete/first-run-root operations.
4. **Extreme:** a gateway answers with `model: null` but effort `high`. What is
   shown? — `null` model, `high` effort. Each field is independent; a partial
   snapshot is not a reason to fall back to a full default.
5. **Extreme:** the renderer reads the project list twice and the second read
   fails. Does the first list stay? — Yes, with the failure reported; a read
   failure does not clear state that a previous successful read proved.
6. **Extreme:** two windows run the same build and one adds a project. Does the
   other window see it on its next read? — Yes, because the list is re-read from
   the file on every list call, which is what the bridge already does.
7. **Boundary:** an agent names `Claude-3.7-Sonnet` but the catalogue does not
   contain it. — No selection is invented; the composer keeps its current model
   and the agent card shows the preference as text.
8. **Boundary:** `activeWorkspace` is `null` and the user presses "New terminal".
   — The terminal asks for a workspace instead of opening in a guessed directory.
9. **Boundary:** the persisted file contains an entry whose path no longer
   exists. — It is listed (the operator put it there) and any action that needs
   the directory fails with the real error.
10. **What would make this dishonest?** — Reintroducing a fallback that fires when
    a read fails, or rendering `null` as `0`/`''`/`Unknown`-with-a-number.

## 8. Verification plan

- Unit tests for the project mapping (record → `WorkspaceProject`), for the
  first-run single project, and for `null` handling of model/effort/permission.
- A component test per consumer that renders its unknown branch (rail, statusbar,
  composer, changes, files, terminal, empty session, titlebar).
- The existing desktop suite must stay green; the budget is one heavy process at
  a time under a 1 GiB heap cap.
- Not claimed until executed: production build, lint, and a live run against a
  gateway. They remain unexecuted and are reported as such.

## 9. Implementation record

- `src/core/session/ProjectCatalog.ts` (new): pure boundary mapper. Rejects
  records without a non-empty id/name, an absolute path, or a finite
  `createdAt`; deduplicates by normalised path.
- `src/core/session/SessionBus.ts`: `INITIAL_PROJECTS`, `INITIAL_BOTS`,
  `INITIAL_BOT_GROUPS`, the six `?? INITIAL_BOTS` fallbacks, the seeded runtime
  stores and `syncModelForBot` are gone. `loadProjects()` reads
  `WORKSPACE_LIST_PROJECTS`; a non-array answer is treated as no answer and
  leaves the list on screen, while an empty array clears it. Add/delete go
  through the host first and then re-read the list; the active workspace is
  resolved against the loaded list and can be `null`.
- `electron/bridge/SystemBridge.ts`: a fresh profile gets the single
  discovered root and does not persist it; an existing file that parses to an
  empty array stays empty; the two seed ids are dropped on read by id.
  The id filter is `electron/bridge/ProjectRecords.ts`, a pure module, so the
  rule is testable without loading Electron.
- `resolved` consumers: `TwoLineComposer`, `Statusbar`, `Titlebar`,
  `ManagedDomainPanels`, `TerminalPane`, `FilesPane`, `ChangesPane`,
  `EmptySessionView`, `SettingsModal`, `SidebarRail`, `SurfaceActionExecutor`.
  Unknown model/effort/permission render as the catalogue's `common.unknown`
  instead of a named default.
- `BotCreatorView`: the five-name model list is replaced by
  `$allAvailableModels`; no preset writes a model it cannot prove.
- **Remaining, not done in this slice:** `src/core/studio/StudioStore.ts:165`
  seeds four editor tabs with invented `index.html`, `README.md`, `styles.css`
  and `app.js` content. It is a separate surface and needs its own decision
  about what Studio opens before any file exists.

## 10. Verification executed (2026-11-30)

One process at a time, `NODE_OPTIONS=--max-old-space-size=1024`:

| Check | Result |
| --- | --- |
| `tests/project-catalog.test.ts` | 11/11, exit 0 |
| `tests/project-records.test.ts` (seed-id migration) | 4/4, exit 0 |
| `statusbar`, `settings-composer-localization`, `settings-runtime-transactions`, `bot-session-localization`, `f2-pty-pool-host-consumers`, `r5-workspace-rail` + project-catalog | 7 files / 36 tests, exit 0 |
| `tsc -p tsconfig.json --noEmit` | exit 0 |
| `tsc -p tsconfig.electron.json --noEmit` | exit 0 |
| Full desktop suite | **76 files / 558 tests, exit 0** (568.79 s, one fork, no file parallelism) |
| `tsc -p tsconfig.electron.json --noEmit` after the migration | exit 0 |
| Core suite | 9 files / 132 tests, exit 0 |
| UI suite | 33 files / 402 tests, exit 0 |
| Twelve repository guards (`phase-scope`, secret, import integrity, supply chain, DDD, platform, agnostic, env, UI design ×2, tokens, i18n) | all exit 0; i18n literals fell from 179 to 173 |

The full desktop suite ran on the 16-file tree. The final amendment extracts
the id filter into `ProjectRecords.ts`, adds its test and moves a comment; the
four affected files are covered by `project-records.test.ts` (4/4) and both
`tsc` runs above, not by a second full-suite execution.

Not covered by these tests:

- the `SystemBridge` first-run path (creating the single root record and not
  persisting it). It needs a real Electron host and a temporary `~/.zavorth`.
  The id filter that touches existing files is covered by
  `project-records.test.ts`, because it was extracted into a pure module.
- the `BotCreatorView` select. It is covered by `tsc` and by the provider store
  contract, not by a rendering assertion.

Not executed and therefore not claimed: production build (`build-electron.mjs`
+ `vite build`), lint, and a visual run against a live gateway.

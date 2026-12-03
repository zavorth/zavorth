# Complete Cockpit and Legacy Desktop Migration

Status: active. This is the governing inventory and execution plan for migrating the complete Cockpit and legacy desktop capabilities into the new Zavorth desktop. F2 is one slice of this work; F3 and F4 remain in scope.

## Non-negotiable product directive

- Migrate behavior and presentation without feature loss.
- The legacy Codex implementation created by the operator must be copied in full, including its state, styling, assets, native integration, and backend dependencies.
- Dynamic Island, the global-shortcut invocation experience, and other legacy-authored features must be transferred from their original implementations. A behavior-only or visually approximate clean-room recreation is not an acceptable substitute for these features.
- Confirmed inferior recreations in the new desktop must be removed surgically after their inbound dependencies are mapped and a path-specific safety backup exists. The authoritative legacy and Cockpit sources must not be deleted during migration.
- A rendered control, local persistence write, test double, structural check, screenshot, or translated label is not proof of migrated behavior.
- Each feature requires current Electron evidence against an authoritative Gateway before native acceptance. Legacy and Cockpit retirement is a separate final gate, not an assumption made during implementation.

## Source authority

| Source | Role |
| --- | --- |
| `apps/zavorth-desktop-legacy/src/app/codex/` | Authoritative Codex product implementation |
| `apps/zavorth-desktop-legacy/src/` | Authoritative legacy renderer behavior, state, styling, and assets |
| `apps/zavorth-desktop-legacy/electron/` | Authoritative legacy native windows, shortcuts, and operating-system integration |
| `apps/zavorth-cockpit/ui/` | Cockpit dashboard routes and interaction implementations |
| `apps/zavorth-cockpit/src/` | Cockpit runtime and backend capabilities requiring functional migration or a proven canonical successor |
| `apps/zavorth-cockpit/apps/`, `extensions/`, `packages/` | Cockpit sub-applications, extensions, and package dependencies |
| `docs/migration/cockpit-inventory.md` | Initial raw Cockpit inventory; classification is still required |
| `docs/migration/promotion-parity-debt.md` | Existing package-promotion coupling and exit debt |
| `.slim/deepwork/f2-native-parity-completion/` | F2 evidence and remaining debt only; not a complete migration inventory |

The often-cited `Plans/Zavorth` path does not exist in this checkout. The available F0–F4 configuration and F2 documents define phases and local evidence, but they are not a complete feature-by-feature migration inventory. This document and its linked matrices fill that gap from the actual sources.

## Classification rules

Every feature receives exactly one current implementation classification:

- **Faithful transfer**: original implementation and all required dependencies were transferred; remaining acceptance evidence is recorded separately.
- **Functional successor**: a different implementation exists and behavior parity has been demonstrated; this label is not used for features explicitly requiring literal source transfer.
- **Partial or inferior recreation**: some structure or behavior exists, but source, visual, native, backend, or interaction parity is missing.
- **Missing**: no production successor exists.
- **Backend successor required**: the capability does not need a one-to-one desktop page, but its canonical backend behavior must still exist and be proven before Cockpit retirement.

A file existing on both sides is not sufficient evidence for any classification.

## Evidence ladder

1. **Source evidence**: exact origin and destination files, dependency map, and hashes for files required to be literal transfers.
2. **Renderer and IPC evidence**: focused behavioral tests against production wiring, including failure and stale-response paths.
3. **Repository evidence**: applicable typecheck, lint, unit/integration suites, localization, token, DDD, and provenance gates.
4. **Native evidence**: current reproducible Electron scenarios using real native windows and operating-system shortcuts against an authoritative Gateway.
5. **Acceptance**: the feature matrix cites the evidence and names any remaining limitation. Green renderer tests alone never establish native or full migration completion.

## Execution order

### Track A — Legacy-authored features requiring faithful transfer

| Feature | Current state | Next required action |
| --- | --- | --- |
| Codex | Legacy source located; new-desktop transfer and dependency audit in progress | Inventory and copy the complete implementation and dependencies; integrate its real route and backend path |
| Dynamic Island | Original and new implementations under comparison | Replace confirmed recreation with the original renderer, motion, geometry, state, styling, and native window behavior |
| Global-shortcut invocation experience | Original native shortcut and animation under comparison | Identify the original feature from code and transfer its complete shortcut-to-animation-to-delivery lifecycle |
| Other legacy-only surfaces | Inventory in progress | Compare each original with the new desktop and apply the same source/dependency classification |

### Track B — Complete remaining legacy desktop parity

Complete the existing F2 Settings and native-parity debt without treating it as the whole migration. Continue through F3/F4 and every additional legacy-only capability discovered by the inventory. Settings fields must have real consumers, and native capabilities must have typed IPC and structured failures.

### Track C — Complete Cockpit migration

Classify every Cockpit dashboard route, UI domain, extension, package, and unique backend cluster. Preserve unique mature behavior such as rewind, update-all, devices/pairing, cron, secrets, Meeting Bot, and workboard unless a proven canonical successor already exists. Resolve the package-promotion debt before any Cockpit sunset.

### Track D — Native acceptance and source retirement

Run the current Electron acceptance matrix with an authoritative Gateway. Only after all feature rows are accepted may a separate, explicitly reviewed change retire or remove old sources. No such retirement is authorized by this plan during feature transfer.

## Immediate implementation gate

The current step is the Codex and native-surface source/dependency audit. Implementation begins from the original files, not from further patches to the recreated Island, Quick Entry, Wake Indicator, or related surfaces. Any confirmed recreation removal will be isolated to named new-desktop files, with references updated in the same migration slice and unrelated dirty work preserved.

## Execution Status (F3 / F4 Parity Ledger)

1. **Faithful Codex Transfer (`apps/zavorth-desktop/src/app/codex/`)**: Complete. Ported legacy UI, MNEMOS grounded state (`src/store/codex.ts`, `src/store/studio.ts`), token-aligned styling (`codex.css`), sidebar shelf integration (`UnifiedSidebar.tsx`, `WorkspaceShell.tsx`, `SurfaceBus.ts`), and 37-locale keys (`codex.*`).
2. **Faithful Dynamic Island & Global-Shortcut Spotlight (`apps/zavorth-desktop/src/app/island/` & `electron/surfaces/`)**: Complete. Ported `ZavorthDockController`, `DockViewRegistry` (18 views), `AegisOrbBot`, `SpringPhysics`, `ParticleCanvasRenderer`, `WebAudioFeedbackAdapter`, native `island-{geometry,hotkeys,ipc,window-controller}.ts`, and standalone Quick Entry Spotlight window (`SurfaceWindowManager.toggleQuickEntryWindow`) without dragging `mainWindow` to foreground. Backed up superseded surface files to session scratch.
3. **Remaining Legacy-Only & Cockpit Unique Capabilities**:
   - **Agnostic Provider Radar & Model Folders**: Ported to `apps/zavorth-desktop/electron/bridge/ProviderRadarBridge.ts` + `IpcContracts.ts` + `ProviderRadarAndFoldersSection` in `CockpitOpsSection.tsx` with SSRF URL validation and atomic JSON persistence.
   - **Cockpit Unique Domain Parity**: Implemented `controlSocketCockpitManage.ts` (`session.rewind`, `session.branches.{list,switch}`, `board.{get,update,action}`, `device.pair.*`, `device.token.*`, `update.{status,check,run}`, `meeting.{status,setup,sessions.list,join,leave}` with token redaction and SSRF protection), client contracts in `@zavorth/gateway-client-core`, `GatewayRpcRouter.ts`, `DomainRuntimeConsumers.ts`, and `CockpitOpsSection.tsx`. Meeting production composition uses four canonical Plugin OS adapters and the shared agent runtime, not Cockpit; transcribe captions, opt-in OpenAI agent/bidi participation, isolated browser audio, and guided setup are documented in `docs/migration/meeting-plugin-os.md`. External account/media/Meeting acceptance remains a separate gate.
   - **Legacy & Cockpit Retention**: Both `apps/zavorth-desktop-legacy/` and `apps/zavorth-cockpit/` remain preserved intact in the repository for independent audit until final operator sign-off.
4. **Native shell and surface acceptance revalidation (2026-12-03)**: Harness `o` (`C:\Users\ermys\AppData\Local\Temp\opencode\f2-native-revalidation-20261202-o.log`) is the current full live Electron pass (`node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs`, exit `0`) with FindBar, PTY pool limits, Codex, Conversations, Cockpit, restart-recovery, `islandViewCount: 18`, `quickEntrySubmitted: true`, `restartOutboxRecoveredOnce: true`, `introAutoPlaySuppressed: true`, and zero residual Electron processes. The restored shell composition brings back `Titlebar`, `Statusbar`, `FindBar`, onboarding routing, `workspace-main-content`, Quick Entry bridge/host, and `FloatingSurfacesHost`. Quick Entry submits a real prompt into canonical Gateway history. Intro Reveal auto-play is retired: first-run goes directly to onboarding, the Intro surface remains only for explicit diagnostics, and the harness forces `ZAVORTH_SKIP_INTRO=1` so no full-screen film appears during acceptance. The retirement was verified by desktop typecheck/build, focused tests, and harness `o`. `TerminalPtyBridge` owns interactive terminal IPC while `SystemBridge` owns `terminal:execute`; both share one `BackendPoolManager`. Canonical gateway error codes are preserved across the `gateway:call` invoke boundary. External Meeting acceptance, machine-wide UAC installation, packaged Desktop acceptance, native-speaker Tier-3 review, and source retirement remain open; this item is native-surface evidence, not full F3/F4 completion.
5. **Standalone packaging and CLI-only installer acceptance (2026-12-03)**: `npm run runtime:build` exits `0`, `npm run dist:freshness` exits `0` after the final rebuild, and `npm run build:dist` exits `0`; `dist-standalone/zavorth-bundle.cjs` is self-contained at `92,750,500` bytes (SHA256 `ab51d99bd95d88381e84b0f5a307c8aa4296e3b10ebf4a0cc563e6b0895d2ccb`) with zero build-path leaks, and bundle/launcher `--help`, `--version`, `help doctor`, `doctor --help`, and `doctor` all exit `0`. `release/Zavorth-Setup-2.0.0.exe` (`56,246,046` bytes, SHA256 `0c8e2f8d1ceb399070aaca5751fd2e8d40ee3a501d7bd27f19ff0ac84f25c7a2`) contains only the CLI payload (`zavorth-bundle.cjs`, `zavorth.exe`, `installer-path.ps1`), with no `apps/`, `dist-electron/`, or `index.html`. Clean-room payload acceptance reports `79` files, `resolvedVersion: "Zavorth 2.0.0"`, `3` home files, and `outsideHomeWrites: 0`; a derived non-admin user-level variant installs, reports `2.0.0`, appends/restores PATH, and removes its registry entry, shortcuts, and install directory with no leftovers. PATH mutation uses `scripts/installer-path.ps1` because NSIS `ReadRegStr` returns an empty string for PATH values above its buffer limit. The installer is CLI-only because `apps/zavorth-desktop/dist` is renderer-only with no packaged `Zavorth.exe`; machine-wide UAC installation and packaged Desktop acceptance were not executed.

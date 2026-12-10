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
5. **Standalone packaging and CLI-only installer acceptance (2026-12-03)**: `npm run runtime:build` exits `0`, `npm run dist:freshness` exits `0` after the final rebuild, and `npm run build:dist` exits `0`; `dist-standalone/zavorth-bundle.cjs` is self-contained at `92,750,500` bytes (SHA256 `ab51d99bd95d88381e84b0f5a307c8aa4296e3b10ebf4a0cc563e6b0895d2ccb`) with zero build-path leaks, and bundle/launcher `--help`, `--version`, `help doctor`, `doctor --help`, and `doctor` all exit `0`. `release/Zavorth-Setup-2.0.0.exe` (`56,246,046` bytes, SHA256 `0c8e2f8d1ceb399070aaca5751fd2e8d40ee3a501d7bd27f19ff0ac84f25c7a2`) contains only the CLI payload (`zavorth-bundle.cjs`, `zavorth.exe`, `installer-path.ps1`), with no `apps/`, `dist-electron/`, or `index.html`. Clean-room payload acceptance reports `79` files, `resolvedVersion: "Zavorth 2.0.0"`, `3` home files, and `outsideHomeWrites: 0`; a derived non-admin user-level variant installs, reports `2.0.0`, appends/restores PATH, and removes its registry entry, shortcuts, and install directory with no leftovers. PATH mutation uses `scripts/installer-path.ps1` because NSIS `ReadRegStr` returns an empty string for PATH values above its buffer limit. The installer is CLI-only because `apps/zavorth-desktop/dist` is renderer-only with no packaged `Zavorth.exe`; machine-wide UAC installation and packaged Desktop acceptance were not executed. **Superseded on 2026-12-05**: `npm run package:desktop` produced `release/Zavorth-win32-x64` (132 files, `362,661,117` bytes), `scripts/build-installer.ps1` now detects that packaged executable and defines `INCLUDE_DESKTOP_PORTABLE=1`, and the rebuilt `release/Zavorth-Setup-2.0.0.exe` is `199,250,697` bytes with SHA256 `FAE9A1A2EBD705C02E0E4B97FCEFF216AD497BCDD12BBBEF88C34B6CACD2158A`. 7-Zip lists `desktop\Zavorth Desktop.exe`, `desktop\resources\app\dist\index.html`, and `desktop\resources\app\dist-electron\main.js` inside the installer alongside `zavorth.exe` and `zavorth-bundle.cjs`; the NSIS Start Menu shortcut points at the packaged Desktop executable and the uninstaller removes `$INSTDIR\desktop`. The earlier `56,246,052`-byte CLI-only artifact and its hash are superseded. Machine-wide UAC installation remains pending because this session is not elevated.
6. **Companion voice, full locale completion, and final packaged Desktop (2026-12-05)**:
   - **Locales**: all 36 non-English locales plus `en` were filled through `scripts/zavorth-i18n-fill.ts`; the canonical catalogue has `3,121` keys. The final audit reports `missing=0`, `unresolved=0`, `duplicates=0` (`identical=7,007`, `technical=981`, `invariant=369`, `ambiguous=5,657`). `packages/zavorth-ui/tests/i18n.test.ts` and `i18n-direction.test.tsx` pass `35/35`. Invariant technical keys (`theme.skin.*`, `viewport.*`, `codex.customize.time*`, `~N min`, `starmap.depth*Hop`, spatial metadata) intentionally remain literal.
   - **Companion wiring**: `FloatingSurfacesHost` now mounts both `startQuickEntryBridge()` and `useCompanionBridge()`, so the dedicated Companion window's `companion:action` dispatch, streaming bridge, and cancel path are actually owned by the main renderer. `SystemBridge` registers `REQUEST_MICROPHONE_ACCESS` (returns `true` outside macOS and uses `systemPreferences.askForMediaAccess` on macOS).
   - **Audio format**: the recorder captures WebM/Opus, then re-encodes to 16-bit PCM WAV in `src/app/companion/companion-audio.ts` before upload. Gemini rejects raw WebM with `400 Invalid audio format "webm"; valid: wav, mp3`; a real Chromium recording converted `56,122` WebM bytes into `380,204` WAV bytes and Gemini 2.5 Flash accepted it. `companion-audio` tests pass `4/4`.
   - **Attachment bytes**: `toChatAttachments` previously dropped `uploadReceipt`, so the Gateway control socket received only metadata (`application/octet-stream`, `0 bytes`). `ChatAttachment` now carries optional `uploadId`/`uploadReceipt`; `toChatAttachments` emits both, and `toConversationAttachments` preserves the receipt. Regression coverage lives in `tests/conversation-foundation.test.ts`.
   - **Durable receipts**: a live model turn can outlast the submission lease; `SqliteConversationRepository` now rejects only a different lease owner, allowing the recorded owner to complete or defer after expiry. Persisted receipts use `serializePersistedResult`, which strips the unused Gateway session `snapshot` that pushed completion JSON past the `8,000,000`-character limit after long sessions. Focused conversation tests pass `34/34`.
   - **Build/package/installer**: final `npm run build` exits `0`; `npm run package:desktop` produces 223 files at `373,037,919` bytes; `release/Zavorth-Setup-2.0.0.exe` is `202,446,148` bytes with SHA256 `90A7D877ECEB74EE8EB736C3792B7E2C5A19C3B9D795852D36D376E2AEB48083` (supersedes the 2026-12-05 `199,250,768`-byte artifact). 7-Zip confirms `desktop\Zavorth Desktop.exe`, `desktop\resources\app\dist\index.html`, `desktop\resources\app\dist-electron\main.js`, `zavorth.exe`, and `zavorth-bundle.cjs`. The packaged renderer contains the `zavorth:companion:action` marker, `uploadReceipt`, and the snapshot-stripping serializer. Machine-wide UAC installation remains the only unexecuted packaging gate.
   - **Final voice proof and gate repairs (2026-12-10)**: the live Electron harness (`--real-provider`, Gemini 2.5 Flash, fake-audio WAV "Orange") exits `0` with `recordedMs=2599`, `sawNewResponse=true`, empty error text, zero residual Electron processes, and Gateway ledger evidence `gatewayAssistantKind=media-native-audio` with reply `Laranja.` — the recorded voice reached the connected model as native audio bytes and the answer reflects the spoken word. The native path is now end-to-end: media turns skip the side-STT pre-pass for audio, `ContentNegotiationInterceptor` keeps audio native for audio-capable models without vision, `ZavorthUniversalAdapter` propagates provider audio rejections instead of silently downgrading to text, and `CoreOrchestrator` forwards `inlineData` to `ZavorthAgentGateway` (focused test `15/15`). Gate repairs landed with this pass: root typecheck `EXIT=0` after fixing 24 errors in 3 files (missing `fs` import, canonical decision approver/execution shapes, memory-dream entry/receipt contract, channel overview fields); desktop build `EXIT=0` after fixing 14 errors in 8 files (envelope unwrap in ScheduleView, `channelId` in ThreadPanel, canonical `personal` onboarding profile, triage `failed` mapping, back affordance in the rooms wrapper); `esbuild@0.28.2` declared as a root devDependency and `build-dist` staging resolves the pnpm layout. `npm run runtime:build` exits `0`; `npm run build:dist` exits `0` with `dist-standalone/zavorth-bundle.cjs` at `94,017,544` bytes (SHA256 `72F291A5BA312EED1C9DC84E2DE6A85B08258AC3EEA9F0E8AD6FCF6C009350CE`, 72-artifact manifest, offline smoke passed). 7-Zip confirms the rebuilt installer payload carries `desktop\Zavorth Desktop.exe`, `desktop\resources\app\dist\index.html`, `desktop\resources\app\dist-electron\main.js`, `zavorth.exe`, and `zavorth-bundle.cjs`. Machine-wide UAC installation remains the only unexecuted gate.

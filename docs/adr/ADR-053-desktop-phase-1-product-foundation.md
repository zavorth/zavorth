# ADR-053: Desktop Phase 1 product foundation

- **Status:** Accepted
- **Date:** 2026-12-03
- **Author:** Zavorth architecture session
- **Scope:** Phase 1 of the desktop product plan: tray, updater, `zavorth://` deep link, single instance, global RTL, shared empty/loading/error/unavailable states, three-step onboarding and Settings reduced to six groups.
- **Related:** ADR-001 (NSIS installer), ADR-024 (native window chrome), ADR-031 (settings surface), ADR-036 (resumable unified onboarding), ADR-039 (operational unified onboarding), ADR-045 (state seeds replaced by real sources), ADR-046 (Studio is the legacy pane).

## 1. Context and problem

The new desktop is a working Electron application, but it is not yet a product a
non-technical operator can install and trust:

- It has no tray, no update check, no `zavorth://` handling and no single-instance
  lock. A second launch opens a second app, and an installer cannot hand the app a
  deep link.
- Text direction is applied only while the onboarding surface is mounted. Outside
  it, `<html>` has no `dir`, so Arabic, Hebrew and Farsi render left-to-right.
- The shared `EmptyState`, `ErrorState`, `Skeleton`, `Loader` and `TruthValue`
  primitives exist in `@zavorth/ui` but are not used by the desktop.
- Onboarding is a complete seven-step journey. The product requires a three-step
  first run that reaches a real first message in under three minutes.
- Settings exposes 21 rail entries built from four parallel registries. The product
  requires six groups without losing any panel or deep link.
- The tree is dirty and another lane is editing composer, quick-entry and IPC
  contracts. The foundation must be added without rewriting those files.

The phase must add product capability without inventing availability. An update
check that cannot reach a feed is `unavailable`, not "up to date"; an onboarding
step that was deferred is recorded as deferred, not marked done.

## 2. Decisions

### 2.1 Electron lifecycle lives in dedicated main-process modules

`electron/main.ts` is a 444-line entry point that currently owns window creation
and app events. It is also a file the concurrent lane has touched. Phase 1 adds a
new `electron/app-lifecycle.ts` that owns the single-instance lock, protocol
registration, `open-url`, `second-instance` and argv extraction, plus a pure
`electron/deep-link.ts` parser. Tray and updater live in their own modules. The
entry point gains exactly one import and one `installAppLifecycle(...)` call.

**Alternatives considered**

1. **Grow `main.ts` inline.** Rejected: it makes OS lifecycle untestable, increases
   merge conflict with the active lane and keeps four unrelated concerns in one
   file.
2. **Do the work in the preload or renderer.** Rejected: `app`, `Tray`,
   `requestSingleInstanceLock` and protocol registration exist only in the main
   process.
3. **Create a second Electron entry point.** Rejected: it doubles the build,
   packaging and test surface for no capability.

**Consequences**

- Positive: pure parser and lifecycle installer are unit-testable without booting
  Electron; the entry-point diff stays small.
- Negative: one more module to register in the esbuild entry list.
- **Reversal cost:** low. Delete the modules and the single call; the app returns to
  its current behaviour.

### 2.2 Tray is a native menu with a real icon, not a renderer surface

A native `Tray` is created after `app.whenReady()` with a menu: Open Zavorth,
Settings, Check for updates, Quit. The icon is the existing Zavorth asset copied
from `apps/zavorth-desktop-legacy/assets/` into
`apps/zavorth-desktop/assets/`; the resolver fails soft when the file is missing or
undecodable, logging the reason and continuing without a tray instead of crashing
the main process.

**Alternatives considered**

1. **No tray in Phase 1.** Rejected: it is explicitly in scope and it is the
   expected behaviour of a desktop assistant.
2. **Draw the tray in the renderer.** Rejected: Electron exposes no such API.
3. **Duplicate the icon as a new asset.** Rejected: the repository already ships a
   product icon; copying it into the app is reuse, not a new identity.

**Consequences**

- Positive: close-to-tray and quick access work on Windows, macOS and Linux.
- Negative: tray behaviour differs per platform; the menu must stay small.
- **Reversal cost:** low. Remove the tray module and its call.

### 2.3 Updater checks a real feed and reports honest states; silent apply is deferred

Phase 1 implements a passive update check against the GitHub Releases API of
`zavorth/zavorth`, reusing the proven pure logic of the legacy updater (release
payload parsing, semver comparison, asset selection, success/failure TTL). The
check runs in the main process with an injectable `fetch`, returns
`up-to-date | available | unavailable | error`, and never reports a version it did
not read. The About panel already renders exactly these states.

"Available" offers the real release download URL. In-place download and silent
apply are **not** implemented in Phase 1 because the repository publishes no signed
desktop release feed (`latest.yml` + signed NSIS artifacts). Wiring
`electron-updater` against a feed that does not exist would produce a permanent
error or, worse, a fabricated "up to date".

**Alternatives considered**

1. **Adopt `electron-updater` + `electron-builder` now.** Rejected for this phase:
   it requires a signed release pipeline and published metadata that do not exist;
   it would also replace the current packaging in the same phase that adds the
   tray, deep link and lifecycle. The About/update contract is adapter-shaped, so
   this remains a later swap.
2. **Keep the status stub.** Rejected: `supported: Boolean(app.isPackaged)` is not
   an update check and tells the operator nothing.
3. **Run `git fetch` against the repository.** Rejected: the app is installed, not
   a checkout, and the legacy ADR already documents GitHub API rate-limit damage
   from per-client git polling.

**Consequences**

- Positive: every update state is real; the check is testable with a fake fetch;
  no new dependency.
- Negative: the operator downloads the release manually. Automatic background
  install remains a known gap, recorded here and in the plan.
- **Reversal cost:** low to medium. The renderer contract does not change when a
  real feed and `electron-updater` arrive; only the main-process adapter changes.

**Proactive notice (added after the initial decision).** The passive check now
also reaches the operator without a Settings visit: `UpdateNoticeHost` runs the
same check once, five seconds after startup, and renders `UpdateNoticeCard` only
when the state is `available`. The card shows the version, offers the release
page as the download action, and dismisses per exact version in
`localStorage` (`zavorth.desktop.update.dismissedVersion`), so the same release
asks once while a newer one still speaks. It is mounted only on the workspace
surface, opens only `https:` release URLs externally, and never downloads or
installs anything.

**Alternatives considered**

1. **Keep the notice inside About only.** Rejected: the operator would have to
   go looking for a fact the app already knows.
2. **Show on every surface.** Rejected: it would compete with onboarding and
   Settings, where the operator is already doing the task.
3. **Download or install automatically.** Rejected: the product decision is
   manual update, and no signed feed exists to make it safe.

**Consequences**

- Positive: the update is announced with real data, one check, no polling, and
  behaviour is covered by injected-check tests.
- Negative: the card shares the bottom-inline-end corner with Sonner toasts;
  development builds honestly report `unavailable`, so the card is exercised by
  tests rather than by the dev runtime.
- **Reversal cost:** low. Remove the host mount, the card and its stylesheet.

### 2.4 `zavorth://` is parsed in the main process and routed through existing surfaces

The production scheme is `zavorth`; development uses `zavorth-dev`. Registration
uses `app.setAsDefaultProtocolClient` with the `process.defaultApp` entry argument.
A pure parser turns an argv list or URL into `{ kind, name, params }`, rejecting
unknown kinds and unsafe paths. The main process queues links until the renderer
signals `zavorth:deep-link-ready`, then emits `zavorth:deep-link`; the renderer
routes the target through the existing `SurfaceBus` and settings link readers
instead of inventing a second router.

**Alternatives considered**

1. **Register the protocol only in the installer.** Rejected as the only mechanism:
   development and portable builds must be able to test the link.
2. **Open the link in the system browser.** Rejected: it leaves the app.
3. **Build a new renderer router.** Rejected: `SurfaceBus` already owns surface
   navigation and deep-link parsing.

**Consequences**

- Positive: installer, second launch and cold start share one parser; unsafe paths
  are rejected before they reach React.
- Negative: protocol registration is best-effort on Linux and depends on the
  installer declaring the scheme.
- **Reversal cost:** low. Unregister the protocol and remove the channels.

### 2.5 A second launch exits; the primary instance focuses and handles the link

`app.requestSingleInstanceLock()` runs before window creation. The losing instance
calls `app.exit(0)` rather than `app.quit()`: the legacy implementation documents
that a quitting secondary instance can terminate the primary's live backend.
`second-instance` restores/focuses the main window and dispatches any deep link.

**Alternatives considered**

1. **No lock.** Rejected: duplicate trays, duplicate backends and split state.
2. **`app.quit()` in the loser.** Rejected: legacy evidence of backend termination.
3. **Kill the older instance and let the newer one win.** Rejected: it discards the
   operator's live work.

**Consequences**

- Positive: one app, one tray, one backend.
- Negative: a deliberate second launch is silent apart from the focused window.
- **Reversal cost:** low.

### 2.6 Direction is published once by the i18n provider

`@zavorth/ui` already owns the only locale registry with direction metadata
(`ar`, `he`, `fa` are RTL). Phase 1:

- derives `RTL_LOCALES` from `LOCALE_DESCRIPTORS` instead of hand-writing a second
  list;
- writes `document.documentElement.dir` and `lang` from one effect inside
  `I18nProvider`, so every window that mounts the provider follows the live locale;
- exposes `useDirection()` for components that genuinely need it;
- removes the onboarding-only `documentElement` effect and re-exports the shared
  RTL set from `onboardingI18n.ts` instead of recomputing it;
- converts the highest-impact physical CSS in clean files to logical properties and
  adds a small `[dir='rtl']` block in `base.css` for genuinely physical details;
- extends the sans font stack with Arabic/Hebrew-capable system fallbacks.

Icon mirroring is **not** included in Phase 1. The eight manual `rotate-180` calls
in onboarding remain; a shared mirroring helper is a later, cosmetic change.

**Alternatives considered**

1. **Set `dir` in `WorkspaceShell`.** Rejected: the shell is hot, and dedicated
   windows would still be LTR.
2. **CSS-only mirroring.** Rejected: without a `dir` attribute, physical properties
   and `rtl:` variants cannot switch.
3. **Per-component `dir` attributes.** Rejected: it is the duplication that caused
   the current onboarding-only behaviour.

**Consequences**

- Positive: one writer, all provider-mounted windows, no new dependency, no
  Tailwind config (v4 already supports logical utilities).
- Negative: converted and unconverted CSS will coexist until the remaining physical
  properties are migrated; dedicated windows that hardcode `locale="en"` stay LTR.
- **Reversal cost:** low. The provider effect is a few lines.

### 2.7 Shared state primitives are reused, not rebuilt

`EmptyState`, `ErrorState`, `Skeleton`, `Loader`, `FailureCard` and `TruthValue`
already exist and are exported. Phase 1 imports them into the new surfaces and the
onboarding states, adds the missing primitive tests, and does not create a desktop
copy. `TruthValue` remains the only representation of `live | cached |
needs-setup | unavailable | error`.

**Alternatives considered**

1. **Build desktop-specific states.** Rejected: a second visual language for the
   same five states.
2. **Keep ad-hoc markup.** Rejected: it is why the desktop currently has no
   consistent unavailable state.

**Consequences**

- Positive: one state language across hosts; no new files.
- Negative: `EmptyState`/`ErrorState` have a deliberately narrow API (no
  `className`, actions via `children`); callers must adapt.
- **Reversal cost:** low.

### 2.8 Onboarding keeps one backend and gains a three-step quick journey

The default first run is a `quick` variant of the existing `OnboardingSurface` over
the same `useUnifiedOnboarding` hook and `/api/onboarding/unified` contract. No
second progress store, no client-side completion flag.

1. **Connect your AI.** The journey starts automatically. Detected local providers
   (Ollama/LM Studio) are shown first, cloud providers next, and the existing
   provider test proves the connection. Skipping is allowed and explains what is
   lost.
2. **What should we call you.** A compact identity form collects the assistant
   name, how the operator wants to be addressed and the preferred tone, then applies
   the existing personalization step. Profile, security and channels are deferred
   through the existing `defer_step` action and the surface states that they can be
   finished later in Settings.
3. **First mission.** Three suggested missions from the real catalog plus "just say
   hi", which closes onboarding and leaves the operator in the composer.

The full seven-step journey stays available as an explicit advanced path from the
quick surface, so no existing capability or test is deleted. Existing step
components are reused; only the identity step is new.

**Alternatives considered**

1. **A new quick-onboarding surface and store.** Rejected: a second answer to the
   same progress question.
2. **Keep seven steps.** Rejected: it contradicts the three-step acceptance and the
   three-minute target.
3. **Auto-select profile, security and channels.** Rejected: those are real
   decisions with posture consequences; deferring records intent honestly.

**Consequences**

- Positive: first run reaches a real message quickly; the backend remains the only
  source of progress.
- Negative: a deferred journey is reported as `attention`, not `ready`; the quick
  surface must explain that without alarming the operator.
- **Reversal cost:** low. The quick variant is additive; the default can return to
  `full`.

### 2.9 Settings keeps every panel but exposes six groups

The six groups follow the product plan:

| Group | Sections |
| --- | --- |
| General | general |
| Appearance | appearance |
| Models & Providers | providers, model, usage |
| Connections | gateway, connections, voice, browser, notifications |
| Privacy & Security | safety, vault, memory, sessions |
| Advanced | advanced, instructions, chat, workspace, artifacts, shortcuts, haptics |

About stays a separated footer entry and is not counted as a group. General and
Appearance remain the shared panels; the other four groups render a sub-tab strip
over the existing panels. Every existing panel id remains a valid deep link:
`displayTab` maps a member id to its group, the group renders the selected section,
and the selection is restored from the existing `settingsTabStore`. Member panels
stay registered as hidden `SettingsExtraTab` entries so search still indexes them;
the rail hides them but a search result can still select them.

**Alternatives considered**

1. **Delete panels to reach six.** Rejected: capability loss and broken deep links.
2. **Rewrite the shared registry into a nested tree.** Rejected: large blast radius
   across hosts for a desktop information-architecture change.
3. **Build a second settings surface.** Rejected: it duplicates ADR-031.

**Consequences**

- Positive: six rail entries, every panel preserved, search and deep links keep
  working.
- Negative: four parallel registries still exist and must be updated together; the
  ADR records that consolidation is later work.
- **Reversal cost:** medium-low. The group map and wrappers can be removed while the
  panels stay untouched.

## 3. Mandatory challenge questions

### A. Purpose and necessity

1. **What real problem does this solve?** The app is installable but not operable:
   it cannot stay in the tray, receive a link, survive a second launch, render RTL
   outside onboarding, or onboard a non-technical operator in three minutes.
2. **Is the requirement accepted without question?** No. The updater requirement is
   narrowed to a real check plus manual download because no signed feed exists.
   Icon mirroring and full CSS logical-property migration are explicitly deferred
   rather than half-built.
3. **Is the complexity premature?** No for tray/deep link/single instance: they are
   OS-level facts of a desktop product. Yes for a second onboarding store or a new
   settings surface, which is why neither is built.

### B. Use cases, light to extreme

4. **Lightest case:** one operator launches the installed app, the journey starts,
   connects one cloud provider, enters a name, sends "hi". Three screens, one
   network call, no Settings visit.
5. **Everyday case:** the app sits in the tray, a `zavorth://settings/models` link
   opens the right group, the locale is Arabic and the whole shell is RTL, the
   update check says "up to date" only after reading a real release.
6. **Extreme case:** a corrupted tray icon, an offline update check, a malformed
   deep link and a second launch at the same time. The tray is skipped with a log,
   the update state is `error`/`unavailable`, the link is rejected, and the second
   instance exits while the primary focuses.
7. **10x/100x load:** the update check is cached (24h success, 1h failure) and runs
   in the main process; deep links are a single IPC event. No polling loop is added.
   The onboarding catalog is fetched once per surface mount, as today.
8. **Critical dependency unavailable for 5 minutes/hours/days:** the gateway being
   down leaves onboarding in an explicit error/retry state; the update API being
   down leaves `error`, never "up to date"; the tray is independent of the gateway.
9. **Malformed, empty, giant or hostile input:** deep links are length-bounded and
   allowlisted; unknown kinds and `..` paths are rejected; onboarding input is
   validated by the existing backend; the updater parses only known fields and
   returns `null` on shape surprises.
10. **Concurrent modification:** the single-instance lock serializes app launches;
    onboarding actions carry `actionId` and `expectedRevision` and the backend
    rejects conflicts with 409; settings writes stay in the existing scoped store.

### C. Coupling and swapping components

11. **Concrete dependencies:** Electron APIs in `app-lifecycle.ts`, `tray.ts` and
    the updater adapter; GitHub Releases as the update source; the existing gateway
    for onboarding.
12. **Interfaces exposed:** `installAppLifecycle(app, options)`, a pure
    `parseDeepLink`, an `UpdateChecker` with injectable `fetch`, and the existing
    `useUnifiedOnboarding` actions.
13. **If X becomes Y:** replacing GitHub Releases with an electron-updater feed
    changes only the main-process adapter; replacing the provider catalog changes
    only the backend contract; replacing the tray icon changes one asset.
14. **Single point of failure:** the main process is inherent to Electron. The new
    modules fail soft (tray skipped, update error state, link rejected) instead of
    taking the window down.

### D. Simplicity for the operator

15. **What the operator sees:** three onboarding screens, six Settings groups, a
    tray menu with four items, and an About panel that says what it actually knows.
16. **Is configuration direct?** Yes: no gateway URL, port, endpoint, profile id or
    JSON is required in the quick path. Detected providers are offered; the rest is
    deferred with a plain sentence.
17. **Would a non-technical person understand?** The quick path asks "Connect your
    AI", "What should we call you" and "Pick a first mission". The consequences are
    one sentence each; no internal identifier is shown.

### E. Honesty and limitations

18. **Real limitations:** no silent in-place update; no signed desktop feed; icon
    mirroring absent; some physical CSS still does not mirror; dedicated windows
    that hardcode English stay LTR; four Settings registries remain; the full
    seven-step journey is still the fallback for advanced setup.
19. **Nothing is omitted here:** the update gap and the RTL CSS gap are stated in
    the decisions and repeated in the final report.
20. **Maintenance cost:** 6 months — low, the modules are small and tested; 12
    months — medium, the Settings registries should be consolidated and the updater
    adapter replaced when a feed exists; 24 months — the tray/deep-link code is
    stable Electron API, while the update source will likely have changed once.

## 4. Milestones and verification

| Milestone | Deliverable | Verification |
| --- | --- | --- |
| M1 Electron foundation | `app-lifecycle`, `deep-link`, `tray`, updater check, assets, one main seam | pure parser/check unit tests; electron typecheck |
| M2 Global RTL | provider effect, `RTL_LOCALES`, `useDirection`, onboarding de-duplication, logical CSS, font fallbacks | new provider-direction test; `fa` assertion; onboarding RTL test |
| M3 Shared states | primitives imported by new surfaces and onboarding; missing primitive tests | `@zavorth/ui` state tests |
| M4 Three-step onboarding | quick variant, identity step, deferrals, first mission, "say hi" | new quick-journey test; existing full-journey test still green |
| M5 Six Settings groups | group map, hidden member tabs, group panels, deep-link mapping, search | settings tests for groups and deep links |
| M6 Verification | renderer + electron typecheck, truth gate, targeted tests, full desktop and UI suites | report the two external composer failures honestly |

All work stays uncommitted in the existing dirty tree. No composer, quick-entry or
`IpcContracts.ts` rewrite is performed.

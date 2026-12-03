# ADR-052: Governed Meeting configuration on the canonical shared runtime

- **Status:** Accepted in source; internal gates green, external Meeting acceptance and Tier-3 translation review pending
- **Date:** 2026-12-02
- **Author:** Zavorth engineering
- **Scope:** Meeting configuration, Meeting browser ownership, agent tools, Plugin OS browser capability

## Context

Meeting already runs through the canonical Plugin OS Meeting adapters and one workspace-owned `CanonicalMeetingBrowserRuntime`, but its provider selection, participation mode, and voice/STT/TTS identifiers lived only in plugin defaults or ad-hoc configuration. The agent could invoke Meeting actions but could not configure them through the governed `system_config` path. Credentials risked being duplicated into a Meeting-specific screen, and the browser runtime decision in ADR-051 required Meeting to stop owning a second launcher.

Two constraints shape the solution:

1. Meeting must remain provider-agnostic. Voice, transcription, TTS, and realtime selection are provider identifiers resolved through Adapter Fabric or Plugin OS bindings; they are not provider-specific credentials.
2. Meeting profile directories already contain operator logins. Migrating to the shared runtime must preserve those directories, keep active meetings alive under memory pressure, and avoid introducing a second Meeting runtime or a second browser owner.

## Decision

### 1. Meeting is a governed `system_config` subsystem

`MeetingConfigSubsystem` is registered as `meeting` with `critical` sensitivity. It stores only:

- provider id and default mode;
- `voiceProvider`, `transcriptionProvider`, `ttsProvider`, and `toolPolicy`;
- guest name, auto-join, headless, profile directory, navigation and join timeouts.

Credentials remain in the `providers` subsystem. The schema is strict and versioned; unknown fields, unknown providers, malformed modes, and invalid timeouts fail validation. Persistence is atomic through a temporary file and rename. `registerDefaultSubsystems` seeds the canonical catalog into the process-wide bootstrap registry, so the production `system_config` tool actually exposes `meeting` and `browser` instead of only dynamically registered subsystems.

### 2. Governance and runtime stay synchronized

Applying a change persists first, then reconfigures the shared Meeting runtime. If runtime reconfiguration fails, both the persisted state and the in-memory subsystem state roll back. Removing a provider, or restoring a snapshot that omits it, clears the runtime override (`{}`) so a stale selection cannot survive governance. A failed restore rolls persistence back to the previous state.

### 3. Meeting uses the shared browser runtime directly

`SharedRuntimeMeetingBrowserDriver` implements the existing `MeetingBrowserDriver` contract on top of `BrowserRuntimeService`:

- the governed Meeting profile directory is passed explicitly, so existing logins survive;
- the locale is pinned for provider detection;
- the live Meeting session is pinned against capacity, idle, and memory-pressure eviction;
- the pin is released when the last page closes, and the session is released when the context closes;
- profile/session keys hash the absolute profile directory, preventing equal basenames in different workspaces from sharing a session;
- a provider-specific `executablePath` is honored only when it matches the shared runtime executable, and otherwise fails closed in both `openPersistentContext` and `probe`, with a message that points to the governed `browser` subsystem;
- the shared launcher owns the Meeting autoplay flag, so audio behavior does not depend on which consumer opened the session.

A live session also owns its launch mode. `BrowserRuntimeService.ensure` rejects an attempt to change the launch mode without releasing the session first, and `ZavorthBrowserAutomationTool` releases and retries once when the operator toggles headless/headed, instead of silently ignoring the request.

Consumers that cache a page from the shared runtime (`AutomaticBrowserTool`, `PlaywrightActionTool`) detect pages closed by idle or memory-pressure eviction, discard the stale lease, and create a fresh session instead of remaining pinned to a dead page. `BrowserConfigSubsystem` persists configuration first and rolls persistence and runtime back together when the runtime rejects it, matching the Meeting subsystem's rollback discipline.

No second Meeting runtime is created. `PluginMeetingAdapterHost` keeps one workspace-owned `CanonicalMeetingBrowserRuntime` and injects the shared driver.

### 4. Chat-first agent surfaces separate operations from configuration

- `meeting` (`MeetingControlTool`) exposes `list`, `setup`, `join`, `status`, `transcript`, and `leave`. Missing modes default to the governed value.
- `browser_runtime` (`BrowserRuntimeTool`) exposes `status`, `list`, `ensure`, `release`, and `release_idle`. It is lazy and never provisions; provisioning and configuration stay in `system_config` subsystem `browser` under approval.
- `system_config` remains the configuration path. No Meeting credential screen is introduced.
- The gateway `meeting.setup` schema and the Desktop setup panel no longer hardcode `agent`; an omitted mode reaches the plugin adapter, which resolves the governed provider mode and falls back to `agent` only when none is configured.

### 5. Plugin OS exposes the shared runtime as a browser provider

`browser` is a first-class specialized binding kind. Wire plans carry `browserProviderIds` and bootstrap snapshots carry `browserProvidersRegistered`. The first-party `browser-playwright` plugin registers `browser.runtime` and the specialized `shared-runtime` provider. Its runtime bridge (`browser-runtime-host.cjs`) resolves the host singleton lazily, so plugin discovery never constructs a runtime or touches a browser configuration.

## Consequences

- Meeting voice/provider setup lives beside other provider configuration, not in a Meeting-specific credential flow.
- Existing Meeting profile directories keep working, and an active meeting cannot be evicted by another browser consumer.
- The agent can diagnose and operate Meeting and the browser runtime through chat; installation, repair, and configuration still require approval in balanced posture.
- Removing or restoring governance cannot leave a stale runtime selection.
- Consumers that still own browser paths (CDP supervisor, sidecar, Desktop surfaces) must either migrate to the shared runtime or document explicit isolation semantics before an “all consumers migrated” claim.
- P3 execution evidence now exists for the focused scope: `28` Jest suites and `257` tests passed sequentially (`--runInBand --forceExit`, 1024 MB heap), covering Meeting configuration/subsystem/tools/transport, browser resolution/eviction/service/config, Plugin OS wiring, the renamed gateway Meeting transport/handler, and the migrated browser consumers. A full root `tsc --noEmit` passed with exit `0` in `561 s` after correcting one operation-narrowing error in `MeetingConfiguration.ts`. Three test-only alignments were required by the shared-runtime migration: isolated `AutomaticBrowserTool` tests opt out with `browserRuntime: null`, the eviction boundary test treats a session exactly at `idleTimeoutMs` as idle, and the browser automation security test uses a local HTML fixture instead of the changed `example.com` markup. Affected test-file ESLint passed. External Meeting acceptance still requires a real Meeting, authorized accounts, a second participant, and media permission.
- **Final internal gate closeout (2026-12-02).** `check:ai-gateway` now passes with exit `0` in `437 s` after correcting `33` strictness errors across browser, voice, Meeting, providers, pricing, gateway dispatch, and `AutomaticBrowserTool`. Because the gate runs with `strictNullChecks: false`, boolean-discriminated unions are narrowed with explicit `=== false` checks rather than truthiness. The final root `tsc` build passes with exit `0` in `157 s`, `dist:freshness` passes, ESLint passes for the `45` changed non-ai-gateway source files and for the final `12` union-fix files (three pre-existing warnings only), focused Jest passes `11/11` suites and `108/108` tests, and `npm pack --dry-run` reports `28,872` entries with the SDK `.js`/`.d.ts` artifacts present.
- **Browser automation SSRF and output confinement closed.** `ZavorthBrowserAutomationTool` validates every navigation, page action, PDF, screenshot, and download target with `assertPublicHttpTargetAllowed` before the shared runtime launches or reuses a browser, blocking loopback, private, link-local, and metadata addresses. Local targets require explicit `ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS` opt-in. Generated files and downloads are confined to the workspace with `resolveWorkspacePath`/`assertInsideWorkspace`, and download filenames are sanitized with `path.basename`; the security suite passes `4/4`.

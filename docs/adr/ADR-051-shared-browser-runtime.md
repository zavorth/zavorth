# ADR-051: One shared browser runtime with pluggable backends and explicit provisioning

- **Status:** Accepted
- **Date:** 2026-12-02
- **Author:** Zavorth engineering
- **Scope:** Meeting, web automation, CDP supervision, sidecar, extraction, QA, Desktop browser surfaces

## Context

Playwright and Chromium are used by Meeting sessions, browser automation tools, the CDP supervisor, the runtime sidecar, headless extraction, visual QA, and Desktop browser surfaces. Each consumer currently resolves or launches a browser on its own. The Meeting driver reports that Chromium is missing and tells the operator to run `npx playwright install chromium` manually. There is no single owner for detection, provisioning, versioning, health, profiles, or resource limits.

That fragmentation causes four problems:

1. A public user can install Zavorth and still be unable to open a Meeting because no browser was provisioned.
2. Different consumers can disagree about which executable, channel, or profile is in use.
3. Repeated Chromium processes can exhaust memory on ordinary machines; Zavorth already runs under tight memory constraints.
4. There is no governed path for the agent to diagnose, install, repair, or attach a browser through chat.

Three external projects provide useful prior art.

### Hermes Agent

- A read-only resolver selects the executable in a fixed order: configured override, package-manager install, image-baked path, then a system browser only where the package manager builds none.
- Provisioning is a separate explicit action; the resolver never downloads or starts anything.
- Cloud browser backends are pluggable providers with `create_session`, `close_session`, and `emergency_cleanup`, a typed session metadata contract, cheap availability checks, and fail-loud selection. A configured provider is never silently replaced by auto-detection, and a shared API key does not route a user to a paid cloud browser without consent.
- Local attachment uses loopback CDP, platform-specific browser/profile maps for Chrome, Chromium, Brave, Brave Origin, and Edge, channel detection that fails closed, and a consent snapshot before using a real profile.

### OpenBot

- One runtime decision describes backend (`managed` or `local-chrome`), channel, headless/headed mode, virtual display, bind address, and whether execution is allowed.
- Host routes return the resulting browser state after every action, with bounded timeouts for state, recorder, and tab visibility.
- Eviction is a separate, testable decision: LRU cap, idle timeout, and memory-pressure closure one browser at a time. It never closes a browser that is launching, recently used, in use by a person, or explicitly spared. Profiles stay on disk, so closing loses only open tabs.

### DeepSeek Harness

- A shared browser-use service holds one provider registration at a time; a second registration fails.
- The provider owns browser resources and tools; the shared service stores no browser state.
- A launched browser belongs to the exact live agent and session, is reused across turns, and is closed when that session runtime is disposed. Forking or reloading starts fresh state.
- An attached browser remains externally owned, is reserved for one session, rejects concurrent attachment, and survives teardown.
- Shutdown stops tool admission, waits for owned work, and releases the registration only after cleanup.

## Decision

### 1. One service owns browser lifecycle

`BrowserRuntimeService` is the single owner of detection, provisioning, launch, attachment, profiles, health, and eviction. Consumers request a browser from it; they do not launch Playwright directly. Meeting becomes one consumer.

### 2. Backends are explicit and mutually exclusive per scope

Supported backends:

- `managed` — Zavorth-managed Playwright Chromium.
- `system` — a detected Chromium-family browser.
- `attached-cdp` — an existing browser reached over loopback CDP.
- `cloud` — a registered remote browser provider.

A scope has one active backend. Explicit configuration wins even when the backend is unavailable, so the caller receives a typed error instead of a silent switch. Auto-detection never selects a paid cloud backend without explicit consent. The model cannot switch backends at runtime; configuration selects the backend.

### 3. Provisioning is explicit, idempotent, and separate from status

`status` is read-only. `ensure`, `install`, and `repair` are explicit actions that require the normal approval path. Resolution order is configured executable, managed install, image-baked path, then a system browser only where no managed build exists. Failures return one actionable hint, never a generic "browser missing" message. A successful install is shared by every consumer.

### 4. Resources are owned by an agent or session

A launched browser belongs to the live agent and session that requested it. Calls across turns reuse it. Disposing the session closes owned resources. An attached browser remains externally owned, is reserved for one session, and rejects simultaneous attachment. Profiles persist logins on disk; clearing a profile is explicit.

### 5. Resource governance is part of the runtime

The service enforces a configurable LRU cap, an idle timeout, and memory-pressure eviction one browser at a time. It never closes a browser that is launching, recently used, in use by a person, or explicitly spared. Profiles make closure cheap: only open tabs are lost. Every action returns the resulting state and respects a deadline.

### 6. The agent sees and governs the runtime

The runtime registers a `browser` self-config subsystem and Plugin OS capability. The agent can inspect status, propose install or repair, apply with approval, open or attach a browser, and read health. Every mutation produces a receipt. The Desktop does not need a dedicated configuration screen; chat plus approval cards are the primary path, with status available for humans.

### 7. Security boundaries are explicit

Attached CDP endpoints are loopback-only. Navigation passes the existing egress/SSRF guard. Local-chrome mode does not allow arbitrary execution. Real-profile use requires consent and a snapshot. Cloud providers receive only the data required for the session.

### 8. Consumer disposition

Each current consumer has exactly one binding:

| Consumer | Backend / ownership | Contract |
|---|---|---|
| Meeting driver | `managed` or `system` through `BrowserRuntimeService` | Explicit `ensure` before join; no package-manager instruction in the join path. |
| Browser automation tools | `managed` or `system` through the shared runtime | Navigation passes the egress/SSRF guard before Playwright or a sidecar receives the URL. |
| CDP supervisor (`browser_cdp_control`) | `attached-cdp` | Loopback-only `ws://`/`wss://`, no embedded credentials, one attachment at a time; the browser is externally owned and survives disconnect. Remote browsers must use a registered cloud provider, never a raw WebSocket chosen by the model. |
| Runtime browser sidecar | Explicit external isolated backend | Endpoint rejects cloud-metadata hosts, wildcard binds, and embedded credentials; remote endpoints require HTTPS. Responses declare `ownership: 'external'` and `survivesTeardown: true`; blocked calls produce receipts. |
| Desktop preview | Electron-owned `<webview>` | The main window enables `webviewTag`; the preview validates `http`/`https` URLs and is not an automation consumer. It never shares a CDP endpoint, profile, or lifecycle with the shared runtime. |
| Headless extraction and visual QA | `managed` through the shared runtime | Reuse the shared install and resource policy instead of launching Chromium directly. |

## Consequences

- One Chromium installation serves Meeting, automation, extraction, QA, and Desktop browser surfaces.
- Meeting setup no longer instructs the operator to run a package-manager command manually.
- Memory pressure is handled by policy instead of leaving orphan browsers.
- The runtime becomes a shared dependency with its own contract, tests, and migration work.
- Existing consumers must be migrated to the service; until then, duplicate launchers remain a known transitional risk.
- Desktop preview is deliberately outside the automation runtime: it is an Electron-owned view, not a browser that the agent can attach to or close.

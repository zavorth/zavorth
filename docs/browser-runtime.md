# Governed Native Browser Runtime & Effort Router

## Overview

Zavorth provides a first-class, governed, in-process headless browser runtime powered by Playwright. Instead of exposing raw, un-governed computer-use or relying on brittle external sidecars, all browser operations route through strict security boundaries, risk policy engines, and explainable effort routing.

Every browser action produces structured, tamper-evident audit receipts and operates with least-privilege governance.

---

## Key Capabilities

### 1. Governed In-Process Browser (`PlaywrightActionTool`)
- **Native Operations**: Supports `navigate`, `click`, `type`, `extract`, `screenshot`, and `close`.
- **Multi-Tab Control**:
  - `tabs`: Enumerates all open pages/tabs with index, title, current URL, and active status.
  - `new_tab`: Opens an isolated new tab in the active context, optionally navigating to an allowed URL.
  - `switch_tab`: Switches the active tab by index or URL substring match.
  - `close_tab`: Closes a targeted tab and switches focus to adjacent remaining tabs; closes the browser instance if the last tab is closed.
- **Self-Healing Selectors**: Integrates heuristic and vision-based repair (`suggestBrowserRepair`) when elements mutate across deployments.
- **Whitelist Enforcement**: Validates all URLs against `resolveBrowserTargetPolicy` and blocks sensitive file paths (e.g., system files, credentials).

### 2. Segregated Instance Profiles (`personal` vs `work`)
To eliminate accidental credential, session, and cookie leakage between personal and corporate contexts, Zavorth isolates browser profile storage:

- **Directory Segregation**:
  - `personal`: Persisted at `.zavorth/browser-profiles/personal/`
  - `work`: Persisted at `.zavorth/browser-profiles/work/`
  - Ephemeral / Isolated: Uses standard headless contexts when no profile is pinned.
- **Zero Bleed**: Cookie jars, local storage, and cached authentication tokens remain strictly compartmentalized within their respective instance profile directories.

### 3. Lowest-Effort Execution Routing (`EffortRouterService`)
Before executing an automation task, Zavorth evaluates available capability candidates in order of increasing overhead and risk:

$$\text{API} \succ \text{Script} \succ \text{Browser} \succ \text{Desktop} \succ \text{Manual}$$

- **`EffortRouterService`**: Scores confidence, estimated latency, cost, and risk postures.
- **`EffortRouteExecutorService`**:
  - Automatically binds the chosen route (`api`, `script`, or `browser`) to its live executor.   - Reached from the core through the `execution.effort-route` action on `action.apply`, so every action-dispatching surface can execute the governed route.
  - Enforces operator approvals when risk posture indicates `require_owner_approval`.
  - Disallows execution when posture is `deny` or when the candidate is unavailable.
  - Emits an atomic `EffortRouteExecutionReceipt` recording duration, status, and route details.

### 4. Subagent Recursive Delegation Depth Gate (`SubagentDepthGate`)
Recursive subagent delegation is strictly bounded to prevent infinite delegation loops or runaway tool execution:

- **Default Maximum Depth**: 3 levels.
- **Breadcrumb Hierarchy**: Tracks invocation lineage (e.g., `['root', 'orchestrator', 'researcher', 'leaf']`).
- **Gating Decision**: Evaluates next depth before spawning; returns status `'depth_exceeded'` and denies execution if depth limit is breached.

---

## Tool Registration & Universal Surface Access

The browser runtime is registered in `bootstrapToolRuntime.ts` as a native tool (`playwright_browser`) wrapped with `ZavorthToolAdapter`:

```typescript
toolRegistry.register(
  new ZavorthToolAdapter(new PlaywrightActionTool()),
  {
    toolName: 'playwright_browser',
    surface: 'native-tool',
    capabilities: ['network', 'browser', 'filesystem'],
    defaultRisk: 'moderate',
    requiresConfirmation: false,
    canExfiltrateData: true,
    description: 'Runs autonomous interactions in a headless web browser: navigate, click, type, extract, screenshot, tabs, new_tab, switch_tab, close_tab, and close.',
    source: 'explicit',
  },
);
```

Because it registers in the central `ToolRegistry`, all surfaces (CLI, Desktop, Voice, Web Control, Telegram, Discord, Slack, WhatsApp, and ACP) access the governed browser without per-surface patches.

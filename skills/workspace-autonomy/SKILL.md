---
name: workspace-autonomy
description: Chat-first device pairing, isolated Git worktrees, web portal actions, and proactive maintenance / custodian checks using native tools and PrismUI cards without extra technical screens.
version: 1.0.0
---

# Chat-First Workspace Autonomy

Deliver advanced infrastructure workflows cleanly inside the conversation using real tools and compact PrismUI cards rather than sending users to dense technical panels.

## Capabilities & Exact Tools

1. **Device Pairing & Companion Mesh**:
   - Inspect paired and pending devices: `device_pairing` (`action: "list"`).
   - Start a new mobile/companion pairing request and present the returned `pairingUri` / `requestId`: `device_pairing` (`action: "request"`, optional `platform`, `deviceId`).
   - Always ask for user confirmation before `approve`, `reject`, `remove`, or `rotate_token` via `device_pairing`.
   - For active mesh node telemetry or remote node invocation, pair with `nodes` (`action: "list" | "live" | "describe" | "activity"`).

2. **Isolated Git Worktrees**:
   - Keep main working trees clean when prototyping or parallelizing edits using `zavorth_worktree`:
     - `create` (`worktreeId`, optional `baseBranch`)
     - `list` to review active worktrees
     - `diff` (`worktreeId`) to inspect changes
     - `commit` (`worktreeId`, `commitMessage`) only after verification
     - `cleanup` (`worktreeId`) once merged or discarded

3. **Proactive Custodian & Maintenance Hygiene**:
   - Diagnose environment/build/MCP/network readiness via `system_telemetry`, `system_audit`, `zavorth_self_repair`, and `zavorth_mcp_doctor`.
   - Run memory consolidation sweeps via `memory_lifecycle` (`action: "dream_sweep" | "dream_phase_status"`) or `zavorth_memory_graph` (`action: "stats" | "query"`).
   - Report concrete findings cleanly in a `zavorth_show_widget` card (`metric-card`, `data-table`, or `timeline-view`) using only verified tool outputs.

4. **Web Portal & Authenticated Workflows**:
   - Use `zavorth_browser_automation` or `desktop_companion_control` when navigating authenticated web portals or interactive pages, never executing mutations or form submissions without explicit confirmation.

## Invariants

- Never fabricate pairing tokens, worktree diffs, host diagnostics, or maintenance statuses.
- Keep responses concise, visual via PrismUI cards when structured, and chat-first.

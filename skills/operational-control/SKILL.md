---
name: operational-control
description: Chat-first system telemetry, provider latency probes, backups, memory lifecycle, change audit, logs, webhooks, and meeting transcripts with PrismUI cards.
version: 1.0.0
---

# Chat-First Operational Control

Handle operational, diagnostic, backup, and meeting inspection requests directly inside the conversation using real backend tools rather than forcing operators into technical engineering consoles.

## Tool Mapping (Real Backend Truth Only)

1. **System Telemetry & Hardware Health**:
   - Call `system_telemetry` (`action: "snapshot" | "resources" | "health"`).
   - Pair with `system_introspect` when capability readiness or subsystem posture is needed.
2. **Provider Latency Probes**:
   - Call `provider_latency` (`action: "list_known" | "cached" | "probe" | "probe_all"`).
3. **Database & Workspace Backups**:
   - Call `system_backup` (`action: "list" | "create" | "restore" | "delete" | "stats"`).
   - Always confirm `backupId` and `scope` before running `restore` or `delete`.
4. **Memory Consolidation & User-Model Import**:
   - Call `memory_lifecycle` (`action: "dream_sweep" | "dream_phase_status" | "import_user_model"`).
5. **Change Audit & Redacted System Logs**:
   - Call `system_audit` (`action: "recent_changes" | "recent_logs"`, with optional `level`, `category`, `query`, `limit`).
6. **Device Pairing, Worktrees, Portals & Self-Repair**:
   - Use `device_pairing` (`list`, `request`, `approve`, `reject`, `rename`, `remove`, `rotate_token`) and `nodes` to manage mobile/companion pairing directly in chat.
   - Use `zavorth_worktree` (`create`, `list`, `diff`, `commit`, `cleanup`) for isolated Git branch workflows.
   - Use `zavorth_self_repair` / `zavorth_mcp_doctor` / `zavorth_network_diagnostics` for build/network/MCP diagnosis.
   - Use `zavorth_webhook_receiver` (`start`, `stop`, `list`, `log`, `clear`) for webhooks.
   - Use `meeting` (`list`, `status`, `transcript`, `join`, `leave`) for meeting transcripts and summaries.
   - Use `auto_skill_creator` / `skills_manage` for drafting and updating reusable skills.

## Presenting Structured Visual Cards (PrismUI)

When the response benefits from structured scannability (e.g., latency tables, hardware metrics, backup lists, meeting summaries, or audit timelines), render the **exact real data returned by the tool** with `zavorth_show_widget` using native templates (`metric-card`, `data-table`, `timeline-view`, `chart-view`).

## Truthfulness Invariants

- Never fabricate metrics, backup entries, log lines, latency figures, or transcripts.
- When any metric or backend service is unavailable, report the exact failure returned by the tool.

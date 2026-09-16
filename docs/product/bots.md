---
title: "Autonomous Bots & Personas"
description: "Specialized living personas, multi-stage pipelines, peer review deliberations, and scheduled routines."
---

# Autonomous Bots & Personas (Roster)

Zavorth features a first-class Autonomous Persona Roster system. Personas are persistent, specialized digital entities configured with dedicated identities, explicit tool boundaries, egress network policies, behavioral posture traits, and multi-tier memory.

All bot capabilities are accessible symmetrically via the Zavorth CLI (`zavorth bot <subcommand>`) and omnichannel surface chat (`/bot <subcommand>` or `@persona <task>`).

---

## Capability Status & Physical Guarantees

In accordance with Zavorth engineering invariant §17.3, every capability is labeled with its verified runtime status (`live`, `dry-run`, `pending`):

| Capability / Subcommand | CLI Usage | Surface / Chat Usage | Status | Verified Physical Effect |
|:---|:---|:---|:---|:---|
| **List** | `zavorth bot list [--json]` | `/bot list` | `live` | Scans and lists registered personas from `~/.zavorth/bots/` |
| **Create** | `zavorth bot create <intent>` | `/bot create <intent>` | `live` | Natural language compiler generates and writes `persona.json`, `IDENTITY.md`, `SOUL.md` |
| **Inspect** | `zavorth bot inspect <id> [--json]` | `/bot inspect <id>` | `live` | Reads full persona configuration, allowed tools, egress domains, and system prompt |
| **Delete** | `zavorth bot delete <id>` | `/bot delete <id>` | `live` | Atomically purges persona folder from disk with fail-closed confirmation |
| **Chat** | `zavorth bot chat <id> <prompt>` | `/bot chat <id> <prompt>` | `live` | Dispatches task via `EnsemblePersonaTaskRunner` with model ladder resolution and tool filtering |
| **Review** | `zavorth bot review <topic>` | `/bot review <topic>` / `/review` | `live` | Runs dialectic debate (Thesis vs Antithesis) with synthesis; labeled `[deterministic framework]` if LLM offline |
| **Posture** | `zavorth bot posture <id> <trait> <val>` | `/bot posture <id> <trait> <val>` | `live` | Dynamically updates `LivingPersonaEntity` posture and physically persists to `persona.json` |
| **Memory** | `zavorth bot memory <id> [clear\|query]` | `/bot memory <id> [clear\|query]` | `live` | Reads/writes disk-persisted persona memories via `PersonaDiskMemoryProvider` |
| **Pipeline** | `zavorth bot pipeline @a -> @b` | `@a prompt -> @b prompt` | `live` | Chained multi-stage execution with `PersonaRunReceipt` per stage and fail-closed error halts |
| **Routines** | (Configured in persona schedule) | (Triggered via cron) | `live` | Cron scheduler executes persona task, updates `lastRunAt` on disk, and delivers outbound message |
| **Mentions** | N/A | `@persona <prompt>` | `live` | Natural mention router extracts persona mention at channel ingress and routes task |
| **Swarm Isolation** | `zavorth bot create ...` | `isolationMode: 'docker'` | `live`* / `dry-run` | When host backend is certified: runs in swarm container. Otherwise: honest typed refusal. |

\* *Isolation Mode Note: On hosts without a certified Docker or container backend, execution honestly refuses with `"isolated backend not certified on this host"`, preventing silent insecure execution.*

---

## Standard Personas

Zavorth ships with 4 seed personas:

- `@executor`: Implementation and execution specialist. High directness, low caution.
- `@researcher`: Codebase, web, and documentation researcher. Read-only tool access.
- `@architect`: High-level system design and architectural alignment specialist.
- `@security-evaluator`: Security auditor with strict cautious posture and security scanning tools.

---

## Pipelines

Multiple specialized personas can be chained together sequentially using pipeline notation:

```bash
# Via CLI:
zavorth bot pipeline "@researcher audit auth modules -> @executor write unit tests"

# In any channel (Telegram, Discord, Slack, etc.):
@researcher find deprecated api calls -> @executor refactor to modern equivalents
```

Each stage receives the output of the preceding stage. Detailed stage receipts (`PersonaRunReceipt`) track execution duration, model ladder selection, and tool invocations. If any stage fails, the pipeline halts immediately in a fail-closed state.

---

## Scheduled Routines

Personas can be assigned automated cron routines (`scheduleRoutines`). The `PersonaRoutineScheduler` checks routine expressions against clock ticks:

```json
{
  "id": "morning_brief",
  "name": "Daily Health Check",
  "cronExpression": "0 9 * * *",
  "taskPrompt": "Perform workspace git hygiene and summarize unread alerts",
  "targetChannel": "discord",
  "enabled": true
}
```

When triggered:
1. The scheduler invokes the persona runner.
2. The output is formatted and delivered directly to the `targetChannel` through the `CentralChannelRuntimeService`.
3. `lastRunAt` is physically updated in `persona.json`.

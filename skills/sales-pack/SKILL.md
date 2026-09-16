---
name: sales-pack
description: Commercial sales, customer support, recovery, CRM, and supervisor desk with governed commercial limits and multi-channel routing.
---

# Sales Pack — Commercial Desk Skill

The Sales Pack skill equips personas and agents with a governed, multi-role commercial operations desk capable of handling inbound inquiries, qualification, objections, order support, retention, and CRM synchronization across channels.

## Commercial Role Presets

### 1. Sales (`sales`)
- **Objective**: Inbound lead qualification, discovery, objection resolution, and governed payment link proposals.
- **Boundaries**: Strictly bounded by `maxDiscountPercent` and `maxApprovalFreeAmount`.
- **Policy**: Proposals exceeding policy thresholds require operator confirmation.

### 2. Support (`support`)
- **Objective**: Order status lookup, return/cancellation requests, technical FAQs, and ticket routing.
- **Boundaries**: Read-only order and ticket access; order mutation triggers preview and verification.

### 3. Recovery (`recovery`)
- **Objective**: Cart abandonment re-engagement, pending quote follow-ups, and subscription renewal alerts.
- **Boundaries**: Bounded retention discount codes with single-use customer tokens.

### 4. CRM (`crm`)
- **Objective**: Lead enrichment, contact data sanitization, conversation stage progression, and pipeline note recording.
- **Boundaries**: Redacts PII before indexing; maintains auditable history per customer tenant.

### 5. Supervisor (`supervisor`)
- **Objective**: Multi-agent oversight, conversation quality review, approval escalation, and sentiment monitoring.
- **Boundaries**: Governs peer handoffs and reviews commercial signals before customer delivery.

## Execution Modes
- **`local`**: Local deterministic engine with SQLite/in-memory ledger and local channel adapters.
- **`cloud-api`**: Live official API integration (Meta Cloud API, webhooks).
- **`demo`**: Devtools testing sandbox with synthetic leads.

## Governed Actions
1. `send_message`: Governed outbound conversational response.
2. `send_payment_link`: Generates payment preview for transaction plane.
3. `apply_discount`: Applies verified discount up to configured commercial ceiling.
4. `change_order`: Mutates existing order with explicit operator confirmation.
5. `update_crm`: Updates lead score, stage, and objection metadata.
6. `create_handoff`: Seamless escalation to human operator or specialized persona.

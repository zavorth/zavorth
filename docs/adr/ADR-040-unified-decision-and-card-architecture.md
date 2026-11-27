# ADR-040: Unified Decision and Card Architecture

- **Status:** Accepted (Phase 0 — Contract & Parity)
- **Date:** 2026-11-25
- **Supersedes / Unifies:** Fragmented decision/approval contracts across Conversations, Inquiry (`ask_user`), Governance Harness, Ordered Queue, Security Permissions, ValueHub, and ACP (`request_permission`).

---

## 1. Context

Zavorth currently has four incompatible contracts and six separate state machines serving the same fundamental need — requesting a typed human decision and projecting it to a surface:

1. `InquiryPromptEntity` / `ask_user` (rich multi-question/option/write-in contract, but Desktop renders it as passive text).
2. `SemanticCard` / `SurfaceResponse` (rich cross-surface projection, not backed by a unified decision store).
3. `UnifiedApprovalHarnessService` (policy + receipts + trust ledger, no execution outcome).
4. `GatewayConversationApprovalService` (execution + idempotency + `reconcileExecution`, separate store and UI).
5. `OrderedApprovalQueueService` & `PermissionService` (separate scope/post-approval effect flows).
6. `ValueHubApprovalIntegrationService` & `ZavorthAcpServer` (constrained approve/reject or `allow_once/allow_always/reject_once` paths).

---

## 2. Decision

Adopt a single canonical entity (`DecisionRequest`, contract `decision/v1`) and a single projected view-model (`DecisionCard`, contract `decision-card/v1`), governed by a single state machine (`DecisionState`) and strict separation between **authored** and **constrained** option sources:

1. **Superset Entity:**
   - Approval = 1 question + 2 `constrained` options (`approve` / `reject` or scope variants).
   - Clarification = 1 question + 0 options + `allowWriteIn: true`.
   - Choice = 1 question + N `authored` options.
   - Multi-step configuration = N questions + N options.
2. **Single Lifecycle (`DecisionState`):**
   - `draft -> pending -> answered -> executing -> completed | failed | uncertain`
   - `pending -> denied | expired | cancelled`
   - `uncertain -> completed | failed` **only via `reconcile`**.
   - "Approved" is **not** a state; it is `answered` with an approval option.
3. **Security Invariant (`authored` vs `constrained`):**
   - `authored`: LLM or product authors options (clarifications, approach selection, non-destructive config).
   - `constrained`: Policy authors options (`riskLevel >= high`, `execution.required === true`, financial/transaction approvals). The model or client may never inject, remove, or rewrite options on a `constrained` card.
4. **Channel-Agnostic Projection:**
   - `DecisionRequest + SurfaceProfile -> DecisionCard -> SemanticCard -> SurfaceResponse -> renderSurfaceResponseForTarget(...)`
   - Zero `if (channel === ...)` or `if (source === ...)` branches in the core or projection. Degradation is driven strictly by `SurfaceProfile` affordances and limits.

---

## 3. Field-by-Field Parity Matrix (Confirmed)

| Legacy Field / Type | Legacy Location | Canonical `DecisionRequest` / `DecisionCard` Field | Notes |
|---|---|---|---|
| `ConversationApprovalStatus` | `GatewayConversationApprovalService.ts:15-19` | `state` | `approved` becomes `answered` + selected option |
| `ApprovalExecutionStatus` | `GatewayConversationApprovalService.ts:21-26` | `state` + `execution` | `unknown` maps to `uncertain` |
| `action`, `actionPayload` | `GatewayConversationApprovalService.ts:56-57` | `questions[].options[].actionPayload` | Preserves payload without renderer execution |
| `requestedBy`, `requestedTo` | `GatewayConversationApprovalService.ts:58-59` | `requestedBy`, `approvers.people` | Multi-approver & role ready |
| `humanWaiting` | `GatewayConversationApprovalService.ts:60` | `state === 'pending'` | Derived |
| `expiresAt` | `GatewayConversationApprovalService.ts:62` | `expiresAt` | Server-verified before accepting answer |
| `decidedAt`, `decidedBy` | `GatewayConversationApprovalService.ts:64-65` | `answers[].answeredAt`, `answers[].answeredBy` | Typed per revision |
| `executedAt`, `executionError` | `GatewayConversationApprovalService.ts:66-69` | `execution` + `receipts[]` | Immutable execution receipts |
| `ApprovalChoice` (`once/session/always/deny`) | `OrderedApprovalQueueService.ts:7` | `options[].scope` | `deny` maps to negative option |
| `ZavorthApprovalScope` (`once/session/host`) | `ZavorthMutationPlaneContract.ts:29` | `DecisionScope` | `host` preserved |
| `ApprovalScope` (`once/session/duration/always`) | `protocol.ts:876` | `DecisionScope` | `duration` preserved |
| `PendingApproval.kind` | `protocol.ts:915` | `purpose` | `tool->approval`, `spend->spend`, `config->custom_config` |
| `PendingApproval.riskLevel` | `protocol.ts:918` | `riskLevel` | `low | medium | high | critical` |
| `scopeOptions`, `defaultScope` | `protocol.ts:922-923` | `options[].scope`, `defaultOptionId` | — |
| `ApprovalRespondParams.customResponse` | `protocol.ts:931` | `answers[].writeInText` | Typed write-in answer |
| `ClarifyRequestParams` | `protocol.ts:1016-1021` | `questions[]` | `isMultiSelect` + `options[]` |
| `InquiryPrompt` fields | `InquiryPromptEntity.ts:23-33` | Same names (`expiresAt` derived from `timeoutMs`) | 1:1 superset |
| `InquiryOption.isRecommended/actionPayload` | `InquireDecisionTool.ts:91-105` | `DecisionOption` | — |
| `SemanticCard` | `SemanticControlContract.ts:59-79` | Projection target | Never used as store |
| `ApprovalReceipt` | `UnifiedApprovalHarnessService.ts` | `receipts[]` | Preserved in single ledger |
| `PostApprovalEffectOutcome` | `IPermissionService.ts:48-52` | `execution` + `receipts[]` | `success: false -> failed` |
| `ChatApprovalOption` | `ValueHubApprovalIntegrationService.ts:25-28` | `constrained` options | Policy-owned |
| ACP `allow_once/allow_always/reject_once` | `ZavorthAcpServer.ts:231-235` | `constrained` options with same IDs | Lossless mapping |
| `ApprovalItemExecutionStatus 'indeterminate'` | `apps/.../ApprovalService.ts:5-11` | `uncertain` | Mapped in adapter |

---

## 4. Challenge Questions & Answers

1. **Can an `authored` card become `constrained` mid-flight?**
   No. Reject mutation and create a new request with incremented `revision` and `supersedes`.
2. **Who can cancel a card?**
   Requester, authorized approver, or policy engine; never a surface on its own.
3. **What happens if the host restarts with `pending` or `executing` cards?**
   Rehydrate on startup: past `expiresAt` transitions to `expired`; in-flight `executing` transitions to `uncertain` (never blind retry).
4. **How does ACP represent multi-select?**
   `constrained` options when supported by the client profile; otherwise degrades to numbered text prompt.
5. **How is accessibility handled?**
   Every option carries `label` and `description`; `stateLabel` is human-readable; `ownerOnly` / disabled state explains why.
6. **How does Desktop offline work?**
   Answers queue with `(decisionId, revision, idempotencyKey)` and reconcile on reconnect.
7. **What is the question limit per card?**
   Configurable per surface profile (default 10).
8. **How is card spam prevented?**
   Per-org/agent rate limiting + `groupKey` + `priority` ordering.
9. **Can secrets appear in cards?**
   No. Secret redaction runs before projection (`title`, `description`, `blocks`, `textFallback`).
10. **What happens when an org is removed?**
    Cascade-cancel open cards with immutable cancellation receipts.

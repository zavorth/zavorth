# ADR-039: Multi-tenant server authorization, realtime sync, threads, and approvals

- Status: accepted
- Date: 2026-11-23
- Author: Antigravity
- Scope: Conversations Phases 2-5 (backend foundation) and Sanitation 4.1-4.4
- Amends: ADR-037, ADR-038

## Context

Phases 0 and 1 unified Desktop conversation selection and send paths and added durable local SQLite persistence (`node:sqlite`), but lacked:
1. Unbounded paginated history recovery, consistent backup, receipt retention, and lease-protected outbox recovery.
2. Server-side multi-tenant channel/DM authorization, canonical `dmKey` deduplication, audit trail, and host-side `(orgId, userId, clientId)` idempotency/reconciliation.
3. Dedicated per-organization realtime WebSocket coordination with privacy-preserving presence, monotonic read cursors, and reconnect replay.
4. Threads with independent read state, authorized pins/follows, mention notifications (including on muted channels), and human-wait approval gating.

## Alternatives considered

1. **Enforce channel/DM permissions in the Desktop renderer only.** Rejected: trivially bypassed and violates server-side multi-tenant security.
2. **Allow org admins to read all DMs alongside private channels.** Rejected (D3): violates explicit administrative privacy boundary.
3. **Implement realtime via polling or reuse token-streaming chunks as presence/reads.** Rejected: introduces latency, stale overwrites, and couples transport to LLM streaming.
4. **Create a separate SQLite database or parallel send path for outbox/approvals.** Rejected: fragments transactional boundaries and violates single-send-path guarantees.
5. **Evolve `conversation_submissions` (schema v2) with leases, add modular host domain services behind `GatewayControlSocket` and a dedicated `ws` realtime endpoint.** Selected.

## Decision

### Sanitation 4.1-4.4
- `SqliteConversationRepository` (schema v2) adds `listMessagesPage`, `exportBackup` (`VACUUM INTO`), `pruneCompletedSubmissions` (preserving `pending`, `dispatching`, `failed`, `needs_reconciliation`, and messages), and lease-protected outbox transitions (`claimOutboxSubmission`, `markSubmissionNeedsReconciliation`, `listRecoverableSubmissions`).
- `ConversationHistoryLoader` provides cursor pagination, batch iteration, and `AbortController` + epoch cancellation on conversation switch.
- `OutboxRecoveryService` reconciles by `(orgId, userId, clientId)` against the host before any retry, never generating a new `clientId` and never blindly resending on timeout.
- `esbuild@0.28.2` is declared directly in `apps/zavorth-desktop/package.json`; `UnifiedOnboardingCatalogService` normalizes optional `requirementLabels ?? []`.

### Phases 2-5 Backend
- `GatewayConversationService` derives identity from authenticated host context (`ConversationAuthContext`), never trusting client `orgId` claims. Supports `public`, `private`, `role_restricted`, and `user_only` channels, canonical `dmKey` DMs (`u:`/`a:` sorted), polymorphic members with `autoReply`, audit events, and `(orgId, userId, clientId)` idempotency + `reconcileSubmission`. Admins can read/audit permitted channels but never others' DMs or `user_only` conversations.
- `GatewayConversationRealtimeService` and `createConversationRealtimeSocketServer` provide per-org sequenced events, channel-level authorization on subscribe, `hidden -> offline` presence privacy, active-run-derived agent presence, monotonic read convergence, and device cursor replay. Desktop `RealtimeClient` deduplicates events, reconciles local cache, and triggers outbox recovery on reconnect.
- `GatewayThreadPinFollowService` manages single-level threads, independent thread reads, authorized pins/unpins, follows, and mention notifications (keeping muted-channel mentions unread).
- `GatewayConversationApprovalService` and Desktop `ApprovalService` gate sensitive actions behind persisted `humanWaiting` state, idempotent decisions, expiry/rejection blocking, snapshot reload, and full audit.

## Consequences

Positive:
- Complete backend contracts ready for Phases 6-10 UI without duplicating send or routing paths.
- Server-enforced tenant and DM privacy invariants.
- Crash-safe outbox and reconnect replay without blind duplicate execution.

Negative and limitations:
- Host-side Phase 2-5 services currently store state in memory/snapshots unless wired to a persistent server database adapter in a future server deployment.
- Real Electron smoke test and native `better-sqlite3` host tests require approved build scripts in `pnpm-workspace.yaml` when running in a fresh offline environment.

## Reversal cost
- **Storage adapter replacement:** low to medium behind `ConversationPersistencePort` and host service boundaries.
- **Realtime transport swap:** low behind `RealtimeTransportPort`.
- **Reverting to client-only auth or blind timeout resends:** high and unsafe.

## Verification path
- Sanitation tests (`conversation-sanitation.test.ts`): pagination >5,000, tie-break, out-of-order switch, `VACUUM INTO` backup reopen, retention, v1->v2 migration, outbox lease/reconciliation.
- Host Jest suites: `GatewayConversationService.test.ts`, `GatewayConversationRealtimeService.test.ts` (including live `ws` server), `GatewayThreadPinFollowService.test.ts`, `GatewayConversationApprovalService.test.ts`.
- Desktop `RealtimeClient` unit test (`realtime-client.test.ts`).

## Required challenge questions

1. **Real problem solved:** Completes durable local recovery, server-side multi-tenant auth, realtime sync, threads/pins/follows, and approval gating before building UI.
2. **Simpler equivalent:** Reusing existing SQLite schema and `ws` dependency avoided adding external brokers or ORMs.
3. **Premature complexity:** Synchronous `node:sqlite` paginated 5,350 rows in ~635ms, so a worker thread was intentionally deferred.
4. **Simplest case:** Single user in `org-personal` sending a direct message with durable receipt and paginated history.
5. **Expected case:** Team members in `org-team` collaborating across public/private/role channels and DMs with realtime presence, reads, threads, and approvals.
6. **Extreme case:** >5,000 messages paginate in bounded batches; >10,000 realtime events trim in-memory log; expired leases allow worker takeover; expired approvals reject execution.
7. **10x/100x load:** In-memory host maps and single-file SQLite require horizontal DB/Redis adapters at multi-node server scale; not claimed as cluster-ready.
8. **Dependency unavailable:** Outbox enters `needs_reconciliation` with exponential backoff + jitter; never marks `completed` without host confirmation.
9. **Malformed/malicious input:** Forged `orgId` rejected; non-member/admin DM reads rejected; `ConversationValidation` bounds strings/arrays/enums.
10. **Concurrent modification:** `BEGIN IMMEDIATE` + lease ownership prevents two outbox workers from dispatching concurrently; monotonic read timestamps prevent stale overwrites.
11. **Concrete dependencies:** `node:sqlite` in Electron main, `ws` in host realtime socket.
12. **Replacement interfaces:** `ConversationPersistencePort`, `OutboxReconciliationPort`, `RealtimeTransportPort`, `ApprovalBackendPort`.
13. **What breaks on swap:** Only the adapter implementing the port; domain rules and UI contracts stay intact.
14. **Single point of failure:** Local SQLite file (mitigated by `exportBackup`) and single-process host memory store until backed by server DB.
15. **User simplicity:** Complex lease/cursor/auth mechanics stay invisible; UI only shows honest states (pending, waiting, unread, presence).
16. **Configuration:** Zero config for personal mode; `ZAVORTH_DESKTOP_CONVERSATIONS_DB` override for controlled environments.
17. **Non-technical user:** Understands unread badges, presence dots, threads, and approve/reject cards without seeing internal state machines.
18. **Real limitations:** Host Phase 2-5 stores are in-memory/snapshot-based; `better-sqlite3` native build and `electron` binary postinstall depend on `pnpm-workspace.yaml` build approvals.
19. **Omitted limitations:** None intentionally.
20. **Maintenance at 6/12/24 months:** Low if server DB adapter is plugged in behind the existing host services; high if in-memory host state is left unpersisted in multi-user production.

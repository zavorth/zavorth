# ADR-038: Durable local conversation persistence in Electron main

- Status: accepted
- Date: 2026-11-23
- Author: OpenCode
- Scope: Conversations Phase 1 only; Phases 2-10 remain outside this record
- Amends: ADR-037, replacing its process-local idempotency boundary when persistence is available

## Context

Phase 0 established one application send path, but its idempotency receipts lived only in memory and transcripts did not have a durable conversation model. A restart could therefore lose both local history and the knowledge that a `clientId` had already been delivered. Phase 1 must add local SQLite persistence, organization-scoped entities and legacy group migration without introducing another composer, delivery route or host routing decision.

The real Electron 40.10.6 runtime provides Node 24.15.0 and SQLite 3.51.3 through `node:sqlite`. This makes a built-in transactional store available in the main process without a native third-party ABI rebuild.

## Alternatives considered

1. **Keep JSON snapshots and in-memory idempotency.** Rejected: atomic message/reservation writes, bounded history queries and cross-connection exclusion would require recreating database behavior manually.
2. **Persist in renderer IndexedDB.** Rejected for this phase: legacy main-process migration, saved-session compatibility and a single main-process transaction boundary would become indirect and harder to verify.
3. **Use `better-sqlite3`.** Rejected: it adds a native module whose binary must match the Electron ABI and may require a rebuild or packaging changes. The built-in runtime module satisfies the current requirements without that dependency.
4. **Create a second durable delivery path.** Rejected: it would bypass the Phase 0 composer/service boundary and risk disagreement with `chat.send`, `room.send`, mentions and streaming.
5. **Use `node:sqlite` behind a storage port in Electron main, while retaining the existing delivery adapters.** Selected.

## Decision

### Storage and data model

- `gateway-client-core` owns storage-agnostic `Channel`, `Message`, `ChannelReads`, `ThreadReads` and `Presence` contracts plus `ConversationPersistencePort`. Every entity carries `orgId`; personal mode uses `org-personal`.
- `SqliteConversationRepository` is the concrete store. It runs only in Electron main and is exposed to the renderer through validated IPC handlers and `IpcConversationPersistence`.
- The default file is `app.getPath('userData')/conversations/conversations.sqlite`. `ZAVORTH_DESKTOP_CONVERSATIONS_DB` overrides it for controlled runs and tests.
- Schema version 1 uses strict tables, foreign keys, WAL, `synchronous=NORMAL`, a 5-second busy timeout and `PRAGMA user_version`. Multi-row writes use `BEGIN IMMEDIATE` transactions. A newer unsupported schema fails explicitly.
- History is keyed by `(orgId, channelId, createdAt, id)` and returned chronologically. Queries default to the latest 1,000 messages, accept at most 5,000 and support a cursor. Stored message bodies are bounded to 2,000,000 characters; the existing application composer limit remains 200,000.
- Transcript mirrors use upserts. A later mirror without a `clientId` does not erase the reserved identity, and metadata is merged so a sparse snapshot cannot discard existing submission context.

### Migration and compatibility

- Legacy groups are read from `ZAVORTH_GATEWAY_SESSION_GROUPS_FILE` or `data/runtime/gateway-session-groups.json` and imported as organization-scoped channels. Versions 1 and 2 are supported; version 1 defaults missing routing to `everyone`.
- Import is transactional and repeatable. The JSON file remains unchanged and the host catalog remains authoritative. Invalid batches import nothing.
- Existing saved-session IPC operations are compatibility views over the same repository. Local session messages, streaming updates, Gateway events/snapshots and group changes are mirrored through ordered queues. Reload combines the Gateway roster with locally persisted transcripts in both session modes.

### Durable submission protocol

- The key is exactly `(orgId, userId, clientId)`. A canonical payload fingerprint detects reuse for another submission.
- Beginning a submission writes the channel, user message and `pending` reservation atomically before delivery.
- A completed reservation stores the full `ConversationServiceSendResult`; the same fingerprint replays that receipt after restart without another delivery.
- The same key with another fingerprint returns `idempotency_conflict`. An existing pending reservation returns `idempotency_pending`. A persisted failed/ambiguous attempt returns `idempotency_unresolved`; the service does not blindly resend it.
- Delivery and SQLite cannot form one distributed transaction. The protocol therefore chooses conservative replay/conflict states rather than claiming exactly-once remote execution.
- The Phase 0 unified `ConversationService` remains the only application send path. Local IPC and Gateway `chat.send`/`room.send` remain delivery adapters, and the host remains room-routing authority.

## Consequences

Positive:

- Messages and completed idempotency receipts survive reload and process restart.
- Organization isolation is structural in keys and queries rather than a renderer convention.
- Storage can be replaced behind one port without changing the composer or delivery contracts.
- Existing session, streaming, mention and Gateway behavior remains integrated with one durable model.
- Real Electron runtime behavior is testable without installing or rebuilding a native SQLite package.

Negative:

- Synchronous SQLite work occupies the Electron main thread; large writes and histories require bounds and may eventually need a worker.
- A crashed delivery can leave a pending reservation that requires explicit recovery rather than automatic resend.
- Local persistence is not multi-device synchronization, realtime presence, server authorization or a substitute for Gateway history.
- The database and remote host cannot commit atomically. A rejected result from an adapter is a completed result; only thrown or otherwise unresolved delivery failures follow the conservative failed-receipt path.
- Durable receipts grow until a retention/recovery policy is designed.

## Reversal cost

- **Replace SQLite:** medium. Implement `ConversationPersistencePort`, migrate schema v1 and preserve the submission state machine; renderer and composer contracts remain stable.
- **Move to a worker or server repository:** medium to high. IPC contracts can remain, but transaction scheduling, lifecycle and deployment change.
- **Return to memory-only idempotency:** high after durable receipts are relied upon. Doing so would reintroduce duplicate-delivery risk and require an explicit migration decision.
- **Change entity keys or receipt fingerprints:** high after production data exists. Export and versioned migration are mandatory.
- **Remove legacy JSON authority during Phase 1:** high and out of scope. The host still owns groups and routing; this record only adds a local channel projection.

## Verification path

- Persistence integration: real file reopen, all five entities and `orgId`, organization isolation, saved-session IPC round-trip, metadata preservation, bounded pagination and malformed/cross-channel writes.
- Migration: v1 defaults, duplicate members, repeatable import, unchanged JSON and all-or-nothing rejection of an invalid v2 batch.
- Idempotency: competing repository connections, completed replay after service and database restart, fingerprint conflict, pending exclusion and conservative handling of an ambiguous failure through the concrete IPC adapter.
- Runtime: bundle inspection retains `node:sqlite` as a built-in import; the actual Electron binary saves and reopens a SQLite message. A subsequent independent read observes `org-personal/session-electron/durable in Electron`.
- Regression evidence: Desktop renderer and Electron typechecks pass; the full current Desktop run passes **41/41 suites and 256/256 tests**; the three conversation-focused suites pass **22/22 tests**. Only known nonfatal jsdom canvas warnings were emitted.
- Focused flat-config lint completes with **0 errors and 5 pre-existing warnings** in integrated legacy files; the new persistence modules and tests have no lint findings. `git diff --check` is clean for Phase 1 paths.

## Explicit limitations

- No Phase 2 server authorization/member administration, Phase 3 sync/realtime UI, or Phases 4-10 features are delivered.
- Presence and read cursors have durable models and ports, not a new realtime product surface.
- Local restore is bounded to the history query limits above; it is not an unbounded archive export or backup system.
- Normal `node scripts/build-electron.mjs` cannot resolve `esbuild` in this working tree because its workspace link is absent. The bundle succeeds with a temporary resolver to the already-present pnpm-store package; no dependency was installed and this environment issue is not presented as fixed.
- Root `pnpm typecheck` remains externally blocked by the known `UnifiedOnboardingCatalogService.ts(959,25)` and `(1004,24)` errors. Root lint/typecheck-tests previously exceeded 900 seconds. Phase 1 does not claim those unrelated checks are green.
- No commit or push was created.

## Required challenge questions

### Purpose and necessity

1. **What real problem is solved, and is it what the user needs?** Local transcripts and send receipts now survive restart, and legacy groups acquire an organization-scoped channel projection. This is the Phase 1 requirement, not a speculative storage platform.
2. **Is there a simpler equivalent?** JSON and renderer storage were considered. A single built-in SQLite repository is the smallest option that supplies transactions, indexed history and cross-connection idempotency without a native dependency.
3. **Is the complexity premature?** No: durable identity, organization keys and restart recovery are immediate acceptance criteria. No distributed database, ORM, generic migration framework or synchronization engine was added.

### Use cases and limits

4. **Simplest case:** one personal direct message writes its channel, body and reservation, then returns the same channel and message after reopening the database.
5. **Expected case:** local and Gateway transcripts mirror messages during use; a completed `clientId` replays its original result after restart without a second send.
6. **Most extreme case:** oversized bodies, arrays, JSON and histories are rejected or bounded. Very large archives still require export/partitioning and possibly moving synchronous work off the main thread.
7. **10x or 100x load:** WAL and a busy timeout handle local competing connections, but this is not a server-scale write design. Synchronous main-thread work and receipt growth become operational limits before horizontal scale is meaningful.
8. **Critical dependency unavailable for minutes/hours/days:** if SQLite is unavailable, persistence operations fail explicitly; the system does not claim durable success. If a remote host is unavailable after reservation, the attempt remains unresolved/pending or failed according to observed evidence and is not blindly retried.
9. **Malformed, empty, huge or malicious input:** IPC parsers require records, bounded identifiers/text/arrays, valid timestamps, enums and JSON. Foreign keys enforce channel/message organization consistency; invalid migration batches are atomic failures.
10. **Concurrent modification:** `BEGIN IMMEDIATE`, the primary key and the 5-second busy timeout serialize reservations. A second connection observes pending, replay or conflict rather than creating another reservation.

### Coupling and replacement

11. **Concrete dependencies:** `node:sqlite`, Electron IPC and legacy JSON are confined to main-process adapters. React/Nanostores and domain contracts do not import SQLite.
12. **Replacement interfaces:** `ConversationPersistencePort`, delivery ports and saved-session IPC are the stable seams.
13. **What breaks when components change?** Replacing storage requires schema/receipt migration; replacing Electron requires a new transport adapter; replacing the Gateway does not change local persistence as long as transcript and routing contracts are preserved.
14. **Single point of failure:** the local database file is a single point for this device. WAL prevents partial transaction visibility but does not provide backup, replication or protection from disk loss.

### User simplicity

15. **What does the user see?** The existing composer and transcripts continue to work, with history available after reload. No database schema or SQL is exposed in the UI.
16. **Is configuration direct?** Normal use needs no configuration. The database and legacy import paths have environment overrides for controlled deployments and verification.
17. **Can a non-technical user understand it?** Yes: messages remain available and repeated submissions are safely handled. Storage, fingerprints and reservation states remain implementation details.

### Honesty and maintenance

18. **Real limitations:** local-only bounded history, synchronous main-thread I/O, explicit recovery for stale pending receipts, no atomic remote/SQLite transaction, no backup/sync and no later-phase authorization or realtime claims. Environment-specific build and root-check failures remain documented.
19. **Omitted limitations:** none intentionally. In particular, a saved receipt does not prove exactly-once remote execution, and a durable `Presence` row does not imply live presence synchronization.
20. **Maintenance at 6/12/24 months:** six months mainly requires adapter and migration tests; twelve months may require receipt retention and a worker for larger histories; twenty-four months without those changes increases main-thread latency, storage growth and recovery burden. Versioned schema and ports keep those migrations localized.

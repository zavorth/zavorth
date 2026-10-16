# ADR-006 — Trilha Única de Auditoria Criptográfica

## Status
Accepted (Phase 5). Implemented in `src/domain/execution/infrastructure/proof/`
(`AuditHashChain.ts`, `SqliteAuditChainStore.ts`, `ChainedAuditLog.ts`).

## Context
Three audit surfaces coexisted without a common spine: the `ProofLedgerService`
(projection facade over receipts, in-memory + JSONL), the receipt SHA-256
integrity digests (`ReceiptIntegrityService`, visual receipts only) and the
transactional HMAC-signed ledger (`ZavorthTransactionApprovalLedgerService`,
payments only). A tampered receipt in one system was invisible to the others,
and no single view could replay `mandate -> envelope -> tool call -> receipt`.

## Decision
Evolve `ProofLedgerService`'s ecosystem with ONE hash-chained, HMAC-signed
SQLite trail — absorb, never duplicate:

- **Crypto core** absorbs both older patterns: stable-JSON SHA-256 digests
  (receipt-integrity pattern) + HMAC signatures with the central approval
  signing key (transactional-ledger pattern).
- **Chain layout**: strict monotonic `sequence`, `prevHash` (genesis block
  uses a fixed hash), timestamp, eventType, workspaceId, lineage and
  DLP-sanitized payload. `verifyChainIntegrity()` reports the exact first
  broken sequence.
- **I/O**: better-sqlite3 with `journal_mode=WAL` + `synchronous=NORMAL`.
  The hot path never blocks: appends land in an in-memory buffer flushed
  on microtask, with a guaranteed synchronous drain on `close()`.
- **DLP**: every payload is sanitized by the canonical secret redactor
  BEFORE hashing — the database never holds plaintext secrets.
- **Readers**: existing CLI/Control/Desktop readers keep working untouched;
  surfaces adopt the new `projectToReadModels()` projections phased per
  surface (owned by their lanes).

## Consequences
- Fraud (even 1 flipped byte) is located to the exact sequence.
- No fourth logging system exists; the three older systems keep their
  contracts and readers.
- better-sqlite3 was already a dependency; no new packages.
- better-sqlite3 calls are synchronous: throughput comes from the async
  buffer + WAL, not from threading. Very-high-frequency writers should
  batch via `insertBatch` (already used by flush).

## Deferred (out of Phase 5 scope)
- Migrating Control Web / Desktop / CLI readers to the new projections.
- Cross-restart trust-ledger persistence (unrelated ledger).
- Confidential-VM class remote attestation of the chain.

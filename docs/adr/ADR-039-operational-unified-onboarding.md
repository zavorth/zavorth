# ADR-039: Operational unified onboarding

- Status: accepted
- Date: 2026-11-23
- Author: OpenCode
- Scope: Phase 3 provider/vault, security, personalization, channels and first-mission operations

## Context

ADR-036 made onboarding resumable but deliberately persisted only intent. Phase 3 must perform real configuration without treating a draft, a client-supplied receipt or a simulated channel state as operational evidence. Credentials need a short-lived transport to existing secret stores, while retries and concurrent surfaces must not repeat external effects.

## Alternatives considered

1. **Mutate services from React and record the returned IDs.** Rejected: it bypasses scope, revision and idempotency checks and lets clients manufacture completion.
2. **Persist credentials in drafts so retries can recover them.** Rejected: drafts, browser storage, logs, request hashes and receipts are not secret stores.
3. **Run side effects before acquiring the repository lock.** Rejected: concurrent retries could repeat vault writes, channel setup or live model calls.
4. **Extend the canonical action/repository pipeline with asynchronous operational actions.** Selected.

## Decision

- `apply_step` configures provider, security, one manifest-backed channel or personalization. `execute_first_mission` runs a guided mission through the canonical live executor and independent verifier. The legacy `record_first_mission` is accepted only when the operational adapter can validate the referenced canonical execution and verification; an arbitrary pair of IDs is not evidence.
- Drafts remain non-secret. Only `operation.credential` and `operation.credentials` may carry secret values. These values are consumed by the operational adapter, excluded from the canonical request hash and never copied to state, evidence references, errors or receipts. Reusing an action ID with a different secret is therefore the same intent; deliberate rotation requires a new action ID.
- Repository replay lookup and revision checks happen before side effects. The asynchronous callback, including external effects and evidence validation, runs while the per-scope lock is held. The synchronous API rejects operational actions. A successful receipt is appended only after the operation and its postconditions succeed.
- Provider setup uses the existing encrypted provider secret store, YAML secret references and `writeProviderPreference()`. In-memory control-plane selection is not persistence. Security and personalization use their existing application services and are read back before success.
- Channel setup uses Integration Hub manifests and separates public answers from secret answers. Secret persistence must fail closed when encryption is unavailable. Phase 3 does not call runtime binding that writes secrets to `.env`. Configuration, health and unavailable support remain distinct states for every catalog entry.
- Guided mission IDs are mapped explicitly to prompt-only Killer missions. Exactly one selected-provider live pass without fallback is required, followed by `verifyZavorthMission()` using runtime/verifier evidence rather than executor claims. Onboarding execution receipts retain runtime digests and scalars, never response previews. Failed, blocked, fallback-inconsistent, inconclusive or dry-run executions cannot complete the step.
- Host-global operational adapters apply only to `local-user/default`. Other scopes fail explicitly rather than modifying host configuration under another identity.
- A crash after an external effect but before the state rename is not presented as an atomic distributed transaction. Canonical adapters must make retries safe by recognizing existing configuration/receipts. Drafts already saved remain resumable; failed operations receive no success receipt.

## Consequences

Positive:

- UI actions produce observable configuration and live execution through existing services.
- Concurrent retries cannot pass the replay/revision boundary simultaneously.
- Secret material has one transient direction into canonical stores and no persisted onboarding representation.
- Readiness remains derived from evidence rather than from a successful button click.

Negative:

- Holding a local file lock during a model call reduces concurrency and can make competing writers wait or time out.
- Filesystem, vault and provider calls do not provide distributed rollback. Partial effects require idempotent retry and honest post-read evidence.
- Host-global channels/providers cannot yet serve arbitrary subject/workspace scopes.

## Required challenge questions

1. **Simplest case:** selecting an already configured provider persists the active preference and passes only if fresh provider evidence is ready.
2. **Expected case:** a credential is sent once over the authenticated operation endpoint, stored encrypted, referenced from YAML and absent from the resulting JSON state and receipt.
3. **Partial failure:** if YAML or preference persistence fails after vault storage, no onboarding success receipt is written; retry reuses or safely replaces canonical configuration and revalidates it.
4. **Concurrent retry:** the first lock holder executes; a replay returns its receipt and a stale non-replay is rejected before any adapter call.
5. **Unavailable dependency:** vault encryption, provider readiness, channel support or a live model can block the operation. No dry run or plaintext fallback becomes success.
6. **Malicious input:** strict schemas reject unknown fields and non-secret public answers; client receipt IDs cannot establish mission completion; HTTP errors suppress received values.
7. **Scale:** this remains a local-first single-host design. Long model calls and file locks are not a distributed transaction or a multi-host coordination mechanism.
8. **Maintenance:** new operational steps require a typed operation, a canonical adapter and postcondition tests. New channels continue to come from manifests rather than frontend-specific credential maps.

## Verification path

- Contract tests for transient credentials, redacted request hashes, strict public answers and all supported channel IDs.
- Repository/application tests proving replay-before-effects, stale-rejection, lock coverage, failure without success receipt and scope isolation.
- Adapter tests for encrypted provider/channel secrets, active preference persistence, security/personalization read-back and no `.env` writes.
- Mission tests for dry-run/failure/executor-claim rejection and verified live receipts.
- Web/Desktop interaction tests plus focused typecheck, test, build and E2E gates, run sequentially with the Node heap capped at 3 GB.

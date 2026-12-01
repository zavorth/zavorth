# ADR-036: Resumable unified onboarding state

- Status: accepted
- Date: 2026-11-21
- Author: OpenCode
- Scope: Phase 1 backend, typed actions, persistence, read-only projections and HTTP contract

## Context

The existing lifecycle wizard, conversational setup and unified readiness projection can disagree about progress. The lifecycle file only knows four legacy steps, while personalization and provider readiness live elsewhere. A second progress file would make cross-surface resumption ambiguous. The new journey must cover installation, profile/provider/model/security/channels, conversational personalization and the first mission without treating a legacy completion flag as proof that the new journey is complete.

Phase 1 deliberately excludes visual implementation and provider/channel mutations. Credentials remain in their existing secret boundaries and never enter drafts, receipts or transcripts.

## Alternatives considered

1. **Add a separate unified progress store.** Rejected: it would create a second answer to the same onboarding question and require continuous dual-write reconciliation.
2. **Keep persisted state v1 and infer every new step on each read.** Rejected: defer/skip decisions, safe drafts, idempotent retries and first-mission references could not be resumed faithfully.
3. **Introduce a general workflow engine.** Rejected: a fixed catalog and discriminated actions cover the requirement with substantially less code and operational risk.
4. **Version the existing aggregate and repository, persist intent and derive readiness.** Selected.

## Decision

- `OnboardingLifecycleAggregate` and `JsonOnboardingRepository` remain canonical.
- Persisted state v2 adds `scope { subjectId, workspaceId }`, `revision`, journey intents, non-secret drafts, a first-mission receipt reference and compact action receipts. Legacy fields remain as compatibility data.
- v1 is migrated lazily in memory. Reads do not rewrite it; the first successful mutation writes v2. There is no dual-write. In the default workspace, a historically valid `learning/users/<subject>` file is a read fallback when the canonical path is absent. Fallback directory names must match the subject exactly, preventing case-fold inheritance on Windows; canonical writes remain on controlled or hashed paths. Migration accepts only JSON objects, exact field types, valid timestamps and consistent `status`/`completed` values. Coercions and contradictory completion states are rejected as corruption, and a completed legacy file without an explicit profile no longer invents a `personal` selection.
- `ZavorthFirstRunHumanOnboardingService` is a compatibility view over the same aggregate and repository. Its writes use the canonical lock, preserve all v2 journey/receipt fields, synchronize legacy surface/locale/start evidence into the journey and never serialize a v1 downgrade.
- Legacy `completed`, `step` and `linkedProvider` never prove unified readiness. A valid legacy profile is a selection; a linked provider is only a hint.
- Provider, security and personalization readiness are derived from read-only evidence ports. The persisted journey stores user intent, not cached readiness. The local adapter's host-global sources apply only to `local-user/default`; other scopes require a scope-aware evidence adapter and remain non-ready instead of inheriting host identity or configuration.
- `deferred` is reversible and does not satisfy a requirement. `skipped` is explicit opt-out and is only accepted for optional channels. Neither blocks unrelated steps.
- Typed actions are `start`, `select_profile`, `save_draft`, `defer_step`, `skip_step`, `record_first_mission` and `reset`. There is no generic `complete_step` or client-supplied `blocked` state.
- Every mutation has `actionId`, `expectedRevision` and a canonical request hash. Receipt lookup precedes revision validation. Matching retries return the current projection with `replayed: true`; reused IDs with different payloads fail.
- A per-scope lock file protects read/check/mutate/write across repository instances and processes. Each lock has an unguessable ownership token and only that owner may remove it. The asynchronous API waits with timers; the synchronous compatibility API fails immediately under contention instead of blocking the event loop. Age alone never authorizes stale takeover, so an orphaned lock requires explicit operator recovery.
- Controlled lowercase legacy paths remain stable. Every other subject/workspace directory derives from a SHA-256 digest of the exact scope identifier, avoiding traversal, Windows reserved names, trailing-dot and case-fold collisions.
- Atomic rename protects readers from partial files; it is not used as a substitute for concurrency control. Missing state creates a new aggregate. Malformed, unsupported or corrupt persisted state raises an explicit persistence error and is never replaced silently.
- `/api/onboarding/unified` exposes authenticated GET and strictly validated POST. Management authentication is the administrative authority allowed to select a subject/workspace scope.
- The journey contract contains stable IDs, statuses, drafts and action descriptors. Locales are validated and canonicalized through `resolveLocaleTag()`, covering the 37-entry registry and its aliases. Surface-local translations remain outside the domain, so no locale is privileged.
- Provider drafts require a stable identifier from the searchable provider catalog. Channel drafts retain catalog IDs but produce one compact hashed receipt reference. Mission evidence references are hashed as well.
- Strict field schemas and a credential-material policy reject secret-shaped values in identifiers, answers, drafts, legacy linked-provider fields and receipt references. Persisted drafts and mission receipts retain only the non-secret values needed for resumption; hashed evidence references are not a substitute for input validation. Secret-shaped values are not logged by the onboarding policy. This is a preventive boundary, not a claim that every possible high-entropy string can be classified perfectly.

## Consequences

Positive:

- One resumable source of progress across surfaces.
- Legacy APIs and snapshots remain available while unified completion stays honest.
- Provider/channel setup can be deferred without blocking personalization.
- Retry, stale revision and corruption behavior are observable and testable.
- Storage and evidence implementations can be replaced behind repository and projection ports.

Negative:

- v2 is larger than v1 and requires a strict migration boundary.
- File locking is appropriate for a local-first single host, not a distributed multi-host database.
- The first-mission action records an executor-issued receipt reference; Phase 1 does not execute missions or independently validate receipt authenticity.
- Evidence can change between two reads; projections are fresh observations, not cached guarantees. Non-host scopes remain non-ready until scope-aware evidence adapters are supplied.
- Avoiding unsafe stale takeover means a crashed writer can leave a lock that requires explicit recovery. The synchronous compatibility API reports contention immediately; the HTTP API waits only for a bounded interval.

## Reversal cost

- **JSON repository to SQLite/Postgres:** medium. Implement the same scoped load and atomic mutation port; domain actions and HTTP contracts remain unchanged. A one-time v2 importer is required.
- **Evidence adapters:** low. Replace provider/security/personalization ports without changing persisted intent.
- **Journey action vocabulary:** medium. Additive actions are cheap; renaming persisted action kinds requires migration.
- **Return to v1:** high after unified drafts/receipts are used because v1 cannot represent them. v2 files must be exported deliberately rather than silently downgraded.
- **Locking strategy:** medium. Replace repository transaction machinery when moving to a transactional database; no API change is expected.

## Verification path

- Aggregate/service behavior: profile selection after legacy completion, safe drafts, defer/skip, evidence-derived readiness and unrelated-step progress.
- Repository behavior: lazy v1 migration, v2 round-trip, scope isolation, corruption refusal, stale revisions, cross-instance exclusion and replay-before-revision.
- HTTP behavior: management auth, malformed/unknown payloads, credential-field rejection, 409 conflicts and current-projection replay.
- Compatibility: existing onboarding suites plus typecheck, lint and AI Gateway checks.

## Required challenge questions

### Purpose and necessity

1. **What real problem is solved, and is it what the user needs?** It removes contradictory progress and lost resumable intent. That is necessary before another frontend consumes onboarding.
2. **Is there a simpler equivalent?** Separate stores and a workflow engine were considered; evolving the canonical aggregate with a fixed action catalog is the smallest design that preserves all requirements.
3. **Is the complexity premature?** Scope, revision and idempotency are immediate cross-surface requirements. No generic dependency graph, rule engine or distributed coordinator is introduced.

### Use cases and limits

4. **Simplest case:** one subject, one default workspace and one profile action creates v2 revision 1 and can be read back.
5. **Expected case:** a user selects a profile on Web, saves provider/model and personalization drafts, defers channels and resumes in chat without losing intent.
6. **Most extreme case:** very large drafts, receipt histories and many scopes can exhaust memory/disk or slow synchronous JSON reads. Inputs are size-bounded, receipts are capped, and oversized histories require a database-backed repository rather than unbounded JSON growth.
7. **10x or 100x load:** synchronous local JSON I/O and lock queues will degrade and eventually reject lock acquisition. This design does not claim server-scale throughput; a transactional repository is required for that workload.
8. **Critical dependency unavailable for minutes/hours/days:** provider/security/personalization evidence can be unavailable or stale; the projection reports non-ready/attention rather than inventing success. State remains resumable. If the state volume itself is unavailable, reads and mutations fail explicitly.
9. **Malformed, empty, huge or malicious input:** HTTP Zod schemas and domain validation bound strings, arrays and drafts; unknown fields are rejected. Credential-shaped values are refused in persisted text, provider IDs must belong to the catalog, and locale aliases become canonical registry tags. Filesystem errors are surfaced.
10. **Concurrent modification:** one writer per scope holds the lock; revision changes reject stale writers. Different scopes use independent locks and paths. Synchronous callers fail fast on contention, while asynchronous callers wait without blocking the event loop.

### Coupling and replacement

11. **Concrete dependencies:** JSON/filesystem locking is confined to the repository; provider doctor, security preset inspection and personalization files are behind evidence adapters; Next.js is confined to the route.
12. **Replacement interfaces:** repository mutation/load methods, evidence inspection and typed application commands are the stable seams.
13. **What breaks when components change?** Replacing storage requires a v2 importer and transaction implementation. Replacing evidence services requires adapter changes only. Replacing Next.js requires only HTTP composition changes.
14. **Single point of failure:** the local state volume is a single point for a host. Atomic writes and explicit corruption errors prevent silent loss, but do not replace backups or multi-host replication.

### User simplicity

15. **What does the user see?** Surface-specific screens for technical setup and chat for identity/preferences. The backend exposes stable step/action IDs rather than storage or locking details.
16. **Is configuration direct?** Searchable provider/channel catalogs remain outside chat; Phase 1 accepts only selections and non-secret drafts. No manual file editing is requested.
17. **Can a non-technical user understand it?** The UI can translate a small fixed set of steps and actions into any supported locale; the user is not asked to understand revisions, CAS or evidence ports.

### Honesty and maintenance

18. **Real limitations:** local JSON persistence, bounded asynchronous lock waiting, fail-fast synchronous contention, explicit recovery for orphaned locks, capped in-file replay receipts, no multi-host coordination, no provider/channel mutation and no mission execution in Phase 1. Host-global evidence cannot complete non-host scopes; scoped adapters are required. First-mission receipt references are not independently authenticated here, and secret-pattern screening cannot prove that every arbitrary string is non-sensitive.
19. **Omitted limitations:** none intentionally. In particular, atomic rename alone was not treated as concurrency control, and a receipt reference is not presented as cryptographic proof.
20. **Maintenance at 6/12/24 months:** six months mainly requires adapter and test maintenance; twelve months may require storage migration if scope/history grows; twenty-four months without migration would make JSON history and compatibility increasingly costly. Versioned state, fixed actions and replaceable ports keep those costs localized.

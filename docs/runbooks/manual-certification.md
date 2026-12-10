# Manual Certification and Service-backed CI

Status verified against the tree on 2026-12-10. This page records, honestly,
what runs automatically, what needs a real machine, and what is still missing.
Nothing here claims live certification that has not been executed.

## Status of the four infrastructure items

### 1. Testcontainers for PostgreSQL/Redis — NOT adopted (no consumer yet)

- There is no `@testcontainers/*` dependency and no PostgreSQL/Redis client
  (`pg`, `redis`, `ioredis`) in `package.json`. Production persistence is
  SQLite via `better-sqlite3` (canonical `Database`); the only
  `DATABASE_URL`/`REDIS_URL` in the tree are empty placeholders in
  `deploy/k8s/secret.yaml`, and `deploy/docker-compose.prod.yml` runs a
  single Zavorth service with no database sidecars.
- Adding Testcontainers today would test nothing: there is no PostgreSQL or
  Redis code path to exercise. Dead test infrastructure only slows CI.
- **Adoption trigger:** the first real PostgreSQL (or Redis) store. At that
  point add `@testcontainers/postgresql` (and/or `@testcontainers/redis`)
  as devDependencies, gate the suites behind an opt-in env flag so unit
  lanes stay Docker-free, and keep the GitHub Actions `services:` lane
  below for CI parity.

### 2. GitHub Actions services (multi-host contracts) — ADDED, manual/nightly only

`.github/workflows/integration-services.yml` (never on the PR gate):

- `postgres-redis-services`: boots real `postgres:16-alpine` and
  `redis:7-alpine` as job services with healthchecks, then runs a real
  `SELECT 1` through `psql` and a real `PING` through `redis-cli`.
  This proves the services answer on a GitHub runner; it does not certify
  any Zavorth PostgreSQL/Redis code, because none exists yet (item 1).
- Triggered by `workflow_dispatch` and a nightly cron. Promote a job into
  `.github/workflows/ci.yml` only when production code actually consumes
  the service and the lane is fast/stable.

### 3. Firecracker / WSL / SSH / cloud — REQUIRES MANUAL CERTIFICATION

These targets need infrastructure a standard hosted runner does not have
(KVM, WSL2 on Windows, a reachable SSH host, cloud credentials):

- `.github/workflows/manual-certification.yml` is **dispatch-only**. Pick a
  target (`docker`, `firecracker`, `wsl`, `ssh`, `cloud`, `all`) and a
  runner label. Dispatch it on a self-hosted runner that has the real
  infrastructure (for example a label such as `self-hosted` on a bare-metal
  Linux box for Firecracker/KVM, or a Windows runner with WSL2).
- The job probes presence (daemon/binary/`/dev/kvm`/secret configured) and
  fails loudly, listing every unavailable requested target in the step
  summary. It never prints secret values. A failure means "this runner
  lacks the infrastructure", not "the code regressed".
- Runtime-side readiness already exists: `IsolationProbeService`
  (`src/domain/execution/isolation/IsolationProbeService.ts`, Stage 2.6)
  probes each isolation kind, and `IsolationPlaneManagerService.prepare()`
  fails closed on failed required probes. The manual workflow is the
  outer gate; the probes are the per-kind evidence.
- Until a target passes on such a runner, its status stays
  **requires manual certification** — never "certified by CI".

### 4. Node Mesh testing split — unit DONE, live smoke KNOWN-BROKEN

- **Unit (mock/file-based): done.** `npm run test:nodes:unit` runs the ten
  Node Mesh suites (`NodeRegistryService`, `NodeHeartbeatService`,
  `NodeInvokeService`, `NodePairingService`, `NodeInvocationStoreService`,
  `NodeMeshRecoveryService`, `LiveNodeRegistryService`,
  `ZavorthNodeMeshService`, `ZavorthControlNodeMeshTransport`,
  `node-mesh-host`): 49 tests passed locally on 2026-12-10, in ~5 minutes.
  That runtime is why they live in the separate
  `integration-services.yml` lane instead of the per-PR gate — and why they
  were previously invisible: `tests/application/**` belonged to no
  `run-jest-ci-groups` group. If they stay fast and green, promote them
  into `.github/workflows/ci.yml` (e.g. the platform job).
- **Integration (live, real HTTP): implemented but currently broken.**
  `npm run test:nodes:smoke` (`npx tsx scripts/node-mesh-smoke.ts`, restored
  to `package.json` — `scripts/smoke-suite.mjs` already referenced it)
  boots a real control service plus a headless host and a mobile companion.
  On 2026-12-10 it booted for real and failed at the first pairing call:
  `Web app not connected to the main gateway yet.`
  (`src/domain/surface/application/WebAppService.ts`). The smoke still
  targets `/api/web/nodes/*`, while the passing transport suites use the
  control routes (`/api/node-mesh/*`) with injected services.
  The CI lane runs it with `continue-on-error` plus a loud step summary so
  the breakage stays visible. **Fix path:** rewire the smoke to the current
  control routes (or connect the web app to the gateway during smoke
  setup, mirroring production composition), then remove `continue-on-error`.
  Do not treat a green-but-ignored smoke job as certification.

## What runs where

| Lane | Trigger | Covers |
| --- | --- | --- |
| `.github/workflows/ci.yml` | PR / push to main | Build, typecheck, grouped unit/contract suites (SQLite in-process) |
| `.github/workflows/integration-services.yml` | manual + nightly cron | PostgreSQL/Redis service containers, Node Mesh unit lane, Node Mesh live smoke (known-broken) |
| `.github/workflows/manual-certification.yml` | manual dispatch only | Firecracker / WSL / SSH / cloud / Docker presence on a runner with real infra |

## Operator checklist to certify a manual target

1. Prepare a runner with the infrastructure: KVM for Firecracker, WSL2 for
   WSL, network reachability plus the `ZAVORTH_SSH_TARGET_HOST` secret for
   SSH, cloud credential variables for cloud, a working Docker daemon for
   Docker.
2. Dispatch **Actions → Manual Certification** with the target and that
   runner's label.
3. Read the step summary: any listed target that is "UNAVAILABLE" is not
   certified — fix the runner, not the workflow.
4. Record the run (date, runner, target) in the release notes. Absence of
   a record means the target remains uncertified.

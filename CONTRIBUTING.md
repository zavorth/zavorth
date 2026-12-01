# Contributing to Zavorth

Thanks for helping make Zavorth better.

## Ground rules

1. **No secrets** — never commit keys, tokens, `.env`, or private workspaces.
2. **Small PRs** — focused changes review faster and land safer.
3. **Honest status** — don’t claim a channel/provider is live unless it is.
4. **Trust model** — preserve preview / approval / receipt paths for risky work.

## Dev setup

```bash
git clone https://github.com/zavorth/zavorth.git
cd zavorth
npm install
```

Useful checks:

```bash
npm run runtime:check          # TypeScript noEmit
npm run test:ci:security       # security CI group
npm run test:ci:channels       # channels CI group
```

## Running tests

The Jest suite is split into groups (`scripts/run-jest-ci-groups.mjs`). Groups are
classified as **fast** (light, parallel) or **slow** (boot real HTTP/SQLite, run
in-band). Use the lane that matches your feedback loop:

```bash
npm run test:fast              # all fast groups — the default local loop
npm run test:slow              # heavy groups (runtime-agent, platform, domain-services, ...)
npm run test:changed           # only tests touching files you modified
npm run test:groups            # list every group with its fast/slow lane
npm run test:group security    # run a single group by id
npm run test:group fast        # same as test:fast
npm run test:group slow        # same as test:slow
```

`npm test` still runs every group sequentially (the full CI matrix). Prefer
`test:fast` during development and let CI run the slow lane on pull requests.

### App and package tests (Vitest/Bun)

Test runners outside the root Jest groups are handled by
`scripts/run-app-tests.mjs`. It inspects each target before running and skips the
ones that are not runnable instead of failing the whole invocation. Requesting a
single blocked target with `--app` fails so CI cannot report a false success:

```bash
npm run test:apps              # run every runnable app/package test target
npm run test:apps:list         # inventory with per-target readiness (cheap, no tests run)
node scripts/run-app-tests.mjs --app=desktop-legacy   # run a single target
```

Current targets:

| Target | Runner | Notes |
|--------|--------|-------|
| `desktop-legacy` | Vitest (`ui` + `electron` projects) | Install app deps first: `npm install --prefix apps/zavorth-desktop-legacy` |
| `code-cli` | `bun test` | Requires Bun on PATH |
| `cockpit` | Vitest project matrix | Blocked until the `test/` directory is restored (work in progress on another front) |

The CI runs a dedicated `test-apps` job that installs the desktop-legacy
dependencies and runs its Vitest suite; `release-check` depends on it. The
inventory step (`test:apps:list`) also runs in CI so the readiness of every
target is visible on each pull request.

### Fast Jest config

`jest.config.fast.js` extends the base config and drops the explicit slow lanes
(`tests/e2e/`, `tests/integration/`, `tests/benchmarks/`), with an aggressive 10s
per-test timeout so a slow test fails loudly instead of stalling the loop:

```bash
npm run test:fast:jest         # run the fast config directly in Jest
npm run test:fast:jest -- path/to/File.test.ts
```

Use `test:fast` (group runner) when you want each fast group's own rules; use
`test:fast:jest` for the quickest direct Jest invocation.

### Affected tests, shards and CI caches

Pull requests use Jest's dependency graph to run only tests related to the
changes since the merge base with the PR base. The checkout fetches full Git
history, and groups or shards without matching tests pass as empty selections.
If the merge base cannot be resolved, the runner warns and executes the full
selection instead of reporting a false success. Pushes to `main` and manual
`workflow_dispatch` runs always execute the full grouped suite.

The same selection is available locally when the base exists in your clone:

```bash
node scripts/run-jest-ci-groups.mjs --changed-since=origin/main
node scripts/run-jest-ci-groups.mjs --group=platform --shard=1/2
node scripts/run-jest-ci-groups.mjs --group=platform --shard=2/2 --cache-directory=.cache/jest
```

`--shard=<index>/<count>` uses one-based Jest shards within one group. CI splits
`runtime-agent`, `domain-services`, `zavorth-control` and `platform` into two
jobs each, with `fail-fast: false`; their former unsharded CI steps were removed.
The grouped suite also assigns `src/ai-gateway`, `src/domain`, `devtools/` and
the remaining source tests to explicit groups, so every configured Jest root is
covered.

CI caches Bun's global download cache (never `node_modules`) and a per-job or
per-shard Jest cache under `.cache/jest`. Timing reports record `full`,
`affected` or `full-fallback`, the requested/resolved bases and the shard. The
environment equivalents are `ZAVORTH_JEST_CHANGED_SINCE`,
`ZAVORTH_JEST_SHARD` and `ZAVORTH_JEST_CACHE_DIRECTORY`.

### Test time ratchet

`scripts/test-time-ratchet.mjs` fails when a group exceeds its declared
wall-clock budget. Budgets live in `config/test-time-ratchet.json`: fast groups
use the 300s default or per-group overrides; slow and sharded groups are checked
only when an explicit budget is configured.

```bash
# 1. measure the fast lane and write a report
node scripts/run-jest-ci-groups.mjs --fast --report=coverage/test-time-report.json

# 2. check every fast group against its budget
npm run test:time-ratchet

# refresh budgets from the last report (adds ~25% headroom)
node scripts/test-time-ratchet.mjs --report=coverage/test-time-report.json --update-baseline
```

If a fast group goes over budget, move its slow tests to the slow lane or split
the group; only refresh budgets when the growth is expected. Baseline refresh is
restricted to complete, unsharded reports and preserves slow/shard budgets.

### Test governance and metrics

Every CI Jest invocation writes a timing report below `coverage/test-time`
when `ZAVORTH_JEST_REPORT_DIR` is set. Jobs upload these reports as
`jest-metrics-*` artifacts, including after failures, and the informational
`test-metrics` job publishes a consolidated summary. The nightly
`Test Governance` workflow runs the complete suite, checks all declared budgets
and retains raw reports and summaries for 90 days. GitHub's normal failed-run
notification is the alert channel.

To consolidate reports downloaded from one or more runs into trends and status
transitions:

```bash
node scripts/test-metrics.mjs --input=artifacts/jest-metrics --output=artifacts/test-metrics-summary/summary.json
```

Only complete full or full-fallback executions participate in duration trends.
Affected runs remain visible in totals but are not compared as equivalent
suites. A pass/fail transition is investigation evidence, not automatic proof
of flakiness.

The ownership gate uses Jest's own discovery and requires exactly one group per
test:

```bash
node scripts/audit-jest-group-coverage.mjs
# Offline/fixture form: node scripts/audit-jest-group-coverage.mjs --files=<json-array> --output=<report>
```

Missing or duplicate ownership fails the build. The desktop exclusion already
present in the runner is explicitly listed in `config/test-ownership.json`
with an owner and expiration; it remains visible as an exemption and never
counts as owned coverage. Expired exemptions fail. New test directories must be
assigned deliberately instead of receiving a silent catch-all exemption.

`config/flaky-tests.json` records temporary quarantines. Every entry requires
`testPath`, `owner`, `reason`, `addedAt` and `expiresAt`. Validate it with:

```bash
node scripts/check-flaky-test-registry.mjs
```

Quarantine never skips or retries a test. Expiration requires fixing the test,
removing the record, or consciously renewing it with fresh evidence; duplicate
and expired records fail the build and nightly run.

When governance fails, start with the artifact summary and the raw report for
the affected group/shard. Assign missing tests or remove duplicate ownership,
investigate status transitions before registering flakiness, and adjust budgets
only from complete measured evidence.

Desktop app (optional):

```bash
cd apps/zavorth-desktop
npm install
npm run dev
```

## Pull requests

- Describe **what** changed and **why**
- Link related issues
- Note how you verified (commands + results)
- Update docs when public CLI / security / UX contracts change

## Issue reports

Use the issue templates when possible:

- Bug report
- Feature request
- Security hardening (non-sensitive suggestions only)

For real vulnerabilities, see [SECURITY.md](SECURITY.md).

## Code style

- TypeScript-first in `src/`
- Prefer clear names over clever abstractions
- Keep public CLI surface documented (`zavorth product commands`)

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).

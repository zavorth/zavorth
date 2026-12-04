# Portable test governance

The test-governance tools turn sanitized Jest reports into durable history and an
agent-readable diagnosis. JSON is authoritative; Markdown is a projection for
review. Analysis is always report-only and never changes budgets, shards,
quarantines, test selection or source code.

## Local analysis

Run a group with an execution report, then analyze a directory of reports:

```sh
npm run test:ci -- --group=api --report=coverage/test-time/api.json
npm run test:governance -- --provider=filesystem --input=coverage/test-time
```

The default output paths are:

- `coverage/test-governance/history.json`: deduplicated observations, file
  profiles, conflicts, retention and discard counters;
- `coverage/test-governance/analysis.json`: findings, data quality and advisory
  recommendations;
- `coverage/test-governance/brief.md`: the human- and agent-readable review
  brief.

Filesystem observations are informational and remain untrusted, even if a JSON
payload claims to come from GitHub. A missing input directory is an error.
Malformed artifacts are excluded and identified in `input.rejected` findings.
The CLI exits with status 2 when neither valid current reports nor retained
observations remain.

## Trusted GitHub history

The nightly workflow uses the GitHub provider. The same operation is available
locally when `gh` is authenticated with permission to read Actions artifacts:

```sh
node scripts/test-governance/cli.mjs analyze \
  --provider=github \
  --repository=OWNER/REPOSITORY \
  --input=coverage/test-time
```

Only completed, successful `main` runs from `push`, `schedule` and
`workflow_dispatch` are eligible durable evidence. Pull requests, feature
branches, unsuccessful runs and local files are not promoted to trusted history.
GitHub API calls are read-only. Current reports become trusted only when the
GitHub Actions environment matches the API-verified run identity and the full
suite plus time-ratchet steps have passed. The current run is excluded from
downloaded history.

Run-limit, missing, expired and oversized artifact losses are counted in
`dataQuality.discarded`. Invalid downloaded inputs remain visible as
rejected-input findings.

The nightly artifact `nightly-test-history` contains only `history.json`,
`analysis.json` and `brief.md`. Downloaded inputs are not recursively uploaded.
Remote history remains subject to GitHub artifact retention.

## Budgets and shard review

Check declared budgets without changing them:

```sh
node scripts/test-time-ratchet.mjs --report=coverage/test-time/jest-groups.json
```

Generate an advisory baseline analysis:

```sh
node scripts/test-time-ratchet.mjs \
  --report=coverage/test-time/jest-groups.json \
  --update-baseline \
  --suggestion-output=coverage/test-time-baseline-suggestion.json
```

`--update-baseline` is a compatibility alias for report-only analysis. It never
writes `config/test-time-ratchet.json`. A suggestion requires at least five
complete, passed, approved, unsharded trusted samples within 30 days and uses
p95 plus 10%, rounded up to 30 seconds. Apply any accepted value through a
separate human-reviewed configuration change.

Shard recommendations use deterministic longest-processing-time estimates and
remain advisory. Only trusted, passed file timings linked to full, complete
observations in the current trusted shard shape are eligible; local, affected
and checkpoint timings cannot redefine that shape or feed LPT. Native Jest
sharding does not consume the proposed assignment; there is no automatic
sequencer, retry or quarantine. Oversized assignments are rejected rather than
emitted with files omitted.

## Desktop adoption

Desktop Jest discovery and execution are separate commands:

```sh
npm run test:desktop:inventory
npm run test:desktop:canary
```

The inventory writes `coverage/desktop-test-inventory.json` without running the
discovered tests. The canary runs only the allowlist in
`config/test-governance/desktop-canary.json` and writes
`coverage/test-time/desktop-canary.json`. The command exits nonzero on failure;
CI keeps that outcome advisory with an explicit warning and always uploads the
evidence.

Expansion requires human review of the configured promotion criteria, including
ten trusted complete runs, no timeouts, declared-budget compliance and full
ownership. The broad desktop exclusion and historical Jest ignore patterns stay
in place until that evidence exists. Playwright E2E remains a separate lane.

## Contracts, privacy and limits

- `config/test-groups.json` is shared by the runner and ownership audit.
- `config/test-governance/policy.json` defines trust, retention, recommendation
  thresholds and input/output ceilings.
- `contracts/test-governance/` contains the versioned JSON Schemas.
- Execution reports retain only relative test path, status, duration and test
  counts per file. Raw logs, stack traces, stdout and environment values are not
  collected.
- Group observations expire after 90 days. File profiles expire after 14 days
  and retain at most five samples per file.
- Conflicting identities are excluded from recommendations. Derived collections
  are bounded deterministically; omitted findings, recommendations, conflicts,
  evidence and discard reasons are represented by explicit discard counters.

See [ADR-040](adr/ADR-040-portable-test-governance-evolution.md) for the
architectural decisions and trust boundaries.

# ADR-038: Affected and sharded Jest CI

- Status: accepted
- Date: 2026-11-21
- Context: root Jest groups and `.github/workflows/ci.yml`

## Context

Pull requests ran every Jest group even for narrow changes, while the largest
groups ran sequentially and dependency/test transforms were not cached. Using
`--onlyChanged` in a clean hosted checkout would not describe the PR delta, and
a shallow checkout cannot reliably resolve its base.

## Alternatives considered

1. Keep the full PR suite. Rejected: it preserves the avoidable feedback cost.
2. Build a repository-specific source-to-test mapper. Rejected: it would
   duplicate Jest's dependency graph and require a second correctness contract.
3. Cache `node_modules`. Rejected: native rebuilds and install scripts make the
   package download cache a safer boundary.
4. Use native Jest affected selection and shards, with full-suite fallbacks.
   Chosen.

## Decision

Resolve `git merge-base <pr-base> HEAD` from a full-history checkout and pass
that commit to Jest as `--changedSince`. Empty affected groups and empty shards
use `--passWithNoTests`. Failure to resolve the base selects the full suite and
is recorded as `full-fallback`, never as an empty successful run.

Shard `runtime-agent`, `domain-services`, `zavorth-control` and `platform` into
two CI jobs each. Keep `main` and manual grouped runs complete and unsharded as
the canonical full-suite evidence. Assign tests under `src/` and `devtools/`
to explicit groups so grouped coverage includes every configured Jest root.

Cache only Bun's global package cache and Jest's transform cache. Bun keys use
the lockfile; Jest saves per commit and restores the latest matching job/shard.

## Consequences

- PR feedback scales with related tests rather than always paying the full
  suite cost, while unavailable history fails safe to a full run.
- Affected selection inherits Jest's static dependency-graph limitations;
  periodic/full `main` evidence remains mandatory.
- Eight heavy-group jobs replace four sequential heavy steps. Cache is an
  optimization only and never participates in correctness decisions.
- Shard timing reports are not comparable with whole-group fast-lane budgets;
  the time ratchet continues to consume complete, unsharded fast reports.

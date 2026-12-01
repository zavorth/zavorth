# ADR-039: Test governance and metrics

- Status: accepted
- Date: 2026-11-21
- Context: Jest group ownership, timing reports and scheduled CI

## Context

Fast local execution and sharded CI do not prevent long-term regressions by
themselves. Test files could remain outside every group, slow groups had no
budgets, failures lacked retained timing evidence and temporary exclusions had
no owner or review deadline.

## Alternatives considered

1. Add an external metrics database. Rejected for now: it introduces credentials
   and operational state before artifact-based evidence proves a need.
2. Use retries and silent skips for flaky tests. Rejected: both can convert a
   product regression into a green run.
3. Keep timing output only in job logs. Rejected: logs make cross-run comparison
   and failure investigation unnecessarily difficult.
4. Retain structured artifacts and make ownership/quarantine explicit. Chosen.

## Decision

Every Jest runner invocation can emit a structured report with run context,
selection mode and per-group timing/status. CI uploads reports from each job,
including failed jobs, and an informational job aggregates them. A nightly
workflow runs the complete suite and declared time budgets, retaining raw and
consolidated artifacts for 90 days.

The ownership audit consumes Jest's discovered test list and the runner's group
definitions. Missing or duplicate owners fail. A pre-existing desktop exclusion
is recorded as a visible, owned, expiring exemption rather than being counted as
coverage.

The flaky-test registry requires an owner, reason and expiration. It never skips
or retries tests. Metrics compare only complete executions; affected runs are
excluded from duration trends. Status transitions require investigation and are
not automatically labelled flaky.

## Consequences

- Governance failures point to a JSON artifact and a concrete owner/path.
- Historical analysis uses downloaded artifacts from multiple runs; no external
  service or credential is required.
- The desktop exemption must be resolved or consciously renewed by its deadline.
- Slow and shard budgets are explicit and preserved during fast-baseline updates.
- Metrics aggregation is informational and never replaces the original test
  gates or turns a failed suite green.

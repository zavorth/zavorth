# ADR-040: Portable historical test governance

- Status: accepted
- Date: 2026-11-21
- Context: cross-run evidence, agent-readable diagnosis and gradual desktop adoption
- Complements: ADR-039

## Context

Single-run Jest timing reports cannot support reliable trends, shard proposals or
baseline review. CI also needs evidence that an agent can inspect without raw
logs, secrets or autonomous repository changes. Desktop tests require staged
adoption rather than removal of a broad exemption before evidence exists.

## Alternatives considered

1. Add a database, dashboard, AI service or second CI provider. Rejected: the
   approved scope needs portable evidence, not another operational service.
2. Apply generated budgets, quarantines or shard maps automatically. Rejected:
   optimization must not hide regressions or change test selection silently.
3. Introduce a custom Jest sequencer immediately. Rejected: an advisory LPT map
   provides evidence first without changing native Jest distribution.
4. Use versioned JSON contracts and deterministic core rules with GitHub and
   filesystem adapters. Chosen.

## Decision

Execution report v2 records expected scope, run attempt, completion state and
sanitized per-file metrics. The runner checkpoints after every group. Versioned
JSON Schemas validate bounded inputs; a compatibility reader normalizes v1
reports without accepting unknown future versions.

Durable history merges only completed, successful, trusted `main` runs from
`push`, `schedule` and `workflow_dispatch`. Current reports require a matching GitHub Actions
environment, API-verified run provenance and successful
full-suite/time-ratchet outcomes; artifact metadata cannot declare its own
trust. Pull-request and local filesystem
observations remain visible but are not trusted evidence for durable
recommendations. Attempt-aware identities are SHA-256 hashed and deduplicated;
conflicting identities are excluded from recommendations. Group observations expire after 90 days. File
profiles expire after 14 days and retain at most five samples per file.

Baseline suggestions require complete, passed, unsharded trusted executions and
at least five samples in 30 days. They use p95 plus 10%, rounded to 30 seconds.
Shard recommendations use deterministic LPT, require sufficient per-file
samples linked to trusted full complete observations and remain advisory. The
current shard shape also comes only from eligible trusted observations. Neither
path mutates configuration or code.
Oversized shard maps are rejected instead of omitting files from an assignment.

Input and derived output collections have explicit policy and schema ceilings.
Truncation is deterministic and counted in data-quality discard evidence;
conflict quarantine still considers all hashes before serializing a bounded
projection. Diagnostic text is control-sanitized and length-bounded. Raw logs,
stack traces, stdout and environment values are not collected.

GitHub access is read-only through `gh`, with `actions: read` and without
persisted checkout credentials. Filesystem analysis works offline and reports
its lower trust explicitly. Desktop progresses through inventory, an advisory
canary and evidence-based expansion; Playwright E2E remains a separate lane.

## Consequences

- JSON is authoritative; Markdown is a deterministic agent-friendly projection.
- Facts, hypotheses, evidence and proposed checks remain distinguishable.
- Missing, malformed, conflicting or insufficient data is visible, never
  converted into a confident recommendation or a green product test result.
- Remote history still depends on GitHub artifact retention and authorized CI
  publication. Offline analysis cannot establish remote workflow behavior.
- Existing budget gates remain unchanged until a human reviews a suggestion.

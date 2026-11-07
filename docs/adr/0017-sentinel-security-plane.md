# ADR: the sentinel security plane - boundary, memory, liveness, coverage, correlation

- Status: accepted (phases 1-4 implemented; phase 5 accepted, see status)
- Date: 2026-11-06 / 2026-11-07
- Author: audit session (branch `checkpoint/env-boundary-repair`)

## Context

The sentinel is the agent's security authority: it watches for taint, containment
breaches, tool abuse, and it can kill the agent. Three capabilities existed and
were never connected - the out-of-process supervisor, the `ZAVORTH_SENTINEL_IN_PROCESS`
escape documented only in a comment, and the persona egress gate. The result was
a security authority that ran inside the process it was supposed to police, with
a domain allowlist nothing read, and violations that died with the process.

Investigation also established what the obvious fix was not: there is no persona
fetch path. The LLM providers use the OpenAI SDK, whose transport is the global
`fetch`; 189 call sites call `fetch` directly; and `executePersonaEgress` had
exactly one occurrence in `src` - its own definition.

## Decisions, in dependency order

**Phase 1 - supervision at the composition root** (`adfbd55e4`).
`getInstance(options)` accepts the supervisor and the first caller in the process
decides. The old `create({ supervisor })` factory was deleted (zero references):
wiring it would have attached the supervisor to an instance no consumer sees.

*Rejected:* making the domain accessor resolve the policy itself - the supervisor
is an infrastructure adapter, and the domain depending on infrastructure inverts
the layering.

**Phase 1b - one network boundary** (`657d1a289`).
The gate wraps the global `fetch`, installed at the very start of the boot before
any provider client is built.

*Rejected, and verified rather than assumed:* the undici global dispatcher.
`setGlobalDispatcher` from `node_modules/undici` does not affect Node's built-in
`fetch` - the two resolve different global symbols (`undici.globalDispatcher.1`
vs `.2`). The global fetch does work: the SDK takes its transport from it at
construction time, which is also why the install point matters.

The blocking is born **off** (`observe`) and the visibility born **on**. A boundary
that can take the runtime down is not a thing to switch on at install time.

**Phase 2 - memory** (`c91125ba1`).
One append-only ledger for egress decisions and violations, queryable by host,
persona and window. No update, no delete: a record that can be edited is not
evidence. The harness announces violations through a subscription so the daemon
keeps its in-process ledger for immediate readers while the persistent sink hears
every violation regardless of route.

**Phase 3 - independent liveness** (`840011830`).
The launcher already watches its child by itself - exit handler, bounded
respawns, events. What was missing was the evidence: an unexpected exit and an
exhausted respawn limit were log lines. They are now violations. The observation
is attached to the handle the harness receives, not to a handle the composition
started itself - starting a daemon to watch a daemon would have thrown on the
second start.

**Phase 4 - coverage by bus** (`8c4b58945`).
A subsystem publishes an observation and does not know who listens; the ledger is
a subscriber, not a call site. Adding a sixth observer is a subscription, not a
change to five call sites. A subscriber that throws never suppresses the others.

*Rejected:* wiring every subsystem into the ledger directly. That is fan-in, and
it is how a monitoring surface stops growing.

**Phase 5 - correlation and graduation** (`df3a2aab9`).
Correlation groups a burst by (kind, persona) within a window and reports count,
span and severity - arithmetic over the ledger, no new storage. Graduation
replaces the two-state switch: record, restrict, block, and never block on a
first refusal.

## Consequences

Positive:

- Isolation, memory, independent liveness, coverage and correlation are properties
  of the system rather than of five components.
- Nothing that changes behaviour is born on: `observe` is the default, and
  enforcement is a decision made with data in hand.
- The teeth tests assert the connected path, not the units - a persona exceeding
  its domains produces a ledger record, a correlated finding, and something an
  operator can act on.

Negative / open:

- **Cobertura parcial por desenho:** a caller with its own transport bypasses the
  gate. No provider injects one (verified), but nothing prevents it in future.
- **Cobertura de teste do boot:** the install in `bootstrapFoundation.ts` is
  verified by smoke, not by an automated test of the boot ordering.
- **Correlação é especulativa até existir dado:** it can only see what was
  published, so its value depends on what subsystems actually report.
- **Falta ligar os publicadores ao barramento.** The bus and the ledger exist and
  are connected to each other; no subsystem publishes yet.

## Reversal cost

Low. Each phase is a separate commit behind an optional policy parameter or a
composition module. Removing them restores the previous behaviour with no data or
schema migration.

## Verification

66 tests across nine suites: the gate (12), the ledger (11), the harness (7), the
bus (8), correlation (9), graduation (10), the two teeth tests (3), the supervision
composition (13) and the persona runner (17).

# ADR-034: PTC as a restricted declarative interpreter, never code evaluation

- Status: Accepted
- Date: 2026-11-14
- Scope: PTC engine (`PtcScriptParser`, `PtcInterpreter`, `PtcRuntimePorts`),
  `ptc.run` command descriptor, session audit stream (`ptc.step`)

## Context

dsh's headline capability is PTC: the model writes a small script that runs
many tools in one round-trip, cutting token cost dramatically. dsh executes
such scripts in a JS sandbox. Zavorth has **no production sandbox**: only
`ProcessDirectIsolationRuntimeAdapter` is wired (Docker adapter is orphaned,
per the WS0 census). Copying dsh's code-execution approach would put
model-authored code onto the host — unacceptable here.

## Alternatives considered

1. **JS sandbox / worker eval (dsh-style).** Rejected: no sandbox exists in
   production and building one is out of scope; model-authored code on the
   host is a supply-chain risk.
2. **Parallel tool calls only (no interpreter).** Rejected: loses sequencing
   and result reuse between steps, the core of the token saving.
3. **Restricted declarative interpreter.** Chosen: strict-JSON script
   (ordered steps, `$ref` result passing), executed through the governed
   `ToolExecutor` seam with fail-fast, allowlist, limits and per-step audit.

## Decision

PTC v1 is a declarative batch language, versioned `ptc.script/v1`:

- `steps`: ordered list of `{ id, tool, args }`; strict parsing (unknown keys
  are errors, size/step limits enforced, ids/tools pattern-checked).
- Args may embed `{ "$ref": "stepId" }` to reuse a prior step's result string.
  No expressions, no loops, no conditionals.
- Execution goes through the same governed executor as direct tool calls
  (security gate, circuit breaker, continuity) — bound via `PtcRuntimePorts`
  at tool-runtime boot; nested `ptc.run` is forbidden (recursion guard).
- `ptc.run` is a `sensitive_approval_required` command descriptor, so the
  existing approval flow gates the whole batch once, while each inner step
  still passes its own governed execution.
- Every step appends a `ptc.step` event to the session event log
  (run id, step, tool, ok, duration, error) — no result content in the log.

## Amendment: PTC v2

On 2026-11-14, ADR-040 extended the language with a separately parsed and
evaluated `ptc.script/v2`. V2 adds `set`, bounded `repeat`, `map` and
data-only `when` conditions while retaining the no-eval/no-code boundary.
The v1 parser, runner, reference semantics and result contract described
above remain unchanged.

## Consequences

Positive: the model gets dsh-style batch execution with far fewer round-trips
and tokens, without any eval surface; audit and approvals reuse existing
governance; the language is trivially analyzable.

Negative: v1 has no conditionals or expressions (v2 adds bounded declarative
control flow in ADR-040); steps run sequentially, so independent steps are not
parallelized; result passing is stringly-typed (the executor seam returns
strings).

## Reversal cost

Low. The language is versioned, the interpreter is one service behind a port,
and the descriptor is one entry in the builtin catalog.

## Related

- `docs/adr/ADR-032-append-only-session-event-log.md` (per-step audit)
- `docs/adr/ADR-040-ptc-v2-declarative-control-flow.md` (v2 extension)
- `docs/adr/ADR-008-registration-is-adoption.md` (descriptor registers itself
  as a tool; executor binds at boot, no manual wiring per surface)

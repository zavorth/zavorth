# ADR-040: PTC v2 adds declarative control flow without creating an expression language

- Status: Accepted
- Date: 2026-11-14
- Scope: PTC v2 (`PtcV2ScriptParser`, `PtcV2Interpreter`), version dispatch
  (`PtcInterpreter`), `ptc.run` descriptor and the unchanged `ptc.step` audit
  contract

## Context

PTC v1 is intentionally minimal: it executes ordered tool calls and passes a
previous tool result to the next call. It cannot express a conditional branch,
a bounded retry or a mapping over a collection. Those limitations force the
model to spend one round-trip per decision and make multi-step plans harder to
express.

The production runtime has no code sandbox. Adding arbitrary expressions,
`eval`, arithmetic or a general-purpose scripting language would therefore
turn model-authored input into a host execution surface.

## Alternatives considered

1. **Translate v1 into the v2 AST.** Rejected: v1 has direct-argument-only
   `$ref` semantics and a distinct result contract. Lowering it would change
   observable compatibility and couple both versions to the same evaluator.
2. **Add free-form expressions to v1.** Rejected: it breaks the language's
   stable contract and turns a declarative document into an expression
   evaluator.
3. **Use a JavaScript sandbox.** Rejected: no production sandbox exists and
   model-authored code on the host is outside this decision's risk budget.
4. **Add a separate v2 language.** Chosen: the grammar remains closed and
   auditable while v1 keeps its exact parser and runner semantics.

## Decision

**PTC v2 is a versioned, closed declarative language implemented by a separate
parser and evaluator. The v1 path remains isolated and unchanged.**

### Grammar

A v2 document is strict JSON with exactly `version` and `steps`. Every step
has one of four operations:

- `tool`: `{ id, op: "tool", tool, args?, when? }`
- `set`: `{ id, op: "set", name, value, when? }`
- `repeat`: `{ id, op: "repeat", count, steps, when? }`
- `map`: `{ id, op: "map", items, as, steps, when? }`

Unknown keys, operations, duplicate node ids, unsafe object keys and invalid
names are errors. A repeat count is a non-negative safe integer. A map binds
one explicitly named variable; it does not invent an implicit index.

### Values and conditions

Values are JSON data or one of two explicit markers:

- `{ "$ref": "nodeId" }` resolves a visible prior `tool` or `set` node.
- `{ "$var": "name" }` resolves a visible `set` name or `map` binding.

References are lexical and fail at parse time when they are unknown, forward,
or outside the current scope. Tool results remain strings; the language never
silently parses or coerces them. There is no arithmetic, function call, regular
expression, property path or implicit JSON evaluation.

Conditions are a separate data-only tree. The only operators are `eq`, `ne`,
`contains`, `in`, `and`, `or` and `not`. Equality is strict JSON equality with
no type coercion. `contains` supports strings and arrays; `in` requires an
array on the right. A false condition skips the operation's entire subtree.

### Scope and execution

Execution is sequential. A `tool` binds its result by node id; a `set` binds
its value by node id and variable name. Each repeat iteration and each map
item receives a fresh child scope, so one iteration cannot leak a binding
into the next. A `repeat` or `map` creates no implicit binding. A skipped
conditional operation does not bind a value; a later reference to that missing
binding fails explicitly.

### Budgets

Limits are enforced before the work they bound:

- Static: script characters, top-level steps, operation and condition AST
  nodes, operation nesting depth, value nesting depth and repeat count per
  loop.
- Runtime: total repeat iterations plus map items, total tool dispatch
  attempts, and tool-result bytes.

Runtime budgets are monotonic and shared by every nested scope. A nested loop
cannot reset the budget of its parent or sibling. A dispatch attempt is
charged before the allowlist check and before the executor is called.

### Governance, outcomes and audit

V2 uses the same injected governed tool executor, allowlist and approval
boundary as v1. Nested `ptc_run` and `ptc.run` calls remain forbidden for
every expanded attempt.

`PtcRunResult.steps` contains tool attempts only. `set`, `repeat`, `map` and
condition nodes do not create outcomes. The attempt index is monotonic and is
the `stepIndex` written to the unchanged `session.event/v1` `ptc.step`
payload. A structural failure before a tool attempt creates no `ptc.step`
event. Audit failures remain non-fatal observability failures.

## Consequences

Positive: the model can express bounded control flow and collection mapping
without gaining an expression or code-execution surface; v1 compatibility is
preserved; static validation and global budgets make expansion predictable;
tool governance and audit reuse the existing contracts.

Negative: PTC v2 has no arithmetic, free-form expressions or automatic JSON
decoding of tool results; map inputs must resolve to arrays; execution is
sequential; every version adds language and test maintenance.

## Reversal cost

Low to medium. The versioned facade isolates the v2 parser and evaluator. V2
can be disabled without changing v1. Removing v2 after scripts use it would
also require a migration or compatibility response for those scripts.

## Related

- `docs/adr/ADR-034-ptc-restricted-interpreter.md`
- `src/domain/execution/infrastructure/ptc/PtcV2ScriptParser.ts`
- `src/domain/execution/infrastructure/ptc/PtcV2Interpreter.ts`

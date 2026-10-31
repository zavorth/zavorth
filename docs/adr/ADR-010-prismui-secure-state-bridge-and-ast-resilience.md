# ADR-010: PrismUI Marco 2 (Secure State Bridge & Defensive Gates) & Marco 3 (AST Resilience & Telemetry without Hidden LLM)

- Status: Accepted
- Date: 2026-10-30
- Scope: `IPrismStateBridge`, `PrismStateService`, `ShowWidgetTool`, `GenerativeUIReliabilityService`, `PrismUIReliabilityService`, `ServiceTokens`, `surfaceRuntimeFactories`

## Context

PrismUI widgets run in a sandboxed client environment (e.g. iframe with `sandbox="allow-scripts"` and strict CSP). In previous iterations:
1. Sandboxed widgets lacked a formal, strictly typed, bidirectional communication bridge to mutate state, stream reactive updates, or trigger user intents back to the host runtime.
2. Inbound communication from sandboxed widgets carried security risks: potential prompt injections, automated unauthorized mutations (e.g. click-jacking / script loops), execution of privileged slash commands (`/admin`), or command shell injection (`rm -rf`, `curl | bash`).
3. Generative UI code emitted by LLMs occasionally contains simple syntax flaws (e.g. unclosed `<script>` tags or missing closing braces). Attempting to fix syntax errors by recursively calling an LLM inside the tool handler (`ShowWidgetTool.execute`) is an anti-pattern: it introduces hidden costs, uncontrolled recursion, high latency, non-deterministic side-effects, and hides failures from the agent loop (the pilot).
4. The system needed structured telemetry tracking CSP violations, timeouts, and AST syntax errors with rolling health metrics.

## Alternatives Considered

1. **Generic Bidirectional RPC over postMessage (`eval` or dynamic method dispatch).**
   - *Rejected:* Grants excessive privileges to the untrusted sandbox. Exposes internal host APIs to arbitrary invocations from the iframe and makes auditing impossible.
2. **Recursive LLM Auto-Repair inside `ShowWidgetTool`.**
   - *Rejected:* Calling an LLM from inside a tool execution violates the separation of concerns between tools and the agent loop. It creates unmonitored recursive loops, inflates token budgets, and robs the outer agent of the opportunity to reason about syntax failures.
3. **Specific Intent Bridge with Deterministic AST Resilience & Pilot Diagnostic Envelope (Chosen).**
   - *Accepted:*
     - A specific, closed-intent message protocol (`get`, `set`, `patch`, `subscribe`, `unsubscribe`, `prompt`, `action`, `resource`) validated at the boundary using Zod schemas (`PrismInboundMessageSchema`).
     - Defense-in-depth: mandatory active user activation check (`userActivation: true`) for any side-effecting operation (`set`, `patch`, `prompt`, `action`), preventing automated script execution.
     - Sentinel security policy validator hook (`sentinelValidator`) to screen actions and prompts before dispatching.
     - Strict slash command blocking (`/` prefix rejection) and shell command / injection prevention (`isSystemCommandOrInjection`).
     - Memory protection: 64KB per-widget payload ceiling (`PRISM_MAX_PAYLOAD_BYTES`) and sliding-window rate limiting.
     - Native V8 AST compilation check (`vm.Script`) in `ShowWidgetTool` to detect syntax errors before mounting.
     - Purely deterministic local repair (`attemptDeterministicRepair`) for syntactic omissions (unclosed `<script>` tags, unclosed curly braces) without invoking any LLM.
     - If code is fundamentally broken, return a structured diagnostic envelope (`line`, `column`, `cause`, `snippet`, `recoveryHint`) directly to the agent loop so the pilot decides how to recover.
     - `PrismUIReliabilityService` tracking CSP violations (`recordCspViolation`), timeouts (`recordTimeout`), and AST errors (`recordAstSyntaxError`) with rolling health status transitions (`healthy` -> `degraded` -> `unhealthy`).

## Decision

1. **Marco 2 (State Bridge Seguro & Eventos Reativos):**
   - `IPrismStateBridge.ts`: Defines typed contracts, schemas, and payload ceilings (`PRISM_MAX_PAYLOAD_BYTES = 64KB`).
   - `PrismStateService.ts`: Implements state persistence via `SurfaceWidgetStore`, reactive pub/sub subscriptions, sliding-window rate limiting, user activation enforcement, Sentinel policy validation, slash command blocking, and shell injection blocking.
   - Wired into IoC container via `ServiceTokens.PrismStateService` and `ServiceTokens.WidgetStateBridgeService` in `surfaceRuntimeFactories.ts`.
2. **Marco 3 (Resiliência e Telemetria sem LLM Oculta):**
   - `ShowWidgetTool.ts`:
     - Employs native V8 AST compiler (`vm.Script`) in `validateScriptSyntax` to pinpoint syntax errors.
     - Employs `attemptDeterministicRepair` for deterministic local fixes (unclosed `<script>` tags and trailing braces), re-validating AST before accepting the repair.
     - Returns a structured diagnostic envelope with `status: 'error'`, `code: 'AST_SYNTAX_ERROR'`, `details: { line, column, cause, snippet }`, and `recoveryHint` when repair is impossible.
     - Never invokes recursive LLMs inside the tool handler.
   - `GenerativeUIReliabilityService.ts` / `PrismUIReliabilityService.ts`:
     - Adds dedicated recording methods: `recordCspViolation`, `recordTimeout`, and `recordAstSyntaxError`.
     - Calculates rolling health score percentage over the recent window and dynamically computes health status (`healthy` >= 90%, `degraded` 70%-89%, `unhealthy` < 70%).
     - Registered in `ServiceTokens.PrismUIReliabilityService` and resolved via IoC in `surfaceRuntimeFactories.ts`.

## Consequences

### Positive
- Zero risk of untrusted sandboxed widgets executing privileged slash commands or host system commands.
- Automated script attacks and click-jacking loops are prevented via `userActivation` gating and rate limiting.
- Memory consumption is capped to 64KB per widget state with sliding TTL pruning.
- Deterministic recovery handles common LLM syntax truncation instantly (0ms latency, 0 tokens).
- Clear, actionable diagnostic envelopes empower the agent loop to self-correct without opaque tool failures.
- Comprehensive telemetry provides full observability over client-side CSP violations, timeouts, and AST syntax faults.
- 100% compliant with DDD architectural boundary checks (`scripts/ddd-boundary-check.mjs`).

### Negative / Trade-offs
- Bespoke actions emitted by widgets must be registered with or handled by `onAction` handlers or the runtime state bus.
- State payloads exceeding 64KB must be fragmented or referenced by URI.

## Reversal Cost

Low: `IPrismStateService` and `IPrismUIReliabilityService` are decoupled domain contracts. Implementations or storage backends can be swapped in `surfaceRuntimeFactories.ts` without touching consumer code or the sandboxed client API.

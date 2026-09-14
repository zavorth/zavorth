# Architectural Survey Report: Pillar 3 & Pillar 4

**Date**: 2026-09-14
**Author**: `survey_explorer_pillar3_4`
**Target Pillars**:
- **Pillar 3 (Component 3)**: Universal Polyglot Dynamic Code Mode & Secure Sandboxing
- **Pillar 4 (Component 4)**: Universal Decoupled Background Task Plane
**Status**: Completed Survey & Architectural Specification

---

## 1. Executive Summary

This report delivers a deep structural survey, dependency analysis, interface contracts inventory, and implementation placement roadmap for **Component 3** and **Component 4** of the Zavorth platform architectural evolution, as defined in `implementation_plan.md` and `ORIGINAL_REQUEST.md`.

### Core Conclusions:
1. **Component 3 (`ToolRuntimeCodeModeEngine.ts`, `PolyglotSandboxAdapter.ts`, `SemanticCodeModePolicy.ts`)**:
   - `ToolRuntimeCodeModeEngine.ts` is currently located at `src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts` (131 lines). It uses `node:vm` and `ToolRegistry` with a basic `toolsBridge` object.
   - It is actively called by `src/tools/AgentCodeModeTool.ts` and `src/domain/commands/BuiltinWaveCommandDescriptors.ts`.
   - Existing unit tests reside at `tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts` and currently pass (100% pass rate).
   - Architectural evolution requires:
     - Introducing `ToolManifestEntry<TInput, TOutput>`, `ToolRegistryPort`, and `IApprovalLeaseGate`.
     - Implementing `createGovernedToolProxy(registry, allowedTools, leaseGate)` without `any`, enforcing persona tool allowlists, Zod argument parsing, and cryptographic lease assertions.
     - Preserving backwards compatibility with `ToolRegistry` via an automatic adapter layer.
     - Placing `PolyglotSandboxAdapter.ts` in `src/domain/execution/infrastructure/` with `ISandboxRunner`, `RunnerRegistry`, `NodeVmRunner` (with network egress policy controls), and `PythonSandboxRunner`.
     - Placing `SemanticCodeModePolicy.ts` in `src/runtime/agent/tools/` to dynamically evaluate roundtrip savings, batch volume, and latency economics without regex or brittle heuristics.
2. **Component 4 (`TaskManager.ts`, `UniversalBackgroundTaskPlane.ts`)**:
   - `TaskManager.ts` is located at `src/orchestrator/TaskManager.ts` (592 lines). It orchestrates task state transitions (`advanceState`), lifecycle metadata, security posture snapshots, and workspace route outcomes.
   - Unit tests reside at `tests/orchestrator/TaskManager.test.ts` and `tests/orchestrator/TaskManagerCompletionHook.test.ts` and currently pass (100% pass rate).
   - Architectural evolution requires:
     - Defining the decoupled notification contracts `OriginMetadata`, `BackgroundJobResult`, and `ICompletionNotifier` in `src/orchestrator/UniversalBackgroundTaskPlane.ts`.
     - Updating `TaskManager.ts` to support neutral `OriginMetadata` extraction and optional invocation of `ICompletionNotifier.notifyCompletion` upon terminal states (`completed`, `failed`, `cancelled`), ensuring zero channel coupling inside the core task manager.
     - Implementing `UniversalBackgroundTaskPlane.ts` at `src/orchestrator/` with idempotency keyed by `idempotencyKey`, formal cancellation via `AbortController`, configurable retry policy, expiration handling, and completion notifications.

---

## 2. Component 3: Universal Polyglot Dynamic Code Mode & Secure Sandbox

### 2.1 Existing Module Analysis: `ToolRuntimeCodeModeEngine.ts`

- **File Path**: `src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts`
- **File Metrics**: 131 lines, 3,880 bytes.
- **Current Exports**:
  - `export interface CodeModeExecutionInput` (properties: `script`, `timeoutMs`, `toolRegistry`, `contextVariables`)
  - `export interface CodeModeExecutionResult` (properties: `success`, `returnValue`, `logs`, `executedToolCallsCount`, `executionTimeMs`, `error`)
  - `export class ToolRuntimeCodeModeEngine` (constructor: `toolRegistry = new ToolRegistry()`; method: `executeScript(input)`)
- **Current Runtime Mechanism**:
  - Encapsulates script in an async Immediately Invoked Function Expression (`(async () => {\n${input.script}\n})()`).
  - Creates a `node:vm` context with standard built-in constructors (`JSON`, `Math`, `Date`, `Array`, `Object`, `String`, `Number`, `Boolean`, `RegExp`, `Map`, `Set`, `Promise`), mock/intercepted `console` logger (`log`, `warn`, `error`), and `toolsBridge`.
  - Current `toolsBridge` provides:
    - `tools.call(toolName, params)`: calls `registry.getTool(toolName).execute(params)`.
    - Hardcoded convenience wrappers: `readFile`, `writeFile`, `listDirectory`, `grep`.
- **Active Callers / Consumers**:
  1. `src/tools/AgentCodeModeTool.ts` (line 4, 29, 31, 43):
     - `new AgentCodeModeTool(engine = new ToolRuntimeCodeModeEngine())`
     - Invokes `this.engine.executeScript({ script, timeoutMs })`
  2. `src/domain/commands/BuiltinWaveCommandDescriptors.ts` (line 10, 28, 310):
     - Command descriptor `tool_batch_codemode` (/codemode, /batch):
     - Invokes `await codeModeEngine.executeScript({ script })`
  3. `tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts`:
     - Verifies isolated JavaScript calculations, log interception, tool calls via `tools.call`, and containment against environment leaks (`process.env`).
- **Gaps Identified & Target Evolutions**:
  1. **Governed Proxy Architecture**: The existing engine uses a static object `toolsBridge` rather than a dynamic reflexive `Proxy`. The new specification requires `createGovernedToolProxy(registry, allowedTools, leaseGate)`.
  2. **Strict Typing Policy (Zero `any`)**:
     - The existing `toolsBridge.call` parses raw strings with `JSON.parse` and accepts untyped records.
     - The target specification defines:
       ```typescript
       export interface ToolManifestEntry<TInput = unknown, TOutput = unknown> {
         name: string;
         description: string;
         schema: z.ZodType<TInput>;
         execute(args: TInput): Promise<TOutput>;
       }
       ```
     - Tools are strictly validated at invocation time via `tool.schema.parse(args)`.
  3. **Approval Lease Assertion**:
     - The proxy must invoke `await leaseGate.assertLeaseValid(toolName, validatedArgs)` before `tool.execute(validatedArgs)`.
     - This bridges Code Mode execution with cryptographic anti-TOCTOU lease verification.
  4. **Backwards Compatibility**:
     - `ToolRegistry` contains `BaseTool` instances whose `execute` returns `Promise<string>`.
     - An adapter function `adaptToolRegistryToPort(registry: ToolRegistry): ToolRegistryPort` must be provided so that existing calls passing `toolRegistry` continue to function seamlessly without regressions.

### 2.2 New Module Analysis: `PolyglotSandboxAdapter.ts`

- **Proposed File Path**: `src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts`
- **Architectural Role**: Universal runner registry and sandbox execution coordinator for polyglot languages (`javascript`, `node`, `typescript`, `python`).
- **Required Interfaces (from `implementation_plan.md` lines 107–146)**:
  ```typescript
  export interface SandboxExecutionPolicy {
    timeoutMs: number;
    egressPolicy: 'deny-all' | 'allowlist' | 'inherited';
    allowedHosts?: string[];
  }

  export interface SandboxExecutionContext {
    workspaceId: string;
    env?: Record<string, string>;
    injectedGlobals?: Record<string, unknown>;
  }

  export interface SandboxExecutionResult {
    success: boolean;
    output?: unknown;
    error?: string;
    durationMs: number;
  }

  export interface ISandboxRunner {
    readonly languageId: string;
    execute(
      code: string,
      context: SandboxExecutionContext,
      policy: SandboxExecutionPolicy,
    ): Promise<SandboxExecutionResult>;
  }

  export class RunnerRegistry {
    private readonly runners = new Map<string, ISandboxRunner>();
    public registerRunner(runner: ISandboxRunner): void {
      this.runners.set(runner.languageId.toLowerCase(), runner);
    }
    public getRunner(languageId: string): ISandboxRunner | null {
      return this.runners.get(languageId.toLowerCase()) ?? null;
    }
  }
  ```
- **Concrete Runners**:
  1. `NodeVmRunner`:
     - Implements `ISandboxRunner` for language IDs `'javascript'`, `'node'`, `'typescript'`.
     - Executes inside an isolated `node:vm` context.
     - Enforces `policy.timeoutMs`.
     - Enforces `egressPolicy`:
       - `'deny-all'`: strips or disables network primitives (`fetch`, `http`, `https`, `net`, `tls`).
       - `'allowlist'`: injects a governed `fetch` wrapper checking destination host against `policy.allowedHosts`.
       - `'inherited'`: preserves default environment capabilities.
  2. `PythonSandboxRunner`:
     - Implements `ISandboxRunner` for language ID `'python'`.
     - Executes python scripts hermetically (via child process or sandboxed runner) with explicit timeout bounds, environment scoping (`context.env`), and egress guard.
  3. `PolyglotSandboxAdapter`:
     - Coordinates execution across runners registered in `RunnerRegistry`.
     - Provides clean error responses when an unsupported language is requested.
- **Verification Target**: `tests/unit/execution/polyglot-sandbox.test.ts`.

### 2.3 New Module Analysis: `SemanticCodeModePolicy.ts`

- **Proposed File Path**: `src/runtime/agent/tools/SemanticCodeModePolicy.ts`
- **Architectural Role**: Intelligent, semantic policy calculating whether a sequence of operations warrants code mode execution over individual tool calls.
- **Design Principles**:
  - Zero fragile regex and zero keyword heuristics (per clean-code rule 2.4).
  - Decision based on quantifiable economic and latency metrics:
    1. **Operation Batch Volume**: e.g., $\ge 2$ consecutive operations.
    2. **Roundtrip Savings**: Number of roundtrips eliminated: $\text{roundtripsSaved} = \max(0, N - 1)$.
    3. **Latency Economics**: Projected network turn reduction: $\text{latencySavingsMs} = (N - 1) \times \text{networkRoundtripPenaltyMs}$.
    4. **Data Dependency Analysis**: Chains where step $i+1$ consumes output of step $i$ without needing LLM re-prompting.
    5. **Tool Compatibility & Safety**: All requested tools must be permitted for code mode batching.
- **Proposed Interface**:
  ```typescript
  export interface CodeModeCandidateOperation {
    readonly toolName: string;
    readonly estimatedLatencyMs?: number;
    readonly dependsOnPrevious?: boolean;
  }

  export interface CodeModePolicyConfig {
    readonly minOperationsForBatch: number; // default: 2
    readonly networkRoundtripPenaltyMs: number; // default: 350
    readonly disallowedBatchTools?: readonly string[];
  }

  export interface CodeModePolicyDecision {
    readonly shouldActivate: boolean;
    readonly reason: string;
    readonly estimatedRoundtripsSaved: number;
    readonly estimatedLatencySavingsMs: number;
    readonly batchToolCount: number;
  }

  export class SemanticCodeModePolicy {
    public evaluate(
      operations: readonly CodeModeCandidateOperation[],
      config?: Partial<CodeModePolicyConfig>,
    ): CodeModePolicyDecision;
  }
  ```

---

## 3. Component 4: Universal Decoupled Background Task Plane

### 3.1 Existing Module Analysis: `TaskManager.ts`

- **File Path**: `src/orchestrator/TaskManager.ts`
- **File Metrics**: 592 lines, 21,714 bytes.
- **Current Role**:
  - Central domain service managing `Task` entities, persistence via `TaskRepository`, logging via `LogRepository`, and transitions via `StateMachine`.
  - Integrates with `ArtifactPipelineService`, `TaskSecurityPostureService`, and `TaskLifecycleAffordanceService`.
  - Features `advanceState(task, nextStatus, options: AdvanceStateOptions)`:
    - Current options type:
      ```typescript
      type AdvanceStateOptions = {
        reason?: string;
        actor?: string;
        metadataPatch?: MetadataPatch;
        onCompleted?: (notice: TaskCompletionNotice) => void;
      };
      ```
    - Lines 248–254:
      ```typescript
      if (task.status === 'completed' && typeof options.onCompleted === 'function') {
        try {
          options.onCompleted({ taskId: task.task_id, fromStatus: oldStatus, toStatus: task.status });
        } catch {
          return;
        }
      }
      ```
- **Active Callers / Consumers**:
  - `JulesQueueWorker.ts` (lines 17, 58): claims next task via `claimNextTaskByCommands`.
  - `ResearchQueueWorker.ts` (lines 14, 51): claims tasks for deep research.
  - `SurfaceTaskDispatchService.ts`: interacts with task orchestration.
  - Test suites: `tests/orchestrator/TaskManager.test.ts`, `TaskManager.multichannel.test.ts`, `TaskManagerCompletionHook.test.ts`.
- **Gaps Identified & Target Evolutions**:
  1. **Decoupled Notification Port**:
     - Currently, `TaskManager` has only a localized `onCompleted` callback.
     - It needs support for the universal `ICompletionNotifier` port.
  2. **Neutral `OriginMetadata` Resolution**:
     - When tasks complete or fail, channel-specific information should be represented as neutral `OriginMetadata`:
       ```typescript
       const origin: OriginMetadata = {
         channelId: task.source,
         targetId: task.chat_id,
         actorId: task.user_id,
         locale: readString(asRecordLike(task.metadata), 'locale') || null,
         metadata: asRecordLike(task.metadata) ?? {},
       };
       ```
  3. **Neutral `BackgroundJobResult` Resolution**:
     - Resolves duration, success flag, data payload, and error summary without hardcoding Telegram or any surface presentation formatting inside `TaskManager`.
  4. **Defensive Invocation**:
     - Calls to `notifier.notifyCompletion(origin, result)` must be asynchronous and fail-safe, preventing notifier issues from disrupting state persistence.

### 3.2 New Module Analysis: `UniversalBackgroundTaskPlane.ts`

- **Proposed File Path**: `src/orchestrator/UniversalBackgroundTaskPlane.ts`
- **Architectural Role**: High-resilience, asynchronous background execution plane for long-running jobs, decoupled from transient HTTP/IPC requests.
- **Required Interfaces (from `implementation_plan.md` lines 148–169)**:
  ```typescript
  export interface OriginMetadata {
    channelId: string;
    targetId: string;
    actorId?: string | null;
    locale?: string | null;
    metadata?: Record<string, unknown>;
  }

  export interface BackgroundJobResult {
    jobId: string;
    success: boolean;
    data?: unknown;
    error?: string;
    durationMs: number;
  }

  export interface ICompletionNotifier {
    notifyCompletion(origin: OriginMetadata, result: BackgroundJobResult): Promise<void>;
  }
  ```
- **Universal Background Task Plane Responsibilities**:
  1. **Idempotency Engine**:
     - Uses `idempotencyKey` to guard against duplicate job submission.
     - If a job with the specified `idempotencyKey` is pending, running, or completed within its retention window, the plane returns the existing job instance.
  2. **Job Lifecycle & Status**:
     - States: `'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'expired'`.
  3. **Formal Cancellation (`cancel`)**:
     - Method `cancelJob(jobId: string, reason?: string): Promise<boolean>`.
     - Sets status to `'cancelled'`, aborts the execution via internal `AbortController`, and notifies completion with cancellation details.
  4. **Configurable Retry Policy**:
     - `BackgroundJobRetryPolicy`:
       ```typescript
       export interface BackgroundJobRetryPolicy {
         maxRetries: number;
         backoffMs?: number;
         backoffMultiplier?: number;
       }
       ```
     - Automatically schedules retries upon failure up to `maxRetries`.
  5. **Expiration & TTL**:
     - Optional `ttlMs` or `expiresAt`. Jobs remaining incomplete beyond their deadline are marked `'expired'` and reclaimed.
  6. **Decoupled Delivery**:
     - On reaching a terminal state (`completed`, `failed`, `cancelled`, `expired`), triggers `notifier.notifyCompletion(origin, result)`.
- **Verification Target**: `tests/unit/orchestrator/background-task-plane.test.ts`.

---

## 4. Cross-Cutting Analysis: Clean-Code & Quality Standards

1. **Zero `any` Typing**:
   - All proposed interfaces (`ToolManifestEntry<TInput, TOutput>`, `ISandboxRunner`, `ICompletionNotifier`, `UniversalBackgroundTaskPlane`) use strict generics or `unknown`.
   - Tool argument validation is guaranteed at runtime by Zod schemas (`tool.schema.parse(args)`).
2. **100% English-First**:
   - All code identifiers, comments, types, and log entries strictly adhere to English.
   - Statuses (`pending`, `running`, `completed`, `failed`, `cancelled`, `expired`) remain in lowercase English.
3. **Zero Fragile Regex & Language Neutrality**:
   - Policy decisions in `SemanticCodeModePolicy` rely on numbers (counts, latency, costs) rather than text regex.
   - Status queries and notification parameters use structured metadata (`OriginMetadata`).
4. **Zero Silent Catches**:
   - Every catch block across the VM sandbox, runner execution, and notification delivery logs or wraps errors with structured context.

---

## 5. Verification Baseline & Existing Test Health

### 5.1 Unit Test Suites
A verification run of the existing test suites was conducted:
- `tests/orchestrator/TaskManager.test.ts`: **PASSED**
- `tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts`: **PASSED**
- Total: **9 tests passed, 0 failures** (execution time: 10.37s).

### 5.2 TypeScript Compilation Check (`npm run runtime:check`)
A full typecheck of the repository was conducted via `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`:
- **Finding**: 1 pre-existing type discrepancy was identified in the repository:
  - Location: `src/core/CommandSpawn.ts:127:5`
  - Error: `TS2769: No overload matches this call. Object literal may only specify known properties, and 'windowsVerbatimArguments' does not exist in type 'ExecFileSyncOptionsWithStringEncoding'`.
  - Cause: `@types/node` (v22.13.0) does not type `windowsVerbatimArguments` on `ExecFileSyncOptions` (it exists on `SpawnOptions`).
  - Scope: Confined to `src/core/CommandSpawn.ts`. The modules for Pillar 3 and Pillar 4 (`src/domain/execution/` and `src/orchestrator/TaskManager.ts`) are completely free of TypeScript errors.

---

## 6. Implementation Guidance & Execution Order

When implementing Pillars 3 and 4, the following sequence is recommended:

```
Step 1: src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts
        - Export ToolManifestEntry, ToolRegistryPort, IApprovalLeaseGate, NoopApprovalLeaseGate.
        - Export createGovernedToolProxy.
        - Add adaptToolRegistryToPort adapter.
        - Update executeScript to support governed proxy while preserving default behavior.

Step 2: src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts
        - Implement SandboxExecutionPolicy, SandboxExecutionContext, SandboxExecutionResult.
        - Implement ISandboxRunner, RunnerRegistry.
        - Implement NodeVmRunner (with egressPolicy: deny-all, allowlist, inherited).
        - Implement PythonSandboxRunner.
        - Implement PolyglotSandboxAdapter.

Step 3: src/runtime/agent/tools/SemanticCodeModePolicy.ts
        - Implement CodeModeCandidateOperation, CodeModePolicyConfig, CodeModePolicyDecision.
        - Implement SemanticCodeModePolicy with economic/latency formulas.

Step 4: src/orchestrator/UniversalBackgroundTaskPlane.ts
        - Export OriginMetadata, BackgroundJobResult, ICompletionNotifier.
        - Implement UniversalBackgroundTaskPlane (idempotency, cancellation, retries, TTL).

Step 5: src/orchestrator/TaskManager.ts
        - Add support for ICompletionNotifier in constructor and advanceState options.
        - Extract OriginMetadata and BackgroundJobResult when reaching terminal status.

Step 6: Unit Test Suites
        - tests/unit/execution/code-mode-proxy.test.ts
        - tests/unit/execution/polyglot-sandbox.test.ts
        - tests/unit/orchestrator/background-task-plane.test.ts
```

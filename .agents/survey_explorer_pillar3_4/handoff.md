# Handoff Report: Survey Explorer Pillar 3 & 4

**Agent ID**: `survey_explorer_pillar3_4`
**Parent ID**: `2c5024d5-8057-4730-bb4b-9dd3219e8645`
**Timestamp**: 2026-09-14T02:32:00Z
**Type**: Hard Handoff (Investigation Complete)

---

## 1. Observation

1. **`ToolRuntimeCodeModeEngine.ts`**:
   - Located at `src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts` (131 lines).
   - Exports: `CodeModeExecutionInput`, `CodeModeExecutionResult`, `ToolRuntimeCodeModeEngine`.
   - Current execution flow uses `node:vm` context wrapping script in `(async () => {\n${input.script}\n})()`, with `toolsBridge` providing `call`, `readFile`, `writeFile`, `listDirectory`, and `grep`.
   - Actively imported and called in:
     - `src/tools/AgentCodeModeTool.ts:4, 29, 31, 43`:
       ```typescript
       this.engine.executeScript({ script, timeoutMs });
       ```
     - `src/domain/commands/BuiltinWaveCommandDescriptors.ts:10, 28, 310`:
       ```typescript
       const execution = await codeModeEngine.executeScript({ script });
       ```
   - Existing unit test: `tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts:1-74` passes with 3 tests passing.

2. **`TaskManager.ts`**:
   - Located at `src/orchestrator/TaskManager.ts` (592 lines).
   - Core method `advanceState(task, nextStatus, options: AdvanceStateOptions)` currently supports an `onCompleted` callback (lines 132-143, 248-254).
   - Tasks contain `source` (channel), `chat_id` (target), `user_id` (actor), and `metadata: Record<string, unknown>`.
   - Actively used by `JulesQueueWorker.ts:58`, `ResearchQueueWorker.ts:51`, and `SurfaceTaskDispatchService.ts:60`.
   - Existing unit test suites `tests/orchestrator/TaskManager.test.ts` (6 tests) and `tests/orchestrator/TaskManagerCompletionHook.test.ts` (2 tests) pass with 100% pass rate.

3. **Planned New Modules**:
   - `src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts` (new):
     - Implements `ISandboxRunner`, `RunnerRegistry`, `NodeVmRunner` (with network egress policy controls), and `PythonSandboxRunner`.
   - `src/runtime/agent/tools/SemanticCodeModePolicy.ts` (new):
     - Located in `src/runtime/agent/tools/` alongside `ToolExposureProfile.ts` and `ToolGroupCatalog.ts`.
     - Evaluates operation volume, roundtrips saved, and latency economics.
   - `src/orchestrator/UniversalBackgroundTaskPlane.ts` (new):
     - Located in `src/orchestrator/` alongside `TaskManager.ts`.
     - Defines `OriginMetadata`, `BackgroundJobResult`, `ICompletionNotifier`, and implements idempotency, cancellation via `AbortController`, retries, and TTL expiration.

4. **Test Suite Execution & Typecheck**:
   - Command: `npx jest tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts tests/orchestrator/TaskManager.test.ts --runInBand`
   - Result:
     ```
     PASS tests/orchestrator/TaskManager.test.ts
     PASS tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts
     Test Suites: 2 passed, 2 total
     Tests:       9 passed, 9 total
     ```
   - Command: `npm run runtime:check` (`node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`)
   - Result: Completed. Discovered 1 pre-existing type check error in `src/core/CommandSpawn.ts:127:5` (`windowsVerbatimArguments` on `ExecFileSyncOptions`). Zero compiler errors exist in `src/domain/execution/` or `src/orchestrator/TaskManager.ts`.

---

## 2. Logic Chain

1. From Observation 1: `ToolRuntimeCodeModeEngine.ts` is actively referenced by `AgentCodeModeTool` and `BuiltinWaveCommandDescriptors`. Therefore, introducing `createGovernedToolProxy(registry, allowedTools, leaseGate)` must be additive and maintain compatibility with existing `executeScript` callers that do not supply a `leaseGate` or `allowedTools`.
2. From Observation 1: `BaseTool` instances in `ToolRegistry` do not currently have a `schema: z.ZodType<TInput>` property, whereas `ToolManifestEntry` requires a Zod schema. Therefore, an adapter function `adaptToolRegistryToPort(registry: ToolRegistry): ToolRegistryPort` is required so existing tools can be adapted with a safe fallback Zod record schema.
3. From Observation 3: `PolyglotSandboxAdapter.ts` logically belongs in `src/domain/execution/infrastructure/` because it is an infrastructure adapter for polyglot code execution matching the DDD domain boundary.
4. From Observation 3: `SemanticCodeModePolicy.ts` logically belongs in `src/runtime/agent/tools/` because tool policy and exposure profiles (`ToolExposureProfile.ts`, `ToolGroupCatalog.ts`) already reside there.
5. From Observation 2: In `TaskManager.ts`, state transitions currently only notify an optional `onCompleted` callback. By adding `ICompletionNotifier` support, `TaskManager` can cleanly map `task.source`, `task.chat_id`, and `task.user_id` into neutral `OriginMetadata`, completely decoupling channel notification logic.
6. From Observation 3 & 4: `UniversalBackgroundTaskPlane.ts` provides universal job handling (idempotency, cancellation, retry, expiration) in `src/orchestrator/`, which can be tested independently in `tests/unit/orchestrator/background-task-plane.test.ts`.

---

## 3. Caveats

- A pre-existing TypeScript issue exists in `src/core/CommandSpawn.ts:127:5` (`windowsVerbatimArguments`). This is unrelated to Pillars 3 and 4, but should be noted by the team when running `npm run runtime:check`.
- Python execution in `PythonSandboxRunner` requires handling environments where python is not installed by degrading gracefully and returning a descriptive error in `SandboxExecutionResult.error` rather than throwing uncaught host exceptions.
- No other caveats.

---

## 4. Conclusion

The architecture, dependencies, contracts, and placement for Pillars 3 and 4 are fully mapped and validated:
- **Pillar 3**: Enhance `ToolRuntimeCodeModeEngine.ts` with `ToolManifestEntry`, `createGovernedToolProxy`, and `IApprovalLeaseGate`; place `PolyglotSandboxAdapter.ts` in `src/domain/execution/infrastructure/`; place `SemanticCodeModePolicy.ts` in `src/runtime/agent/tools/`.
- **Pillar 4**: Place `UniversalBackgroundTaskPlane.ts` in `src/orchestrator/` with `OriginMetadata`, `BackgroundJobResult`, and `ICompletionNotifier`; adapt `TaskManager.ts` to dispatch neutral completion notifications to `ICompletionNotifier`.
- The comprehensive survey report has been generated at `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar3_4/pillar3_4_survey.md`.

---

## 5. Verification Method

To verify the findings and code state independently:
1. Inspect survey report:
   `view_file c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar3_4/pillar3_4_survey.md`
2. Run baseline unit tests for Pillar 3 and 4 modules:
   `npx jest tests/domain/execution/ToolRuntimeCodeModeEngine.test.ts tests/orchestrator/TaskManager.test.ts --runInBand`
3. Inspect target source files:
   - `c:/DEV WORKSPACE/Projetos/Zavorth/src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts`
   - `c:/DEV WORKSPACE/Projetos/Zavorth/src/orchestrator/TaskManager.ts`

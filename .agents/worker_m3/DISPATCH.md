# Task Assignment: Worker Milestone 3 (Component 3: Polyglot Dynamic Code Mode & Sandbox)

**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m3`
**Role**: teamwork_preview_worker
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`
**Authoritative Request**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md`
**Implementation Plan**: `c:/DEV WORKSPACE/Projetos/Zavorth/implementation_plan.md`
**Project Document**: `c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md`
**Survey Report**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar3_4/pillar3_4_survey.md`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Scope & File Ownership (Exclusively Owned by Worker M3):
- `src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts`
- `src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts` (NEW)
- `src/runtime/agent/tools/SemanticCodeModePolicy.ts` (NEW)
- Tests for Code Mode and Sandbox in `tests/domain/execution/` or `tests/unit/execution/`

Key Implementation Details:
1. `ToolRuntimeCodeModeEngine.ts`:
   - Define `ToolManifestEntry<TInput = unknown, TOutput = unknown>`:
     `{ name: string; description: string; schema: z.ZodType<TInput>; execute(args: TInput): Promise<TOutput>; }`
   - Define `ToolRegistryPort` and `IApprovalLeaseGate` (`assertLeaseValid(toolName: string, args: unknown): Promise<void>`).
   - Implement `createGovernedToolProxy(registry: ToolRegistryPort, allowedTools: Set<string>, leaseGate: IApprovalLeaseGate): Record<string, (args: unknown) => Promise<unknown>>`:
     Dynamic Proxy with zero `any`.
     Validates tool is in `allowedTools`, parses args using `tool.schema.parse(args)`, calls `leaseGate.assertLeaseValid(toolName, validatedArgs)`, and executes tool.
   - Maintain backward compatibility for existing `executeScript` callers (`AgentCodeModeTool.ts`, `BuiltinWaveCommandDescriptors.ts`).
2. `PolyglotSandboxAdapter.ts`:
   - `SandboxExecutionPolicy`: `{ timeoutMs: number; egressPolicy: 'deny-all' | 'allowlist' | 'inherited'; allowedHosts?: string[]; }`
   - `SandboxExecutionContext`: `{ workspaceId: string; env?: Record<string, string>; injectedGlobals?: Record<string, unknown>; }`
   - `SandboxExecutionResult`: `{ success: boolean; output?: unknown; error?: string; durationMs: number; }`
   - `ISandboxRunner`: `{ readonly languageId: string; execute(code: string, context: SandboxExecutionContext, policy: SandboxExecutionPolicy): Promise<SandboxExecutionResult>; }`
   - `RunnerRegistry`: `{ registerRunner(runner: ISandboxRunner): void; getRunner(languageId: string): ISandboxRunner | null; }`
   - Implement `NodeVmRunner` for `javascript` / `typescript` with egress policy check and vm context timeout.
   - Implement `PythonSandboxRunner` for `python` with graceful degradation if python executable is unavailable.
3. `SemanticCodeModePolicy.ts`:
   - Heuristic policy balancing operation volume, roundtrips saved, and latency for dynamic code mode batch dispatch.

Verification Requirements:
- Run existing and new execution tests (`npx jest tests/domain/execution/`).
- Verify typecheck: `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`.
- Write handoff.md with commands and results and notify orchestrator via `send_message`.

## 2026-09-14T03:17:47Z
User Request:
Implement Component 3 (Universal Polyglot Dynamic Code Mode & Secure Sandbox) strictly according to specifications:
1. ToolRuntimeCodeModeEngine.ts: ToolManifestEntry, ToolRegistryPort, IApprovalLeaseGate, createGovernedToolProxy with dynamic reflexive Proxy, Zod argument validation, lease gate assertion, zero any. Backward compatibility for existing executeScript callers.
2. PolyglotSandboxAdapter.ts: SandboxExecutionPolicy, SandboxExecutionContext, SandboxExecutionResult, ISandboxRunner, RunnerRegistry, NodeVmRunner (with egress checks), PythonSandboxRunner (with graceful fallback).
3. SemanticCodeModePolicy.ts: evaluation of operation volume, roundtrips, and latency economics.
4. Unit tests in tests/domain/execution/ for governed tool proxy, sandbox runner registry, NodeVmRunner, and PythonSandboxRunner.

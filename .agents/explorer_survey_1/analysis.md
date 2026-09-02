# Comprehensive Architecture & Specification Survey: R1, R2, R3, R5

**Agent**: `explorer_survey_1` (Runtime, Governance, LLM, OS Execution)  
**Date**: 2026-09-02  
**Target Repository**: `c:/DEV WORKSPACE/Projetos/Zavorth`  
**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_survey_1/`

---

## 1. Executive Overview

This survey delivers the architectural blueprint, data contracts, state machines, algorithmic strategies, and integration points for four critical capabilities in the Zavorth runtime ecosystem:

1. **R1: Subagent Lifecycle Supervisor with Deadlines & Heartbeats** (`src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`)
2. **R2: Semantic & Structural Anti-Looping Circuit Breaker** (`src/runtime/governance/ZavorthToolLoopGuard.ts`)
3. **R3: Multi-Provider Prompt Cache Boundary Optimizer** (`src/runtime/llm/ZavorthPromptCacheOptimizer.ts`)
4. **R5: OS-Level E-Stop Process Tree Reaper** (`src/execution/ZavorthProcessKillswitch.ts`)

Each module is designed in strict accordance with the **Clean Code & Universal Engineering Standards** (`SKILL.md`):
- **100% English-First Codebase**: All identifiers, comments, types, and error messages in English.
- **Strict Typing Policy**: **ZERO `any` types** across all signatures and internals.
- **Zero Mock Facades**: Direct wiring into real OS APIs, real process trees, real token counting/estimation, and deterministic hashing.
- **Pluggable & Provider-Agnostic**: Modular abstractions with clear inversion of control.
- **Robust Error Handling & Graceful Degradation**: Zero silent catches; typed exceptions with complete telemetry.

---

## 2. Existing Codebase Analysis & Dependency Matrix

### 2.1 Dependencies in `package.json`
- **Tokenizers & Text Processing**:
  - `js-tiktoken` (`^1.0.21`): Fast OpenAI BPE tokenizer for prompt estimation and boundary calculations.
  - `diff` (`^8.0.4`): Text and hunk diff calculations.
- **Validation & Schemas**:
  - `zod` (`^4.3.6`): Runtime schema validation and boundary checks.
- **Runtime & Persistence**:
  - `better-sqlite3` (`^12.8.0`): Local structured persistence.
  - `uuid` (`^11.1.1`): Deterministic and unique ID generation.
  - `pino` (`^8.21.0`): High-performance structured logging.
- **Process Management Observations**:
  - `tree-kill` and `ps-tree` are **NOT** present in `dependencies`.
  - Therefore, **R5 (`ZavorthProcessKillswitch`)** must provide a zero-external-dependency, robust native cross-platform process tree discovery and termination mechanism using Node.js built-ins (`node:child_process`, `node:os`, `node:process`) combined with OS-level tools (`taskkill` / `tasklist` on Windows, `pgrep` / `kill` on Unix/macOS).

### 2.2 Existing Architectural Foundations
- **Subagent Foundations**:
  - `src/runtime/agent/subagents/SubagentApprovalBoundary.ts`: Evaluates risk tags and approval requirements.
  - `src/runtime/agent/subagents/SubagentBudget.ts`: Enforces tool call limits, wall clock ms, and output byte limits.
  - `src/runtime/agent/subagents/SubagentCapabilityScope.ts`: Restricts tool sets and allowed/denied workspace paths.
  - `src/runtime/agent/subagents/SubagentResultReceipt.ts`: Auditable execution result receipt.
- **Governance & Loop Prevention Foundations**:
  - `src/runtime/agent/StagnationAndLoopBreakerService.ts`: Basic 3-gram shingle similarity for edits and consecutive identical tool calls.
  - `src/runtime/governance/GovernanceSystem.ts`: Trust levels (`L0`–`L4`) and risk levels (`low`–`critical`).
  - `src/runtime/agent/PolicyDenialCircuitBreaker.ts`: Tracks repeated policy violations.
- **LLM Prompt & Caching Foundations**:
  - `src/adapters/llm/LLMAdapterContract.ts`: Standardized message, tool definition, and completion contracts.
  - `src/adapters/llm/providers/AnthropicAdapter.ts`: Native support for Anthropic `cache_control` headers and beta flags.
  - `src/ai-gateway/lib/promptCache/prefixAnalyzer.ts`: Early prototype of prefix token estimation.
- **OS Execution & Process Foundations**:
  - `src/core/CommandSpawn.ts`: Spawns commands via `cmd.exe` on Windows or `/bin/sh` on Unix.
  - `src/execution/LocalExecutor.ts`: Local execution gateway with security policy broker integration.
  - `src/services/SystemCleanupService.ts`: Legacy Windows-only process cleanup script.

---

## 3. Detailed Specifications for R1: Subagent Lifecycle Supervisor

### 3.1 Motivation & Scope
Subagents executing in background swarms or parallel branches must have deterministic lifecycle bounds. Unsupervised subagents can hang indefinitely due to network timeouts, unhandled loops, or silent failures, starving system resources.

`ZavorthSubagentLifecycleSupervisor` provides centralized registration, hard deadline enforcement, periodic heartbeat monitoring with silence detection, graceful-to-forceful termination, and generation of verifiable `SubagentResultReceipt`s.

### 3.2 State Machine
```
              ┌───────────────┐
              │  REGISTERED   │
              └───────┬───────┘
                      │ start()
                      ▼
              ┌───────────────┐
   ┌─────────►│    RUNNING    ├────────────────────────┐
   │          └───────┬───────┘                        │
   │ heartbeat()      │ silence > warning threshold    │
   └──────────────────┼────────────────────────┐       │
                      ▼                        │       │
              ┌───────────────┐                │       │
              │HEARTBEAT_WARN │                │       │
              └───────┬───────┘                │       │
                      │                        │       │
      ┌───────────────┴───────────────┐        │       │
      │ silence > timeout             │        │       │
      ▼                               ▼        ▼       ▼
┌─────────────┐                ┌───────────────────────────────┐
│  TIMED_OUT  │                │ TERMINATED / FAILED / DONE    │
│  (SILENCE)  │                │ (cancelled, failed, completed)│
└─────────────┘                └───────────────────────────────┘
```

### 3.3 Public API Contract & Interfaces (`src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`)

```typescript
import {
  type SubagentBudget,
  type SubagentCapabilityScope,
  type SubagentApprovalBoundary,
  type SubagentResultReceipt,
} from '../agent/subagents/index.js';

export type SubagentSupervisedStatus =
  | 'registered'
  | 'running'
  | 'heartbeat_warned'
  | 'timed_out'
  | 'silence_terminated'
  | 'budget_exceeded'
  | 'cancelled'
  | 'failed'
  | 'completed';

export interface SubagentHeartbeatMetrics {
  readonly toolCallsCount?: number;
  readonly outputBytesGenerated?: number;
  readonly progressPercent?: number;
  readonly currentPhase?: string;
  readonly customMetadata?: Record<string, unknown>;
}

export interface RegisterSubagentOptions {
  readonly subagentId?: string;
  readonly parentAgentId: string;
  readonly roleId: string;
  readonly objective: string;
  readonly scope: SubagentCapabilityScope;
  readonly budget: SubagentBudget;
  readonly approvalBoundary: SubagentApprovalBoundary;
  readonly deadlineMs?: number; // Hard ceiling (default: 300_000ms = 5m)
  readonly heartbeatIntervalMs?: number; // Expected heartbeat cadence (default: 15_000ms)
  readonly maxSilenceMs?: number; // Max allowable gap before termination (default: 45_000ms)
  readonly metadata?: Record<string, unknown>;
}

export interface SubagentHeartbeatRecord {
  readonly timestamp: number;
  readonly phase: string;
  readonly progressPercent: number;
  readonly metrics: SubagentHeartbeatMetrics;
}

export interface SupervisedSubagentRecord {
  readonly subagentId: string;
  readonly parentAgentId: string;
  readonly roleId: string;
  readonly objective: string;
  readonly status: SubagentSupervisedStatus;
  readonly registeredAt: number;
  readonly startedAt: number | null;
  readonly lastHeartbeatAt: number;
  readonly completedAt: number | null;
  readonly deadlineAt: number;
  readonly heartbeatIntervalMs: number;
  readonly maxSilenceMs: number;
  readonly scope: SubagentCapabilityScope;
  readonly budget: SubagentBudget;
  readonly approvalBoundary: SubagentApprovalBoundary;
  readonly abortController: AbortController;
  readonly heartbeats: readonly SubagentHeartbeatRecord[];
  readonly failureReason?: string;
  readonly receipt?: SubagentResultReceipt;
}

export interface SubagentLifecycleEventMap {
  'registered': (subagent: SupervisedSubagentRecord) => void;
  'started': (subagent: SupervisedSubagentRecord) => void;
  'heartbeat': (subagent: SupervisedSubagentRecord, hb: SubagentHeartbeatRecord) => void;
  'heartbeat_warned': (subagent: SupervisedSubagentRecord, silenceDurationMs: number) => void;
  'timed_out': (subagent: SupervisedSubagentRecord, reason: string) => void;
  'cancelled': (subagent: SupervisedSubagentRecord, reason: string) => void;
  'failed': (subagent: SupervisedSubagentRecord, error: Error | string) => void;
  'completed': (subagent: SupervisedSubagentRecord, receipt: SubagentResultReceipt) => void;
}

export class ZavorthSubagentLifecycleSupervisor {
  constructor(options?: { watchdogTickMs?: number; maxConcurrentSubagents?: number });

  public registerSubagent(options: RegisterSubagentOptions): SupervisedSubagentRecord;
  public startSubagent(subagentId: string): SupervisedSubagentRecord;
  public recordHeartbeat(subagentId: string, metrics?: SubagentHeartbeatMetrics): SupervisedSubagentRecord;
  public completeSubagent(subagentId: string, summary: string, artifacts?: string[]): SubagentResultReceipt;
  public failSubagent(subagentId: string, error: Error | string): SubagentResultReceipt;
  public cancelSubagent(subagentId: string, reason: string): SubagentResultReceipt;
  public getSubagent(subagentId: string): SupervisedSubagentRecord | undefined;
  public listSubagents(filter?: { parentAgentId?: string; status?: SubagentSupervisedStatus }): SupervisedSubagentRecord[];
  public startWatchdog(): void;
  public stopWatchdog(): void;
  public dispose(): void;
}
```

### 3.4 Failure Modes & Edge Cases
1. **Watchdog Timer Precision**: Use `node:timers` with safe unref capability so the watchdog does not prevent process exit when idle.
2. **Double Termination Prevention**: State transitions from terminal states (`completed`, `failed`, `cancelled`, `timed_out`, `silence_terminated`) are idempotent and ignore late heartbeats.
3. **Signal Propagation**: Calling `abortController.abort(reason)` ensures any attached `fetch`, child process, or tool pipeline immediately cancels execution.

---

## 4. Detailed Specifications for R2: Semantic & Structural Anti-Looping Circuit Breaker

### 4.1 Motivation & Scope
Autonomous agents frequently get caught in repetitive execution loops:
1. **Exact Repeats**: Invariant tool calls with identical arguments.
2. **Cyclic Multi-Step Loops**: Repeating sequences (e.g. `read_file` -> `run_command` -> `read_file` -> `run_command`).
3. **Semantic/Fuzzy Loops**: Calling the same tool with minute variations (e.g. whitespace edits, changing file line numbers by +/- 1, trying minor command flag variations).
4. **Zero-Progress Stagnation**: Reading the exact same empty file offset or repeated failed commands without context updates.

`ZavorthToolLoopGuard` acts as an active governance circuit breaker operating on tool dispatch before execution occurs.

### 4.2 Circuit Breaker States
```
       [Normal Operations]
                │
                ▼
        ┌───────────────┐
   ┌───►│    CLOSED     │◄───────────────────┐
   │    └───────┬───────┘                    │
   │            │ Repeated suspicious calls  │ Cooldown / Progress
   │            ▼                            │
   │    ┌───────────────┐                    │
   │    │   HALF_OPEN   │                    │
   │    │ (Guidance/Warn)                    │
   │    └───────┬───────┘                    │
   │            │ Definite Loop Confirmation │
   │            ▼                            │
   │    ┌───────────────┐                    │
   └────┤     OPEN      ├────────────────────┘
        │   (Blocked)   │
        └───────────────┘
```

### 4.3 Public API Contract & Interfaces (`src/runtime/governance/ZavorthToolLoopGuard.ts`)

```typescript
export type LoopCircuitState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

export type LoopPatternType =
  | 'none'
  | 'exact_consecutive'
  | 'exact_window'
  | 'cyclic_sequence'
  | 'semantic_similarity'
  | 'zero_progress_command'
  | 'zero_progress_read';

export interface ToolInvocationRecord {
  readonly id: string;
  readonly toolName: string;
  readonly rawArguments: Record<string, unknown> | string;
  readonly canonicalArgsJson: string;
  readonly argsHash: string;
  readonly timestamp: number;
  readonly executionOutcome?: {
    readonly success: boolean;
    readonly outputHash?: string;
    readonly exitCode?: number;
  };
}

export interface ToolLoopGuardConfig {
  readonly maxConsecutiveIdentical?: number; // default: 3
  readonly maxWindowIdentical?: number; // default: 4 within window
  readonly maxCycleRepetitions?: number; // default: 2 repetitions of length 2..5
  readonly semanticSimilarityThreshold?: number; // default: 0.85
  readonly windowSize?: number; // default: 20
  readonly cooldownPeriodMs?: number; // default: 30_000ms
  readonly maxHalfOpenTolerances?: number; // default: 1
}

export interface GuardEvaluationResult {
  readonly allowed: boolean;
  readonly circuitState: LoopCircuitState;
  readonly patternType: LoopPatternType;
  readonly severity: 'none' | 'warning' | 'critical';
  readonly reason: string;
  readonly cycleInfo?: {
    readonly period: number;
    readonly sequence: readonly string[];
    readonly repetitions: number;
  };
  readonly similarityScore?: number;
  readonly reflectionGuidance?: string;
  readonly suggestedAction?: string;
}

export class ZavorthToolLoopGuard {
  constructor(config?: ToolLoopGuardConfig);

  public evaluateInvocation(toolName: string, args: Record<string, unknown> | string): GuardEvaluationResult;
  public recordExecutionResult(toolCallId: string, outcome: { success: boolean; outputText?: string; exitCode?: number }): void;
  public getCircuitState(): LoopCircuitState;
  public reset(): void;
  public getRecentInvocations(): readonly ToolInvocationRecord[];
  public static canonicalizeArgs(args: Record<string, unknown> | string): string;
  public static computeSemanticSimilarity(textA: string, textB: string): number;
}
```

### 4.4 Algorithmic Strategies
1. **Canonical Argument Serialization**:
   - Deep sort object keys alphabetically.
   - Strip dynamic nonces, fluctuating timestamps, and normalize whitespace.
   - Generate SHA-256 hash `argsHash = sha256(canonicalJson)`.
2. **Cyclic Period Detection**:
   - Given the sequence of last $W$ tool calls $[T_1, T_2, \dots, T_W]$, test for cycle periods $P \in [2, 5]$.
   - For period $P$, verify if $T_{i} = T_{i - P}$ for at least $R$ consecutive repetitions.
3. **N-Gram Shingle Semantic Similarity**:
   - Tokenize text into 3-gram character/word shingles.
   - Compute Jaccard Index: $J(A, B) = \frac{|A \cap B|}{|A \cup B|}$.
   - If $J(A, B) \ge 0.85$ on consecutive tool calls with same tool name, flag as `semantic_similarity`.

---

## 5. Detailed Specifications for R3: Multi-Provider Prompt Cache Boundary Optimizer

### 5.1 Motivation & Scope
Modern LLM providers (Anthropic, OpenAI, DeepSeek, Google Gemini) offer prompt caching that dramatically reduces latency (up to 80%) and token costs (up to 90%). However, caching mechanisms differ radically across providers:
- **Anthropic**: Requires explicit `cache_control: { type: "ephemeral" }` breakpoints (max 4). Minimum 1,024 tokens for Sonnet/Opus, 2,048 for Haiku.
- **OpenAI / DeepSeek**: Implicit prefix caching requiring exact byte-level prefix stability (minimum 1,024 tokens).
- **Google Gemini**: Explicit Context Caching (`cachedContents`) API for long prefixes (> 32,768 tokens) or prefix cache key stabilization.
- **Local / Ollama / vLLM**: Strict KV cache reuse requiring canonical deterministic tool/system ordering.

`ZavorthPromptCacheOptimizer` partitions messages and tool catalogs into deterministic cacheable tiers, injects provider-specific cache control markers, ensures strict byte stability, and calculates token/cost savings.

### 5.2 Deterministic Prompt Tier Structure
```
┌────────────────────────────────────────────────────────┐
│ Tier A: Static System Prompt & Invariant Personas      │ <- Cache Breakpoint 1 (Anthropic/OpenAI)
├────────────────────────────────────────────────────────┤
│ Tier B: Canonical Tool Catalog (Alphabetically Sorted) │ <- Cache Breakpoint 2
├────────────────────────────────────────────────────────┤
│ Tier C: Long-Term Memory / Domain Knowledge / Skills   │ <- Cache Breakpoint 3
├────────────────────────────────────────────────────────┤
│ Tier D: Multi-Turn Conversation History (Milestones)   │ <- Cache Breakpoint 4
├────────────────────────────────────────────────────────┤
│ Tier E: Active Turn Ephemeral Context (Tail / Uncached)│ (Dynamic timestamps, user prompt)
└────────────────────────────────────────────────────────┘
```

### 5.3 Public API Contract & Interfaces (`src/runtime/llm/ZavorthPromptCacheOptimizer.ts`)

```typescript
import {
  type ChatMessage,
  type ToolDefinition,
  type CompletionOptions,
} from '../../adapters/llm/LLMAdapterContract.js';

export type SupportedCacheProvider =
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'google'
  | 'bedrock'
  | 'generic';

export interface PromptSectionBlock {
  readonly id: string;
  readonly category: 'system' | 'tools' | 'knowledge' | 'history' | 'ephemeral';
  readonly content: string;
  readonly estimatedTokens: number;
  readonly isCacheable: boolean;
  readonly cacheControlRequested?: boolean;
}

export interface PromptCacheOptimizationInput {
  readonly provider: SupportedCacheProvider | string;
  readonly model: string;
  readonly messages: readonly ChatMessage[];
  readonly tools?: readonly ToolDefinition[];
  readonly systemPrompt?: string;
  readonly knowledgeChunks?: readonly string[];
  readonly minTokensForCache?: number;
}

export interface OptimizedPromptPayload {
  readonly provider: SupportedCacheProvider;
  readonly model: string;
  readonly systemPrompt: string;
  readonly messages: ChatMessage[];
  readonly tools: ToolDefinition[];
  readonly cacheFingerprint: string;
  readonly cacheBreakpointsInjected: number;
  readonly tokenEstimates: {
    readonly total: number;
    readonly cacheable: number;
    readonly ephemeral: number;
  };
  readonly projectedSavings: {
    readonly cacheReadEligibleTokens: number;
    readonly estimatedCostDiscountPercent: number;
  };
  readonly rawProviderOptions?: Record<string, unknown>;
}

export class ZavorthPromptCacheOptimizer {
  public static optimize(input: PromptCacheOptimizationInput): OptimizedPromptPayload;
  public static canonicalizeTools(tools: readonly ToolDefinition[]): ToolDefinition[];
  public static estimateTokens(text: string): number;
  public static computeCacheKey(systemPrompt: string, tools: readonly ToolDefinition[], historyCheckpoint: string): string;
  public static normalizeProvider(provider: string): SupportedCacheProvider;
}
```

### 5.4 Tokenizer & Estimation Implementation
- Utilizes `js-tiktoken` (`cl100k_base` / `o200k_base`) when available with fast deterministic fallback heuristics for sub-millisecond overhead.
- Normalizes tool definitions by deep sorting properties and schemas so identical capabilities produce byte-identical JSON strings across invocations.

---

## 6. Detailed Specifications for R5: OS-Level E-Stop Process Tree Reaper

### 6.1 Motivation & Scope
When executing agent tasks (such as local builds, terminal commands, test runners, Docker, Python processes, background sidecars), standard `child_process.kill()` in Node.js only terminates the root process shell (e.g. `cmd.exe` on Windows or `/bin/sh` on Linux). Subprocesses and background workers become orphaned "zombies", consuming 100% CPU, holding file locks, and causing hard system freezes.

`ZavorthProcessKillswitch` provides an OS-level Emergency Stop (E-Stop) and process tree reaper:
1. Cross-platform process tree discovery (Windows `tasklist`/`taskkill`, Linux/macOS `pgrep`/`ps`/`kill`).
2. Active registry of all spawned processes with parent-child linkage.
3. Graceful-to-forceful escalation (`SIGTERM` -> grace timeout -> `SIGKILL` / `taskkill /F /T`).
4. Protected process safelist preventing self-termination or OS system process disruption.
5. Automatic exit hooks (`SIGINT`, `SIGTERM`, `beforeExit`, `uncaughtException`) ensuring zero dangling processes on shutdown.

### 6.2 Public API Contract & Interfaces (`src/execution/ZavorthProcessKillswitch.ts`)

```typescript
import { type ChildProcess } from 'node:child_process';

export type KillStrategy = 'graceful' | 'forceful' | 'emergency_stop';

export interface ProcessRegistration {
  readonly pid: number;
  readonly parentPid?: number;
  readonly taskId?: string;
  readonly command: string;
  readonly args?: readonly string[];
  readonly spawnedAt: number;
  readonly childProcess?: ChildProcess;
  readonly metadata?: Record<string, unknown>;
}

export interface ProcessKillResult {
  readonly targetPid: number;
  readonly targetTaskId?: string;
  readonly terminatedPids: readonly number[];
  readonly failedPids: readonly number[];
  readonly strategyUsed: KillStrategy;
  readonly durationMs: number;
  readonly success: boolean;
  readonly errors?: readonly string[];
}

export interface GlobalEStopReceipt {
  readonly timestamp: number;
  readonly totalProcessesTracked: number;
  readonly reapedProcessTrees: readonly ProcessKillResult[];
  readonly durationMs: number;
  readonly success: boolean;
}

export interface KillProcessOptions {
  readonly strategy?: KillStrategy;
  readonly gracePeriodMs?: number; // default: 2000ms
  readonly recursive?: boolean; // default: true (tree kill)
}

export class ZavorthProcessKillswitch {
  private static instance: ZavorthProcessKillswitch;
  public static getInstance(): ZavorthProcessKillswitch;

  public registerProcess(reg: ProcessRegistration): void;
  public unregisterProcess(pid: number): void;
  public killProcessTree(pid: number, options?: KillProcessOptions): Promise<ProcessKillResult>;
  public killTask(taskId: string, options?: KillProcessOptions): Promise<ProcessKillResult>;
  public emergencyStopAll(options?: { forceImmediate?: boolean }): Promise<GlobalEStopReceipt>;
  public getDescendantPids(rootPid: number): Promise<number[]>;
  public isProcessAlive(pid: number): Promise<boolean>;
  public listTrackedProcesses(): readonly ProcessRegistration[];
  public installExitHooks(): void;
  public uninstallExitHooks(): void;
  public static isProtectedProcess(nameOrPid: string | number): boolean;
}
```

### 6.3 Cross-Platform Process Tree Discovery Details
- **Windows Implementation**:
  - Direct execution of `taskkill /PID <pid> /T /F` for immediate recursive tree termination.
  - Process tree query via `wmic process where (ParentProcessId=<pid>) get ProcessId` or `tasklist /FO CSV /NH` to parse parent-child hierarchies.
- **Linux & macOS Implementation**:
  - `pgrep -P <pid>` recursive traversal.
  - Process group killing: `process.kill(-pgid, 'SIGTERM')` / `process.kill(-pgid, 'SIGKILL')` if process group was created.
- **Protected Processes Safelist**:
  - Node process PID (`process.pid`), Windows system processes (`explorer.exe`, `svchost.exe`, `csrss.exe`, `lsass.exe`, `smss.exe`, `services.exe`, `wininit.exe`), Unix system daemons (`init`, `systemd`, `launchd`).

---

## 7. Verification & Test Plan

Each capability must be accompanied by comprehensive Jest test suites:

| Capability | Module File Path | Target Test File Path | Key Test Scenarios |
|---|---|---|---|
| **R1** | `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts` | `tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts` | 1. Register, start, and heartbeat updating.<br>2. Watchdog silence detection & warning.<br>3. Hard deadline expiration & cancellation signal.<br>4. Budget exhaustion receipt generation.<br>5. Idempotent cleanup and disposal. |
| **R2** | `src/runtime/governance/ZavorthToolLoopGuard.ts` | `tests/runtime/governance/ZavorthToolLoopGuard.test.ts` | 1. Consecutive identical tool call detection.<br>2. Multi-step cyclic loop detection (A->B->A->B).<br>3. Fuzzy argument similarity detection (Jaccard > 0.85).<br>4. Circuit breaker transition (CLOSED -> HALF_OPEN -> OPEN).<br>5. Cooldown decay and recovery. |
| **R3** | `src/runtime/llm/ZavorthPromptCacheOptimizer.ts` | `tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts` | 1. Tool catalog alphabetical canonicalization.<br>2. Anthropic `cache_control` injection & 4-breakpoint limit.<br>3. OpenAI prefix byte stability & nonce stripping.<br>4. Accurate token counting with `js-tiktoken`.<br>5. Cache key fingerprint determinism. |
| **R5** | `src/execution/ZavorthProcessKillswitch.ts` | `tests/execution/ZavorthProcessKillswitch.test.ts` | 1. Process tree registration and unregistration.<br>2. Recursive child PID discovery.<br>3. Graceful termination with timeout fallback.<br>4. Global emergency stop (`emergencyStopAll`).<br>5. Protected process exemption verification. |

---

## 8. Summary of Architectural Findings & Readiness

1. **Foundational Cohesion**: All four modules cleanly fit into existing Zavorth runtime boundaries (`src/runtime/agents/`, `src/runtime/governance/`, `src/runtime/llm/`, `src/execution/`) and build upon established contracts without architectural fragmentation.
2. **Zero Regressions**: No existing interfaces or contracts will be broken. The new supervisor, loop guard, cache optimizer, and process killswitch provide additive, pluggable improvements.
3. **Clean Code Strict Compliance**: 100% English-First, zero `any` types, zero dead code, minimal essential comments, and full TypeScript typing.

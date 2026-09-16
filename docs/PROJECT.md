# Project: Zavorth 4-Pillar Architectural Evolution

## Architecture
This project establishes the definitive architectural evolution of Zavorth's 4 core pillars in strict accordance with `@clean-code` standards: EN-First codebase, zero `any`, Inversion of Control (IoC), zero vendor lock-in, prohibition of fragile natural-language regex/heuristics, and continuous automated verification.

```
+----------------------------------------------------------------------------------------------------+
|                                    PILLAR 1: SURFACE APPROVAL                                      |
|  - PendingSurfaceApprovalIndex (Anti-TOCTOU, recursive canonicalization, contractVersion)          |
|  - parseSurfaceInteraction & SemanticApprovalClassifier (IApprovalClassifier, confidence thresh)  |
|  - InterjectionQueue (VersionedInterjectionEnvelope '2026-09-14.steering-v1')                      |
|  - AgentPermissionApprovalPresentation & i18n catalogs (100% localized, neutral hints)             |
+----------------------------------------------------------------------------------------------------+
                                                  |
+-------------------------------------------------v--------------------------------------------------+
|                                    PILLAR 2: LIVING PERSONA ENGINE                                 |
|  - PersonaContract (Zod-validated PersonaPostureSchema, LivingPersonaContract, PersonaIsolationMode)|
|  - LivingPersonaEntity (IoC memory via IMemoryProvider, posture hydration)                         |
|  - DynamicPersonaCompilerService (Domain-agnostic compile with deterministic fallback)             |
|  - OmniMentionRouter (PIPELINE_SEPARATOR_NORMALIZER_REGEX, dash protection, validPersonaIds check) |
|  - SharedSurfaceBotCommandPack (/bot posture, /bot memory, /bot pipeline with localized strings)   |
+----------------------------------------------------------------------------------------------------+
                                                  |
+-------------------------------------------------v--------------------------------------------------+
|                              PILLAR 3: POLYGLOT CODE MODE & SANDBOX                                |
|  - ToolRuntimeCodeModeEngine (createGovernedToolProxy, zero `any`, Zod validation, IApprovalLeaseGate)|
|  - PolyglotSandboxAdapter (ISandboxRunner, RunnerRegistry, NodeVmRunner, PythonSandboxRunner)     |
|  - SemanticCodeModePolicy (Operation volume, roundtrips saved, and latency balance)                |
+----------------------------------------------------------------------------------------------------+
                                                  |
+-------------------------------------------------v--------------------------------------------------+
|                            PILLAR 4: DECOUPLED BACKGROUND TASK PLANE                               |
|  - UniversalBackgroundTaskPlane (Idempotency, cancellation, retry policy, TTL expiration)          |
|  - TaskManager integration (ICompletionNotifier, OriginMetadata, BackgroundJobResult)              |
+----------------------------------------------------------------------------------------------------+
```

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Anti-TOCTOU & Canonical Hashing | `canonicalizeValue`, `computeOperationHash`, `contractVersion` in `PendingSurfaceApprovalIndex.ts` | M1 | implementation_plan.md § Component 1 |
| 2 | Semantic Approval Classifier | `IApprovalClassifier`, `SemanticApprovalClassifier.ts`, confidence thresholding, zero regex intent | M1 | implementation_plan.md § Component 1 |
| 3 | Versioned Steering Envelope | `VersionedInterjectionEnvelope`, `formatSteeringEnvelopeToMessage` in `InterjectionQueue.ts` | M1 | implementation_plan.md § Component 1 |
| 4 | Linguistic Neutrality & i18n Catalogs | `ChannelApprovalChoicesTranslations`, `clarificationNeeded`, neutral hint in `en.ts` and `pt.ts`, `AgentPermissionApprovalPresentation.ts` | M1 | implementation_plan.md § Component 1 |
| 5 | Living Persona Contract & Posture | `PersonaPostureSchema` (`z.record`), `LivingPersonaContract`, reuse `PersonaIsolationMode` in `PersonaContract.ts` | M2 | implementation_plan.md § Component 2 |
| 6 | Living Persona Entity & IoC Memory | `LivingPersonaEntity.ts`, `IMemoryProvider` interface, memory CRUD, posture compilation | M2 | implementation_plan.md § Component 2 |
| 7 | Omnichannel Mention & Pipeline Router | `OmniMentionRouter.ts`, normalizes `->`/`→`/`—`/`–`, protects prose em-dashes via `validPersonaIds` | M2 | implementation_plan.md § Component 2 |
| 8 | Shared Surface Bot Command Pack | `/bot posture`, `/bot memory`, `/bot pipeline` with localized responses in `SharedSurfaceBotCommandPack.ts` | M2 | implementation_plan.md § Component 2 |
| 9 | Governed Tool Proxy (Zero `any`) | `createGovernedToolProxy` with dynamic Proxy, Zod argument parsing, `IApprovalLeaseGate` in `ToolRuntimeCodeModeEngine.ts` | M3 | implementation_plan.md § Component 3 |
| 10 | Polyglot Sandbox Runner & Registry | `ISandboxRunner`, `RunnerRegistry`, `NodeVmRunner` (egress policy), `PythonSandboxRunner` in `PolyglotSandboxAdapter.ts` | M3 | implementation_plan.md § Component 3 |
| 11 | Semantic Code Mode Policy | Heuristic balancing operation volume, roundtrips, and latency in `SemanticCodeModePolicy.ts` | M3 | implementation_plan.md § Component 3 |
| 12 | Universal Background Task Plane | Engine with idempotency, cancellation (`AbortController`), retries, TTL in `UniversalBackgroundTaskPlane.ts` | M4 | implementation_plan.md § Component 4 |
| 13 | Decoupled Task Completion Notifier | `ICompletionNotifier`, `OriginMetadata`, `BackgroundJobResult`, and `TaskManager.ts` integration | M4 | implementation_plan.md § Component 4 |
| 14 | Automated Verification Test Suites | 8 dedicated unit & integration test suites in `tests/unit/` verifying all pillars and invariants | M5 | implementation_plan.md § Plano de Verificação |
| 15 | Verification Gate & Forensic Integrity | Reviewers, Challengers, and Forensic Auditor verification with zero `any` and 100% test pass | M6 | implementation_plan.md § Critérios de Aceite |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Neutral Approval, Anti-TOCTOU & Semantic Decision | Pillar 1: PendingSurfaceApprovalIndex, parseSurfaceInteraction, SemanticApprovalClassifier, InterjectionQueue, AgentPermissionApprovalPresentation, localeContracts, channelApprovalStrings, catalogs | none | DONE |
| M2 | Living Persona Engine & OmniMentionRouter | Pillar 2: PersonaContract, LivingPersonaEntity, DynamicPersonaCompilerService, OmniMentionRouter, SharedSurfaceBotCommandPack, catalogs | none | DONE |
| M3 | Polyglot Dynamic Code Mode & Sandbox | Pillar 3: ToolRuntimeCodeModeEngine, PolyglotSandboxAdapter, SemanticCodeModePolicy | none | DONE |
| M4 | Universal Decoupled Background Task Plane | Pillar 4: UniversalBackgroundTaskPlane, TaskManager | none | DONE |
| M5 | Automated Verification Test Suites | 8 unit test suites in `tests/unit/` + `TEST_READY.md` | M1, M2, M3, M4 | DONE |
| M6 | Gate Verification (Reviewers, Challengers, Auditor) | 2 Reviewers, 2 Challengers, 1 Forensic Auditor gate verification | M5 | DONE |
| F12 | Bot Mode Real Wiring (§17) | LivingPersonaEntity with physical IMemoryProvider, deterministic review evaluator, mention routing, pipeline receipts, scheduler bridge, 9 /bot subcommands | M2 | DONE |
| F13 | Whole-Agent Sentinel & Universal Personal Ops 2.0 (§18) | Isolated Sentinel IPC daemon, context taint tracker, local egress proxy, surrogate token swap, universal mailbox/calendar, inbox zero intelligence | F12 | DONE |
| F14 | 24/7 Resident & Certified Transaction Plane (§19) | zavorth deploy resident, webhook wake-on-demand, typed PaymentConnector (paper->live), Sentinel disposable virtual card | F13 | DONE |
| F15 | Discovery, Vitrine & Capability Label Ratchet (§20) | SalesPack installable skill, transaction plane & resident 24/7 vitrines, mandatory capability readiness label ratchet | F14 | DONE |

## Interface Contracts

### 1. Cryptographic Anti-TOCTOU & Canonicalization
```typescript
export const CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1' as const;
export interface IHashFunction {
  sha256(data: string): string;
}
export interface CanonicalOperationPayload {
  contractVersion: typeof CANONICAL_OPERATION_PAYLOAD_VERSION;
  tool: string;
  args: Record<string, unknown>;
  risk: string;
  workspaceId: string;
}
export function canonicalizeValue(val: unknown): unknown;
export function computeOperationHash(payload: CanonicalOperationPayload, hasher: IHashFunction): string;
```

### 2. Semantic Approval Classifier
```typescript
export type ApprovalIntent = 'approve' | 'deny' | 'defer' | 'steering' | 'needs_clarification';
export interface ClassifierPolicy {
  maxTokens: number;
  temperature: number;
  confidenceThreshold: number;
}
export interface ApprovalClassificationResult {
  intent: ApprovalIntent;
  confidence: number;
  steeringDirectives?: string[];
  rawInterpretation?: string;
}
export interface IApprovalClassifier {
  classify(
    input: { text: string; contextSummary?: string },
    policy?: Partial<ClassifierPolicy>,
  ): Promise<ApprovalClassificationResult>;
}
```

### 3. Living Persona Engine & Memory
```typescript
export const PersonaPostureSchema = z.record(z.string().min(1), z.number().min(0).max(1));
export type PersonaPosture = z.infer<typeof PersonaPostureSchema>;
export interface LivingPersonaContract {
  id: string;
  name: string;
  posture: PersonaPosture;
  compiledPosturePrompt?: string;
  memoryNamespace: string;
  isolationMode: PersonaIsolationMode;
  allowedTools: string[];
}
export interface IMemoryProvider {
  query(namespace: string, text: string, limit?: number): Promise<string[]>;
  store(namespace: string, entry: string, metadata?: Record<string, unknown>): Promise<void>;
  clear(namespace: string): Promise<void>;
}
```

### 4. Polyglot Sandbox & Governed Tool Proxy
```typescript
export interface ToolManifestEntry<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<TInput>;
  execute(args: TInput): Promise<TOutput>;
}
export interface ISandboxRunner {
  readonly languageId: string;
  execute(code: string, context: SandboxExecutionContext, policy: SandboxExecutionPolicy): Promise<SandboxExecutionResult>;
}
export class RunnerRegistry {
  public registerRunner(runner: ISandboxRunner): void;
  public getRunner(languageId: string): ISandboxRunner | null;
}
```

### 5. Universal Background Task Plane & Completion Notifier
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

## Code Layout
- `src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`
- `src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.ts`
- `src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.ts`
- `src/runtime/agent/InterjectionQueue.ts`
- `src/services/permission/AgentPermissionApprovalPresentation.ts`
- `src/services/localization/localeContracts.ts`
- `src/services/localization/channelApprovalStrings.ts`
- `src/services/localization/catalogs/en.ts` & `src/services/localization/catalogs/pt.ts`
- `src/runtime/agent/roster/PersonaContract.ts`
- `src/runtime/agent/roster/LivingPersonaEntity.ts`
- `src/runtime/agent/roster/DynamicPersonaCompilerService.ts`
- `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`
- `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`
- `src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.ts`
- `src/domain/execution/infrastructure/PolyglotSandboxAdapter.ts`
- `src/runtime/agent/tools/SemanticCodeModePolicy.ts`
- `src/orchestrator/TaskManager.ts`
- `src/orchestrator/UniversalBackgroundTaskPlane.ts`
- `tests/unit/surface/linguistic-hygiene.test.ts`
- `tests/unit/surface/semantic-classifier-threshold.test.ts`
- `tests/unit/surface/anti-toctou.test.ts`
- `tests/unit/surface/multi-pending-approvals.test.ts`
- `tests/unit/roster/living-persona-engine.test.ts`
- `tests/unit/execution/code-mode-proxy.test.ts`
- `tests/unit/execution/polyglot-sandbox.test.ts`
- `tests/unit/orchestrator/background-task-plane.test.ts`

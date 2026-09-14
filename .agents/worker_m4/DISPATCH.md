# Task Assignment: Worker Milestone 4 (Component 4: Universal Decoupled Background Task Plane)

**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m4`
**Role**: teamwork_preview_worker
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`
**Authoritative Request**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md`
**Implementation Plan**: `c:/DEV WORKSPACE/Projetos/Zavorth/implementation_plan.md`
**Project Document**: `c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md`
**Survey Report**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar3_4/pillar3_4_survey.md`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Scope & File Ownership (Exclusively Owned by Worker M4):
- `src/orchestrator/UniversalBackgroundTaskPlane.ts` (NEW)
- `src/orchestrator/TaskManager.ts`
- Tests for UniversalBackgroundTaskPlane and TaskManager

Key Implementation Details:
1. `UniversalBackgroundTaskPlane.ts`:
   - Define `OriginMetadata`: `{ channelId: string; targetId: string; actorId?: string | null; locale?: string | null; metadata?: Record<string, unknown>; }`
   - Define `BackgroundJobResult`: `{ jobId: string; success: boolean; data?: unknown; error?: string; durationMs: number; }`
   - Define `ICompletionNotifier`: `{ notifyCompletion(origin: OriginMetadata, result: BackgroundJobResult): Promise<void>; }`
   - Define `BackgroundTaskDefinition`: `{ id: string; name: string; idempotencyKey?: string; execute: (signal: AbortSignal) => Promise<unknown>; retryPolicy?: { maxRetries: number; backoffMs: number }; ttlMs?: number; origin?: OriginMetadata; }`
   - Implement `UniversalBackgroundTaskPlane` engine:
     - Task submission with idempotency deduplication (`idempotencyKey`).
     - Cancellation via `AbortController`.
     - Automatic retry on failure with backoff up to `maxRetries`.
     - TTL expiration and pruning.
     - Integration with `ICompletionNotifier` to notify callers asynchronously upon completion or error.
2. `TaskManager.ts`:
   - Integrate with `ICompletionNotifier` and `OriginMetadata`:
     Map `task.source`, `task.chat_id`, `task.user_id`, and `task.metadata` to `OriginMetadata`.
     When a task completes, deliver completion event to registered `ICompletionNotifier` if present, maintaining complete decoupling from channel-specific logic.
   - Preserve all existing functionality and ensure existing unit tests continue to pass (`tests/orchestrator/TaskManager.test.ts`, `tests/orchestrator/TaskManagerCompletionHook.test.ts`).

Verification Requirements:
- Run existing and new orchestrator tests (`npx jest tests/orchestrator/`).
- Verify typecheck: `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`.
- Write handoff.md with commands and results and notify orchestrator via `send_message`.

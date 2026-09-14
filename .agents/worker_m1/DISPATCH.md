# Task Assignment: Worker Milestone 1 (Component 1)

**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1`
**Role**: teamwork_preview_worker
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`
**Authoritative Request**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md`
**Implementation Plan**: `c:/DEV WORKSPACE/Projetos/Zavorth/implementation_plan.md`
**Project Document**: `c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md`
**Survey Reports**: 
- `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2/pillar1_2_survey.md`
- `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_pillar/spec_report.md`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Scope & File Ownership (Exclusively Owned by Worker M1):
- `src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`
- `src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.ts` (NEW)
- `src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.ts`
- `src/runtime/agent/InterjectionQueue.ts`
- `src/services/permission/AgentPermissionApprovalPresentation.ts`
- `src/services/localization/localeContracts.ts`
- `src/services/localization/channelApprovalStrings.ts`
- `src/services/localization/catalogs/en.ts` (Approval & Choices sections)
- `src/services/localization/catalogs/pt.ts` (Approval & Choices sections)
- `tests/channels/ChannelApprovalStrings.test.ts` (synchronize test assertion with neutral prompt hint)

Key Implementation Details:
1. `PendingSurfaceApprovalIndex.ts`:
   - `CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1' as const`
   - `IHashFunction`, `CanonicalOperationPayload`, `SurfaceApprovalStatus`
   - `canonicalizeValue(val: unknown): unknown` - recursive alphabetical sorting of object keys, preserving arrays and primitives.
   - `computeOperationHash(payload: CanonicalOperationPayload, hasher: IHashFunction): string` using `JSON.stringify(canonicalizeValue(payload))` and `hasher.sha256(...)`.
   - Update `PendingSurfaceApprovalEntry` with `contractVersion`, `status`, `idempotencyKey`, `operationHash`.
   - Ensure `registerPendingSurfaceApproval` provides default fallbacks (`status = 'pending'`, `idempotencyKey = input.idempotencyKey ?? input.approvalId`, `operationHash = input.operationHash ?? ''`) so existing callers do not break.
2. `SemanticApprovalClassifier.ts`:
   - `ApprovalIntent`, `ClassifierPolicy`, `ApprovalClassificationResult`, `IApprovalClassifier`
   - `mapApprovalIntentToChoice`
   - Implementation of `SemanticApprovalClassifier` with confidence thresholding, zero regex for intent classification.
3. `parseSurfaceInteraction.ts`:
   - Keep synchronous button/numbered-option parsing intact.
   - Add async classification helper/integration without breaking existing synchronous callers.
4. `InterjectionQueue.ts`:
   - `STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1' as const`
   - `VersionedInterjectionEnvelope` interface
   - `formatSteeringEnvelopeToMessage(envelope: VersionedInterjectionEnvelope): ChatMessage`
   - `enqueueEnvelope(envelope: VersionedInterjectionEnvelope): void` while preserving existing `enqueue` and `dequeueAll`.
5. `AgentPermissionApprovalPresentation.ts`:
   - Route all labels and body text through `formatChannelApprovalString` with `locale?: string | null`. Zero hardcoded UI text.
6. `localeContracts.ts` & `channelApprovalStrings.ts`:
   - Add `clarificationNeeded` and `ChannelApprovalChoicesTranslations`.
   - Add `'prompt.clarificationNeeded'` and `'choices.*'` to `ChannelApprovalMessageKey`.
7. `catalogs/en.ts` and `catalogs/pt.ts`:
   - Neutral hint in `prompt.hint`, add `prompt.clarificationNeeded`, add `choices` with descriptions.
8. Synchronize `tests/channels/ChannelApprovalStrings.test.ts` to assert the updated neutral hint.

Verification Requirements:
- Run tests for affected modules (`npx jest tests/domain/surface/SurfaceInteractionNormalizer.test.ts tests/channels/ChannelApprovalStrings.test.ts tests/runtime/agent/InterjectionQueue.test.ts`).
- Ensure `npx tsc --noEmit` has zero errors.
- Write handoff.md with commands and results and notify orchestrator.

## 2026-09-14T02:34:06Z
Implement Component 1 (Neutral Approval System, Anti-TOCTOU, and Semantic Decision) strictly according to specifications:
1. PendingSurfaceApprovalIndex.ts (recursive canonicalization, canonical operation hash, contractVersion, status, idempotencyKey, default fallbacks for backwards compatibility).
2. SemanticApprovalClassifier.ts (IApprovalClassifier, ClassifierPolicy, ApprovalClassificationResult, mapApprovalIntentToChoice, SemanticApprovalClassifier with confidence threshold, zero regex for intent).
3. parseSurfaceInteraction.ts (preserve synchronous interaction parsing, add async semantic interaction support).
4. InterjectionQueue.ts (versioned steering envelope STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1', VersionedInterjectionEnvelope, formatSteeringEnvelopeToMessage, enqueueEnvelope).
5. AgentPermissionApprovalPresentation.ts (locale parameter, zero hardcoded UI strings, formatChannelApprovalString).
6. localeContracts.ts & channelApprovalStrings.ts (clarificationNeeded, ChannelApprovalChoicesTranslations, choices keys).
7. catalogs/en.ts & catalogs/pt.ts (neutral hint, clarificationNeeded, choices block).
8. Synchronize tests/channels/ChannelApprovalStrings.test.ts for neutral prompt hint.


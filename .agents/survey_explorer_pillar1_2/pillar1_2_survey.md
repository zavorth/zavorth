# Comprehensive Architectural Survey: Pillar 1 & Pillar 2

**Survey Target**: Zavorth 4-Pillar Architectural Evolution  
**Date**: 2026-09-14  
**Author**: survey_explorer_pillar1_2  
**Scope**:
- **Pillar 1**: Neutral Approval System, Anti-TOCTOU Cryptographic Validation, and Semantic Decision Pipeline
- **Pillar 2**: Living Persona Engine (`/bot`), LivingPersonaEntity, and OmniMentionRouter

---

## Executive Summary

This survey provides an exhaustive inspection of all target components, types, call graphs, contracts, localization catalogs, and potential breaking changes across Pillars 1 and 2 of the Zavorth architecture.

Key findings:
1. **Cryptographic Anti-TOCTOU & Approval Indexing**: `PendingSurfaceApprovalIndex.ts` currently stores unhashed entries with only `approvalId`, `surface`, `chatId`, `messageId`. Extending it with `CANONICAL_OPERATION_PAYLOAD_VERSION`, recursive dictionary key sorting (`canonicalizeValue`), `computeOperationHash`, `status`, and `idempotencyKey` can be achieved with 100% backward compatibility by defaulting existing parameters.
2. **Elimination of Natural Language Keyword Heuristics**: `parseSurfaceInteraction.ts` currently contains hardcoded regexes and legacy word mappings (`yes`, `run`, `no`, `block`). Free-form natural language decisions will be routed to `SemanticApprovalClassifier.ts` implementing `IApprovalClassifier` with confidence thresholding, returning `needs_clarification` on low confidence instead of brittle keyword heuristics.
3. **Mid-Turn Live Steering Invariant**: `InterjectionQueue.ts` is actively utilized by `UnifiedSlashCommandHandler`, `ExternalAgentSupervisorService`, and `AgentLLMRuntime`. The new `VersionedInterjectionEnvelope` (`2026-09-14.steering-v1`) must wrap steering directives without breaking existing `enqueue`/`dequeueAll` methods.
4. **Linguistic Hygiene & Decoupling**: `AgentPermissionApprovalPresentation.ts` currently has hardcoded English UI strings (`CHOICE_LABELS`, body prompt text). It must be parameterized with `locale?: string | null` and resolved via `formatChannelApprovalString` using the new `approval.choices.*` and `approval.prompt.*` catalog keys.
5. **Catalog & Test Synchronization**: In `catalogs/en.ts` and `catalogs/pt.ts`, `prompt.hint` contains prescriptive verbs ("Reply 1 to allow once..."). Neutralizing this copy requires updating `tests/channels/ChannelApprovalStrings.test.ts:43`, which currently strictly asserts the legacy hint string.
6. **Living Persona Engine & Zod Compatibility**: Zod version `4.3.6` is installed. The schema `z.record(z.string().min(1), z.number().min(0).max(1))` is fully valid and compatible. `LivingPersonaEntity.ts` will manage posture compilation and decouple state from storage via `IMemoryProvider`.
7. **Pipeline Normalization & Punctuation Protection**: `OmniMentionRouter.ts` must normalize separators (`->`, `→`, `—`, `–`) while strictly validating segment IDs against registered persona IDs to prevent false pipelines from em-dashes (`—`) in standard prose.

---

## Component 1: Neutral Approval, Anti-TOCTOU & Semantic Decision

### 1. `PendingSurfaceApprovalIndex.ts`

- **File Path**: `src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`
- **Current Lines**: 141 lines

#### Current State & Contracts
```typescript
export type PendingSurfaceApprovalEntry = {
  approvalId: string;
  surface: string;
  chatId: string;
  messageId: string;
  highRisk?: boolean;
  numberedOptions?: string[];
  createdAt: number;
  expiresAt: number;
};
```
- In-memory store: `store = new Map<string, PendingSurfaceApprovalEntry>()`
- Lookup by chat: `latestByChat = new Map<string, string>()` (maps `chatKey` to latest full key)
- Current exported functions:
  - `registerPendingSurfaceApproval(input: ...): PendingSurfaceApprovalEntry`
  - `resolvePendingSurfaceApproval(input: ...): PendingSurfaceApprovalEntry | null`
  - `clearPendingSurfaceApproval(input: ...): void`
  - `clearPendingSurfaceApprovalsByApprovalId(approvalId: string): number`
  - `resetPendingSurfaceApprovalIndexForTests(): void`

#### Callers & Consumers
- `src/gateways/channels/telegram/TelegramSurfaceResponseSender.ts` (line 92)
- `src/gateways/channels/telegram/controllers/TelegramPermissionController.ts` (lines 383, 456)
- `src/gateways/channels/discord/DiscordSurfaceResponseSender.ts` (line 179)
- `src/gateways/channels/discord/discord-gateway/DiscordGatewayInboundService.ts` (line 386)
- `src/domain/surface/application/surface-projection/MessagingSurfaceResponseSender.ts` (line 30)
- `src/domain/surface/presentation/shared-surface/SharedSurfaceResponseSender.ts` (line 105)
- Test suites:
  - `tests/channels/SiblingApprovalStackParity.test.ts`
  - `tests/domain/surface/SurfaceProjectionObservability.test.ts`
  - `tests/domain/surface/MessagingSurfaceAdoption.test.ts`
  - `tests/domain/surface/DiscordSurfaceResponseSender.test.ts`
  - `tests/channels/DiscordSurfaceApprovalDecision.test.ts`
  - `tests/services/approvals/ToolRuntimeDecisionPort.test.ts`

#### Required Additions (Pillar 1)
1. **Cryptographic Hasher & Contracts**:
   ```typescript
   export interface IHashFunction {
     sha256(data: string): string;
   }

   export const CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1' as const;

   export interface CanonicalOperationPayload {
     contractVersion: typeof CANONICAL_OPERATION_PAYLOAD_VERSION;
     tool: string;
     args: Record<string, unknown>;
     risk: string;
     workspaceId: string;
   }

   export type SurfaceApprovalStatus = 
     | 'pending' 
     | 'awaiting_feedback' 
     | 'steering' 
     | 'deferred' 
     | 'resolved';
   ```

2. **Recursive Canonicalization**:
   ```typescript
   export function canonicalizeValue(val: unknown): unknown {
     if (val === null || typeof val !== 'object') return val;
     if (Array.isArray(val)) return val.map(canonicalizeValue);
     const sortedObj: Record<string, unknown> = {};
     for (const key of Object.keys(val as Record<string, unknown>).sort()) {
       sortedObj[key] = canonicalizeValue((val as Record<string, unknown>)[key]);
     }
     return sortedObj;
   }

   export function computeOperationHash(
     payload: CanonicalOperationPayload,
     hasher: IHashFunction,
   ): string {
     const canonicalJson = JSON.stringify(canonicalizeValue(payload));
     return hasher.sha256(canonicalJson);
   }
   ```

3. **Entry Extension**:
   ```typescript
   export type PendingSurfaceApprovalEntry = {
     approvalId: string;
     surface: string;
     chatId: string;
     messageId: string;
     status: SurfaceApprovalStatus;
     idempotencyKey: string;
     operationHash: string;
     highRisk?: boolean;
     numberedOptions?: string[];
     createdAt: number;
     expiresAt: number;
   };
   ```

#### Backward Compatibility & Anti-Regression Invariant
To prevent compilation and runtime failures across existing gateway senders and test cases:
```typescript
export function registerPendingSurfaceApproval(input: {
  approvalId: string;
  surface: string;
  chatId: string | number;
  messageId: string | number;
  status?: SurfaceApprovalStatus;
  idempotencyKey?: string;
  operationHash?: string;
  payload?: CanonicalOperationPayload;
  hasher?: IHashFunction;
  highRisk?: boolean;
  numberedOptions?: string[];
  ttlMs?: number;
}): PendingSurfaceApprovalEntry {
  // Defaults:
  // status -> input.status ?? 'pending'
  // idempotencyKey -> input.idempotencyKey ?? input.approvalId
  // operationHash -> input.operationHash ?? (input.payload && input.hasher ? computeOperationHash(input.payload, input.hasher) : '')
}
```

---

### 2. `parseSurfaceInteraction.ts` & `SemanticApprovalClassifier.ts`

- **File Path**: `src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.ts`
- **Target Placement for Classifier**: `src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.ts`

#### Current State & Callers
- Current parser parses:
  - Telegram/Discord reactions (`SurfaceReactions.ts`)
  - Callback strings (`task:once:<id>`, `task:undo:<id>`)
  - Slash commands (`/approve <id>`, `/reject <id>`)
  - Bare CLI commands (`approve <id> [choice]`, `reject <id>`)
  - API choice payloads (JSON or kv pairs)
  - Numbered replies (`1..numberedOptions.length`)
- Callers:
  - `src/domain/surface/application/surface-projection/MessagingSurfaceResponseSender.ts`
  - `src/gateways/channels/telegram/controllers/TelegramPermissionController.ts`
  - `src/gateways/channels/discord/discord-gateway/DiscordGatewayInboundService.ts`
  - `src/domain/surface/application/surface-projection/interaction/VoiceReplyPipeline.ts`
  - `tests/domain/surface/SurfaceInteractionNormalizer.test.ts`

#### Anti-Patterns in Current Implementation
- `AgentPermissionContract.ts` lines 74 & 83 contain hardcoded language comparisons:
  ```typescript
  if (v === 'once' || v === 'run' || v === 'approve' || v === 'allow' || v === 'yes') return 'once';
  if (v === 'deny' || v === 'reject' || v === 'no' || v === 'block') return 'deny';
  ```
- Free-form text returns `kind: 'unknown'` without semantic analysis, forcing users to type rigid English keywords.

#### Target Architecture: `SemanticApprovalClassifier.ts`
```typescript
export type ApprovalIntent = 
  | 'approve' 
  | 'deny' 
  | 'defer' 
  | 'steering' 
  | 'needs_clarification';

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

export function mapApprovalIntentToChoice(
  intent: ApprovalIntent,
  preferredScope: 'once' | 'session' | 'always' = 'once',
): AgentPermissionChoice | null {
  switch (intent) {
    case 'approve': return preferredScope;
    case 'deny': return 'deny';
    case 'defer':
    case 'steering':
    case 'needs_clarification': return null;
  }
}
```

#### Integration Plan with `parseSurfaceInteraction.ts`
1. Maintain synchronous `parseSurfaceInteraction` for deterministically structured inputs (button callbacks, numbered replies, explicit `/approve` slash commands).
2. Introduce an asynchronous overload or companion function:
   ```typescript
   export async function parseSurfaceInteractionAsync(
     input: ParseSurfaceInteractionInput,
     classifier?: IApprovalClassifier,
     policy?: Partial<ClassifierPolicy>,
   ): Promise<SemanticInteractionEvent | null>
   ```
3. When free-form text does not match structural controls and a pending approval context exists, invoke the semantic classifier:
   - If confidence < `policy.confidenceThreshold` (default 0.7): mark `intent = 'needs_clarification'`.
   - If intent is `'steering'`: extract `steeringDirectives` and push to `InterjectionQueue`.
   - If intent is `'defer'`: return event with `action: 'unknown'`, `metadata: { status: 'deferred' }`.
   - If intent is `'approve'` or `'deny'`: map to `AgentPermissionChoice`.

---

### 3. `InterjectionQueue.ts`

- **File Path**: `src/runtime/agent/InterjectionQueue.ts`
- **Current Lines**: 63 lines

#### Current State & Callers
- Static queue handling `InterjectionItem`: `{ id, text, source, timestamp }`.
- Consumers:
  - `src/cli/commands/UnifiedSlashCommandHandler.ts` (line 885)
  - `src/application/external-agents/ExternalAgentSupervisorService.ts` (lines 68, 131)
  - `src/loop/steeringBus.ts` (lines 44, 48, 52)
  - `src/runtime/agent/AgentLLMRuntime.ts` (lines 108-110)
  - Tests: `InterjectionQueue.test.ts`, `steeringBus.test.ts`, `ExternalAgentHarness.test.ts`.

#### Required Additions (Pillar 1)
```typescript
export const STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1' as const;

export interface VersionedInterjectionEnvelope {
  version: typeof STEERING_ENVELOPE_VERSION;
  sourceApprovalId: string;
  sourceSurface: string;
  directives: string[];
  timestamp: string;
}

export function formatSteeringEnvelopeToMessage(
  envelope: VersionedInterjectionEnvelope,
): ChatMessage {
  const directives = envelope.directives.map((d) => `- ${d}`).join('\n');
  return {
    role: 'user',
    content: `<operator_steering_note version="${envelope.version}" source="${envelope.sourceSurface}" approval="${envelope.sourceApprovalId}">\n${directives}\n</operator_steering_note>`,
  };
}
```
- In `InterjectionQueue`, add:
  ```typescript
  static enqueueEnvelope(envelope: VersionedInterjectionEnvelope): InterjectionItem[]
  ```
  which maps envelope directives into queue items and records envelope metadata. Preserve existing `enqueue(text, source)` and `formatAsMessage(items)`.

---

### 4. `AgentPermissionApprovalPresentation.ts`

- **File Path**: `src/services/permission/AgentPermissionApprovalPresentation.ts`
- **Current Lines**: 388 lines

#### Anti-Patterns Identified
1. Hardcoded dictionary:
   ```typescript
   const CHOICE_LABELS: Record<AgentPermissionChoice, string> = {
     once: 'Run once',
     session: 'Session',
     always: 'Always',
     deny: 'Deny',
   };
   ```
2. Hardcoded prompt body:
   ```typescript
   const bodyLines = [
     risk ? `Risk: ${risk}` : null,
     'Choose how to allow this action:',
     '• Run once — this time only',
     '• Session — remember for this session',
     '• Always — remember for this tool/pattern',
     '• Deny — block',
   ].filter(Boolean);
   ```
3. Hardcoded legacy body with hints:
   ```typescript
   'If buttons are not available on this surface, use:',
   ```

#### Refactoring Plan
- Extend `AgentPermissionApprovalPromptInput` with `locale?: string | null`.
- Replace hardcoded text with lookups from `formatChannelApprovalString`:
  - Header: `formatChannelApprovalString('choices.header', {}, locale)`
  - Choice labels: `formatChannelApprovalString('choices.once', {}, locale)`, etc.
  - Choice descriptions: `formatChannelApprovalString('choices.descriptions.once', {}, locale)`, etc.
  - Hint text: `formatChannelApprovalString('prompt.hint', {}, locale)`
- Ensure full fallback to canonical English when `locale` is omitted or unrecognized.

---

### 5. Localization Contracts, Keys & Catalogs

#### A. `src/services/localization/localeContracts.ts`
Add to `ChannelApprovalPromptTranslations`:
```typescript
export interface ChannelApprovalPromptTranslations {
  entry: string;
  hint: string;
  clarificationNeeded: string;
}
```
Add new contract `ChannelApprovalChoicesTranslations`:
```typescript
export interface ChannelApprovalChoicesTranslations {
  once: string;
  session: string;
  always: string;
  defer: string;
  deny: string;
  other: string;
  header: string;
  descriptions: {
    once: string;
    session: string;
    always: string;
    defer: string;
    deny: string;
    other: string;
  };
}
```
Add to `ChannelApprovalTranslations`:
```typescript
export interface ChannelApprovalTranslations {
  prompt: ChannelApprovalPromptTranslations;
  receipt: ChannelApprovalReceiptTranslations;
  bulk: ChannelApprovalBulkTranslations;
  other: ChannelApprovalOtherTranslations;
  choices: ChannelApprovalChoicesTranslations;
}
```
Add `BotTranslations` for Component 2:
```typescript
export interface BotTranslations {
  toneUpdated: string;
  memoryInspected: string;
  memoryCleared: string;
  pipelineStarted: string;
  invalidSyntax: string;
  personaNotFound: string;
}
```

#### B. `src/services/localization/channelApprovalStrings.ts`
Expand `ChannelApprovalMessageKey`:
```typescript
export type ChannelApprovalMessageKey =
  | 'prompt.entry'
  | 'prompt.hint'
  | 'prompt.clarificationNeeded'
  | 'choices.header'
  | 'choices.once'
  | 'choices.session'
  | 'choices.always'
  | 'choices.defer'
  | 'choices.deny'
  | 'choices.other'
  | 'choices.descriptions.once'
  | 'choices.descriptions.session'
  | 'choices.descriptions.always'
  | 'choices.descriptions.defer'
  | 'choices.descriptions.deny'
  | 'choices.descriptions.other'
  | 'receipt.approved'
  | 'receipt.denied'
  | 'receipt.notFound'
  | 'receipt.resolvedApprovedElsewhere'
  | 'receipt.resolvedDeniedElsewhere'
  | 'bulk.approvedAll'
  | 'bulk.deniedAll'
  | 'bulk.approvedPartial'
  | 'bulk.deniedPartial'
  | 'bulk.notFound'
  | 'other.armed'
  | 'other.deniedWithReason'
  | 'other.referencedNotFound';
```

#### C. `catalogs/en.ts` & `catalogs/pt.ts`
- **Crucial Invariant**: Update `prompt.hint` to remove prescriptive verbs.
  - Old: `'Reply 1 (or the ref) to allow once, approve / approve session / approve always, reject (or deny) to refuse, or reply other to type your answer.'`
  - New EN: `'Use the interactive controls, reply with the option number, or describe your decision in your own words.'`
  - New PT: `'Use os botões interativos, responda com o número da opção ou descreva sua decisão com suas próprias palavras.'`
- Add `prompt.clarificationNeeded`, `choices`, and `bot` sections as specified in `implementation_plan.md`.
- **Impact Warning**: `tests/channels/ChannelApprovalStrings.test.ts:43` asserts the old `prompt.hint` verbatim. It must be updated in sync.

---

## Component 2: Living Persona Engine & Mention Router

### 1. `PersonaContract.ts`

- **File Path**: `src/runtime/agent/roster/PersonaContract.ts`
- **Current Lines**: 123 lines

#### Current State
- Defines `PersonaIsolationMode`, `PersonaRoutine`, `Persona`, `CreatePersonaInput`, `UpdatePersonaInput`, `sanitizePersonaId`, `validatePersonaInput`.
- Note: `PersonaIsolationMode` reuses `ZavorthEnsembleIsolationMode` (`'direct' | 'temp-worktree' | 'docker' | 'wsl' | 'external-sandbox'`).

#### Required Additions (Pillar 2)
1. **Zod Validation Schema for Posture**:
   ```typescript
   import { z } from 'zod';

   export const PersonaPostureSchema = z.record(
     z.string().min(1),
     z.number().min(0).max(1),
   );

   export type PersonaPosture = z.infer<typeof PersonaPostureSchema>;
   ```
   *Verification Note*: `package.json` installs `"zod": "^4.3.6"`. Two-argument `z.record(keySchema, valSchema)` is actively used across `src/` (e.g. `schema-provider.ts:10`) and compiles without issue.

2. **Memory Provider Contract**:
   ```typescript
   export interface IMemoryProvider {
     query(namespace: string, text: string, limit?: number): Promise<string[]>;
     store(namespace: string, entry: string, metadata?: Record<string, unknown>): Promise<void>;
     clear(namespace: string): Promise<void>;
   }
   ```

3. **Living Persona Contract**:
   ```typescript
   export interface LivingPersonaContract {
     id: string;
     name: string;
     posture: PersonaPosture;
     compiledPosturePrompt?: string;
     memoryNamespace: string;
     isolationMode: PersonaIsolationMode;
     allowedTools: string[];
   }
   ```

---

### 2. `LivingPersonaEntity.ts` (New Module Placement)

- **Target Placement**: `src/runtime/agent/roster/LivingPersonaEntity.ts`
- **Role**: Manages lifecycle, posture adjustments, memory query/store/purge, and runtime context hydration for a living agent.

#### Architecture
```typescript
import type {
  LivingPersonaContract,
  PersonaPosture,
  IMemoryProvider,
} from './PersonaContract.js';
import { PersonaPostureSchema } from './PersonaContract.js';
import { DynamicPersonaCompilerService } from './DynamicPersonaCompilerService.js';

export class LivingPersonaEntity {
  constructor(
    private contract: LivingPersonaContract,
    private memoryProvider: IMemoryProvider,
    private compiler: DynamicPersonaCompilerService = new DynamicPersonaCompilerService(),
  ) {
    if (!this.contract.compiledPosturePrompt) {
      this.recompilePosture();
    }
  }

  public getContract(): Readonly<LivingPersonaContract> {
    return this.contract;
  }

  public updatePosture(delta: Partial<PersonaPosture>): void {
    const updated = { ...this.contract.posture, ...delta };
    const validated = PersonaPostureSchema.parse(updated);
    this.contract.posture = validated;
    this.recompilePosture();
  }

  public async queryMemories(query: string, limit = 5): Promise<string[]> {
    return this.memoryProvider.query(this.contract.memoryNamespace, query, limit);
  }

  public async storeMemory(entry: string, metadata?: Record<string, unknown>): Promise<void> {
    return this.memoryProvider.store(this.contract.memoryNamespace, entry, metadata);
  }

  public async clearMemories(): Promise<void> {
    return this.memoryProvider.clear(this.contract.memoryNamespace);
  }

  public async hydrateContext(queryText = ''): Promise<{
    systemPromptSupplement: string;
    memories: string[];
    posturePrompt: string;
  }> {
    const memories = queryText ? await this.queryMemories(queryText) : [];
    return {
      systemPromptSupplement: this.contract.compiledPosturePrompt || '',
      memories,
      posturePrompt: this.contract.compiledPosturePrompt || '',
    };
  }

  private recompilePosture(): void {
    this.contract.compiledPosturePrompt = this.compiler.compilePosturePrompt(this.contract.posture);
  }
}
```

---

### 3. `DynamicPersonaCompilerService.ts`

- **File Path**: `src/runtime/agent/roster/DynamicPersonaCompilerService.ts`
- **Current Lines**: 293 lines

#### Current State
- Exposes `compileFromIntent(request): Promise<CreatePersonaInput>`.
- Internal helper methods: `synthesizeWithLlm`, `synthesizeWithSemanticCatalog`, `buildFallbackSystemPrompt`, `tokenizeText`, `safeParseJson`.

#### Required Additions (Pillar 2)
Add `compilePosturePrompt(posture: PersonaPosture): string`:
```typescript
public compilePosturePrompt(posture: PersonaPosture): string {
  const entries = Object.entries(posture);
  if (entries.length === 0) return '';
  const lines = entries.map(([trait, score]) => {
    const intensity = score >= 0.8 ? 'High' : score >= 0.4 ? 'Moderate' : 'Low';
    return `- ${trait}: ${(score * 100).toFixed(0)}% (${intensity} affinity)`;
  });
  return `# Behavioral Posture Directives:\n${lines.join('\n')}\nIncorporate these posture preferences into all reasoning and interaction styles.`;
}
```

---

### 4. `OmniMentionRouter.ts` (New Module Placement)

- **Target Placement**: `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`

#### Responsibilities
1. **Pipeline Separator Normalization**:
   ```typescript
   export const PIPELINE_SEPARATOR_NORMALIZER_REGEX = /\s*(?:->|→|—|–)\s*/g;

   export function normalizePipelineSeparators(input: string): string {
     return input.replace(PIPELINE_SEPARATOR_NORMALIZER_REGEX, ' -> ');
   }
   ```
2. **Pipeline Command Parsing & Validation**:
   ```typescript
   export const PipelineGrammarSchema = z.object({
     chain: z.array(z.string().min(1)).min(2),
   });

   export function parsePipelineCommand(
     input: string,
     validPersonaIds?: Set<string>,
   ): string[] | null {
     const normalized = normalizePipelineSeparators(input);
     const parts = normalized.split(' -> ').map((p) => p.trim()).filter(Boolean);
     const parsed = PipelineGrammarSchema.safeParse({ chain: parts });
     if (!parsed.success) return null;
     if (validPersonaIds && !parsed.data.chain.every((id) => validPersonaIds.has(id))) {
       return null;
     }
     return parsed.data.chain;
   }
   ```
3. **Punctuation Protection Invariant (Acceptance Criterion 1)**:
   Because the regex normalizes em-dashes (`—`) and en-dashes (`–`), standard prose containing dashes (e.g. `"Let's look at the database — it seems slow"`) MUST NOT be treated as a pipeline. When `validPersonaIds` is passed (or when not explicitly prefixed by `/bot pipeline`), any invalid segment aborts pipeline interpretation and falls back to standard message routing.
4. **Mention Parsing**:
   ```typescript
   export function extractPersonaMentions(text: string): {
     mentions: string[];
     strippedText: string;
   }
   ```

---

### 5. `SharedSurfaceBotCommandPack.ts`

- **File Path**: `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`
- **Current Lines**: 251 lines

#### Current Subcommands
- `list`, `create`, `inspect`, `delete`, `chat`, `review`, `help`
- Tested in `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts`.

#### Required Additions (Pillar 2)
1. In `deps`, support `livingPersonaRegistry` or `livingPersonaEntities: Map<string, LivingPersonaEntity>`.
2. Implement new subcommands:
   - `/bot tone <id> <trait> <val>`:
     - Updates trait score via `entity.updatePosture({ [trait]: Number(val) })`.
     - Responds with localized string: `formatChannelApprovalString('bot.toneUpdated', { id }, ctx.locale)`.
   - `/bot memory <id> [query]`:
     - Calls `entity.queryMemories(query)`.
     - Responds with: `formatChannelApprovalString('bot.memoryInspected', { id, count }, ctx.locale)`.
   - `/bot memory <id> clear`:
     - Calls `entity.clearMemories()`.
     - Responds with: `formatChannelApprovalString('bot.memoryCleared', { id }, ctx.locale)`.
   - `/bot pipeline <chain>`:
     - Parses chain via `parsePipelineCommand(chain, personaIds)`.
     - If syntax error: responds with `formatChannelApprovalString('bot.invalidSyntax', {}, ctx.locale)`.
     - If persona not found: responds with `formatChannelApprovalString('bot.personaNotFound', { id: missingId }, ctx.locale)`.
     - If valid: responds with `formatChannelApprovalString('bot.pipelineStarted', { chain: normalizedChain }, ctx.locale)`.
3. Preserve existing behavior and English outputs for `/bot list`, `/bot create`, `/bot inspect`, `/bot delete`, `/bot review` so existing unit tests in `SharedSurfaceBotCommandPack.test.ts` pass without regression.

---

## Planned Test Suites & Coverage Matrix

| Test File | Component | Core Invariants Verified |
| :--- | :--- | :--- |
| `tests/unit/surface/linguistic-hygiene.test.ts` | 1 & 2 | Zero UI strings outside catalogs; technical exceptions allowlisted |
| `tests/unit/surface/semantic-classifier-threshold.test.ts` | 1 | Fallback to `needs_clarification` on low confidence; zero regex for natural language intent |
| `tests/unit/surface/anti-toctou.test.ts` | 1 | Recursive alphabetical key sorting; canonical hash versioning; replay prevention |
| `tests/unit/surface/multi-pending-approvals.test.ts` | 1 | N concurrent pending approvals tracked with `idempotencyKey` without collisions |
| `tests/unit/roster/living-persona-engine.test.ts` | 2 | `PersonaPostureSchema` validation; posture compilation; memory CRUD via `IMemoryProvider`; pipeline separator normalization (`->`, `→`, `—`, `–`) with dash punctuation protection |
| `tests/channels/ChannelApprovalStrings.test.ts` | 1 | Synchronized with neutral copy (`prompt.hint`, `prompt.clarificationNeeded`, `choices.*`) |
| `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts` | 2 | Regression parity for existing subcommands + coverage for `/bot tone`, `/bot memory`, `/bot pipeline` |

---

## Technical Recommendations for Implementers

1. **Keep `registerPendingSurfaceApproval` strictly backward-compatible** by defaulting new fields: `status = 'pending'`, `idempotencyKey = input.approvalId`, `operationHash = ''`.
2. **Separate sync and async surface interactions**: keep `parseSurfaceInteraction` synchronous for instant button clicks / slash commands, while providing `parseSurfaceInteractionAsync` for semantic text processing.
3. **Respect ESM NodeNext import conventions**: All internal imports must specify the `.js` extension (e.g. `import ... from './SemanticApprovalClassifier.js'`).
4. **Update `tests/channels/ChannelApprovalStrings.test.ts:43`** in lockstep with the catalog change to avoid CI failures.
5. **Always validate pipeline segments against registered persona IDs** to ensure sentences containing em-dashes do not trigger false pipeline executions.

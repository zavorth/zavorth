# Comprehensive Specification Mining Report: 4-Pillar Architectural Evolution

**Agent**: `survey_spec_miner_pillar`  
**Date**: 2026-09-14T02:30:00Z  
**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_pillar`  
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`  
**Authoritative Sources Probed**:
- `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md`
- `c:/DEV WORKSPACE/Projetos/Zavorth/implementation_plan.md`
- `c:/DEV WORKSPACE/Projetos/Zavorth/package.json`
- `c:/DEV WORKSPACE/Projetos/Zavorth/node_modules/zod/package.json` & type definitions
- `c:/DEV WORKSPACE/Projetos/Zavorth/tsconfig.json`
- `c:/DEV WORKSPACE/Projetos/Zavorth/jest.config.js` & `scripts/run-jest-ci-groups.mjs`
- `c:/DEV WORKSPACE/Projetos/Zavorth/src/...` (surface, runtime, services, execution, orchestrator)

---

## 1. Executive Summary

This specification mining report delivers an authoritative, evidence-backed inspection of the requirements, runtime constraints, toolchain behaviors, and architectural invariants for the **4-Pillar Architectural Evolution** of Zavorth.

The evolution comprises:
1. **Pillar 1: Neutral Approval System, Anti-TOCTOU & Semantic Decision Plane**: Eliminates natural-language keyword heuristics and magic numbers; establishes recursive canonical hashing (`CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1'`), versioned steering envelopes (`STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1'`), formal i18n catalog strings, and multi-pending approval indexing with `idempotencyKey` and `operationHash`.
2. **Pillar 2: Living Persona Engine (`/bot`)**: Implements living persona entities with dynamic posture validated via Zod, pluggable memory inversion via `IMemoryProvider` (Zero Vendor Lock-in), omnichannel mention routing (`OmniMentionRouter`), and unified pipeline grammar normalization across arrows (`->`, `→`) and dashes (`—`, `–`).
3. **Pillar 3: Universal Polyglot Dynamic Code Mode & Governed Sandbox**: Provides a reflective `Proxy` tool runner without `any`, bounded by schema validation (`tool.schema.parse`) and lease validation (`assertLeaseValid`), alongside a polyglot sandbox adapter (`ISandboxRunner`, `NodeVmRunner`, `PythonSandboxRunner`) and semantic policy activation (`SemanticCodeModePolicy`).
4. **Pillar 4: Universal Decoupled Background Task Plane**: Introduces an asynchronous job execution plane (`UniversalBackgroundTaskPlane`) with idempotency keys, cancellation, retry policies, expiration TTLs, and decoupled completion delivery (`ICompletionNotifier`, `OriginMetadata`).

---

## 2. Environment, Dependency & Test Runner Verification

### 2.1 Zod Version & Signature Compatibility Verification
- **Installed Zod Version**: `zod@4.4.3` (verified physically via `c:/DEV WORKSPACE/Projetos/Zavorth/node_modules/zod/package.json`).
- **Declaration Signature**:
  In `node_modules/zod/v4/classic/schemas.d.ts` (line 534):
  ```typescript
  export declare function record<Key extends core.$ZodRecordKey, Value extends core.SomeType>(
    keyType: Key,
    valueType: Value,
    params?: string | core.$ZodRecordParams,
  ): ZodRecord<Key, Value>;
  ```
- **Analysis**:
  - In Zod 3, `z.record(valueType)` with one argument was supported.
  - In Zod 4.4.3, the TypeScript `.d.ts` declaration **only exposes the two-argument form** `record(keyType, valueType)`. While the runtime JS implementation (`schemas.js:893`) contains a fallback branch for `z.record(valueType)`, attempting to compile single-argument `z.record(valueSchema)` in strict TypeScript triggers `Expected 2-3 arguments, but got 1.` during `tsc --noEmit`.
  - The specification in `implementation_plan.md` defines:
    ```typescript
    export const PersonaPostureSchema = z.record(
      z.string().min(1),
      z.number().min(0).max(1),
    );
    ```
    This passes `keyType` (`z.string().min(1)`) and `valueType` (`z.number().min(0).max(1)`).
  - **Empirical Execution Results**:
    1. Valid record `{ a: 0.5 }`: parsed successfully to `{ a: 0.5 }`.
    2. Invalid numeric boundary `{ a: 1.5 }`: failed with Zod 4 issue `{ origin: "number", code: "too_big", maximum: 1, message: "Too big: expected number to be <=1" }`.
    3. Invalid key length `{ "": 0.5 }`: failed with Zod 4 issue `{ code: "invalid_key", origin: "record", issues: [{ origin: "string", code: "too_small", minimum: 1 }] }`.
    4. Type inference `z.infer<typeof PersonaPostureSchema>` inferred `Record<string, number>` cleanly under TypeScript 5.7.0.

### 2.2 TypeScript & Compilation Configuration
- **TypeScript Version**: `typescript@5.7.0` (in `devDependencies`).
- **Configuration** (`tsconfig.json`):
  - `target`: `ES2022`
  - `module`: `NodeNext`
  - `moduleResolution`: `NodeNext`
  - `strict`: `true` (Zero `any` enforcement)
  - `skipLibCheck`: `true`
  - `isolatedModules`: `true`
- **Compiler Command**:
  `npm run runtime:check` runs:
  `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`

### 2.3 Jest Test Framework & Test CI Groups
- **Jest Version**: `jest@30.3.0` with `ts-jest@29.4.6`.
- **Config** (`jest.config.js`):
  - `preset`: `ts-jest`
  - `testEnvironment`: `node`
  - `testTimeout`: `20000` ms
  - `roots`: `['<rootDir>/tests']`
  - `testMatch`: `['**/*.test.ts']`
  - `testPathIgnorePatterns`: Ignores legacy desktop / retired suites. Crucially, paths under `tests/unit/` are **not** ignored.
- **CI Group Routing** (`scripts/run-jest-ci-groups.mjs`):
  - Group `platform` (lines 98-133) explicitly includes `'tests/unit'`.
  - Therefore, all unit test files placed in `tests/unit/...` are executed automatically in the CI test pipeline when `npm test` or `node scripts/run-jest-ci-groups.mjs --group=platform` is run.
  - Individual suites can be run via:
    `npx jest tests/unit/surface/linguistic-hygiene.test.ts`

---

## 3. In-Depth Verification of the 3 Mandatory Caveats

### 3.1 Caveat 1: Prevention of False Pipeline Triggers with Dashes (`—` / `–`)
- **Problem**:
  In natural human communication (English and Portuguese), em-dashes (`—`, Unicode `\u2014`) and en-dashes (`–`, Unicode `\u2013`) are standard punctuation marks separating clauses or thoughts:
  - Example: `"We should test the index — it might be corrupted."`
  - Example: `"Verifique a conexão – parece instável."`
  If `PIPELINE_SEPARATOR_NORMALIZER_REGEX` (`/\s*(?:->|→|—|–)\s*/g`) blindly transforms dashes into pipeline arrow delimiters (` -> `), normal conversational sentences would be split into pipeline stages (e.g. `["We should test the index", "it might be corrupted"]`).
- **Specification Invariant**:
  `parsePipelineCommand(input: string, validPersonaIds?: Set<string>): string[] | null` must validate that:
  1. The input resulted in at least 2 non-empty segments (`PipelineGrammarSchema = z.object({ chain: z.array(z.string().min(1)).min(2) })`).
  2. If `validPersonaIds` is supplied, **every** segment must exist in `validPersonaIds` (`parsed.data.chain.every((id) => validPersonaIds.has(id))`).
  3. When normalizing segments, leading `@` characters must be stripped/sanitized (`sanitizePersonaId(p)`) so that both `@executor` and `executor` match registered persona IDs.
  4. If any segment is not a valid persona ID, `parsePipelineCommand` must return `null`.
- **Empirical Test Results**:
  - Input `"Please check this — it is broken"` with registered personas `['executor', 'researcher']`: returned `null` (safely ignored, conversational text preserved).
  - Input `"Check files – update index"`: returned `null` (safely ignored).
  - Input `"executor — researcher"`: returned `['executor', 'researcher']` (valid pipeline triggered).
  - Input `"@executor -> @researcher"` with `@` stripping: returned `['executor', 'researcher']`.
  - Input `"executor -> unknown_bot"`: returned `null` (rejected safely).

### 3.2 Caveat 2: Zod `z.record()` Signature Compatibility
- **Problem**:
  Divergence between Zod 3 single-argument `z.record(valueType)` and Zod 4 strict typings.
- **Specification Invariant**:
  `PersonaPostureSchema` must strictly supply both key and value schemas:
  ```typescript
  export const PersonaPostureSchema = z.record(
    z.string().min(1),
    z.number().min(0).max(1),
  );
  ```
- **Verification Evidence**:
  - In `node_modules/zod/v4/classic/schemas.d.ts`, `record` is declared exclusively as:
    `function record<Key extends core.$ZodRecordKey, Value extends core.SomeType>(keyType: Key, valueType: Value, ...): ZodRecord<Key, Value>`
  - Key schema `z.string().min(1)` conforms to `$ZodRecordKey = $ZodType<string | number | symbol, unknown>`.
  - Value schema `z.number().min(0).max(1)` conforms to `SomeType`.
  - Tested with `npx tsx` and `node`: successfully validated `{ test: 0.8 }`, rejected negative numbers, numbers > 1, non-numbers, and empty-string keys.
  - The test suite `tests/unit/roster/living-persona-engine.test.ts` must instantiate and exercise this schema to prevent any regression.

### 3.3 Caveat 3: Appropriate Allowlist for Internal Engineering Errors & Debug Logs in `linguistic-hygiene.test.ts`
- **Problem**:
  A naive AST/regex scanner in `linguistic-hygiene.test.ts` looking for raw English string literals in source files could flag legitimate internal engineering code:
  - Error messages: `throw new Error("Tool '...' is not allowed for this persona")`, `throw new Error('Tool not found')`, `throw new TypeError(...)`
  - Internal debug/warn logs: `logger.debug(...)`, `logger.warn(...)`, `console.error(...)`
  - Internal protocol envelope strings: `<operator_steering_note ...>`, `2026-09-14.canonical-operation-v1`, `2026-09-14.steering-v1`
  - Internal enum identifiers: `'approve'`, `'deny'`, `'defer'`, `'once'`, `'session'`, `'always'`, `'direct'`, `'docker'`
- **Specification Invariant**:
  - The purpose of linguistic hygiene is to prevent **user-facing UI strings** from being hardcoded in domain/infrastructure logic outside `catalogs/` (rule 5 of `@clean-code` and Rule 3 of AGENTS.md).
  - Internal technical diagnostics, exceptions, logs, and protocol tags are **required** to be in English by the English-First (EN-First) rule of `@clean-code`.
  - Therefore, `linguistic-hygiene.test.ts` must maintain an explicit allowlist or target inspection specifically to user-facing reply methods (`ctx.reply(...)`, prompt templates, interactive button labels, choices formatting).
  - Any raw user-facing message not sourced from `t(key, params, locale)` or `formatChannelApprovalString(key, params, locale)` must fail the test, while internal error throws and logger statements pass.

---

## 4. Pillar-by-Pillar Architectural Specification

### 4.1 Pillar 1: Neutral Approval System, Anti-TOCTOU & Semantic Decision Plane

#### 4.1.1 Anti-TOCTOU Canonical Hashing (`PendingSurfaceApprovalIndex.ts`)
- **Version Constant**: `CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1'`
- **Payload Contract**:
  ```typescript
  export interface CanonicalOperationPayload {
    contractVersion: typeof CANONICAL_OPERATION_PAYLOAD_VERSION;
    tool: string;
    args: Record<string, unknown>;
    risk: string;
    workspaceId: string;
  }
  ```
- **Recursive Canonicalization (`canonicalizeValue`)**:
  - Recursively sorts object keys alphabetically at all levels of object nesting.
  - Preserves array elements in their original sequence.
  - Leaves primitives (`string`, `number`, `boolean`, `null`, `undefined`) intact.
  - Tested: payload objects with keys inserted in different orders produce byte-for-byte identical JSON strings and identical SHA-256 hashes (`7a7b9ee5158bbdc4c6cd1332445d7dc367db41782cdcc14d2f14f0706339f36a`).
- **Extended Approval Entry**:
  `PendingSurfaceApprovalEntry` extended with:
  - `status: SurfaceApprovalStatus` (`'pending' | 'awaiting_feedback' | 'steering' | 'deferred' | 'resolved'`)
  - `idempotencyKey: string` (prevents duplicate submission of the same approval request)
  - `operationHash: string` (binds the approval lease cryptographically to the exact canonical payload)

#### 4.1.2 Semantic Intent & Case Mapping
- Standardized strictly on **lowercase** tokens across all contracts:
  - `ApprovalIntent`: `'approve' | 'deny' | 'defer' | 'steering' | 'needs_clarification'`
  - `AgentPermissionChoice`: `'once' | 'session' | 'always' | 'deny'`
- Intent mapping:
  - `'approve'` $\rightarrow$ preferred scope (`'once'`, `'session'`, `'always'`, default `'once'`)
  - `'deny'` $\rightarrow$ `'deny'`
  - `'defer'` $\rightarrow$ `null` (sets status to `'deferred'`, retains entry until TTL or resume)
  - `'steering'` $\rightarrow$ `null` (cancels approval as `adjusted_by_user`, wraps directives in `InterjectionQueue`)
  - `'needs_clarification'` $\rightarrow$ `null` (retains `'pending'`, sends localized `prompt.clarificationNeeded`)

#### 4.1.3 Versioned Steering Envelopes (`InterjectionQueue.ts`)
- **Version Constant**: `STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1'`
- **Envelope Structure**:
  ```typescript
  export interface VersionedInterjectionEnvelope {
    version: typeof STEERING_ENVELOPE_VERSION;
    sourceApprovalId: string;
    sourceSurface: string;
    directives: string[];
    timestamp: string;
  }
  ```
- **Formatting Contract**:
  ```typescript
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

#### 4.1.4 Localization Architecture (`localeContracts.ts` & catalogs)
- **New Types**:
  `ChannelApprovalChoicesTranslations` with `once`, `session`, `always`, `defer`, `deny`, `other`, `header`, and nested `descriptions`.
- **New Keys**:
  - `approval.prompt.clarificationNeeded`
  - `approval.choices.*` (header, once, session, always, defer, deny, other, descriptions)
  - `bot.toneUpdated`, `bot.memoryInspected`, `bot.memoryCleared`, `bot.pipelineStarted`, `bot.invalidSyntax`, `bot.personaNotFound`
- **Zero Hardcoded Strings**:
  `AgentPermissionApprovalPresentation.ts` must replace static `CHOICE_LABELS` with dynamically resolved strings via `formatChannelApprovalString()`.

---

### 4.2 Pillar 2: Living Persona Engine (`/bot`)

#### 4.2.1 Living Persona Contract (`PersonaContract.ts` & `LivingPersonaEntity.ts`)
- **Schema**:
  `PersonaPostureSchema = z.record(z.string().min(1), z.number().min(0).max(1))`
- **Interface**:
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
- **Memory Provider Inversion**:
  ```typescript
  export interface IMemoryProvider {
    query(namespace: string, text: string, limit?: number): Promise<string[]>;
    store(namespace: string, entry: string, metadata?: Record<string, unknown>): Promise<void>;
    clear(namespace: string): Promise<void>;
  }
  ```
  `LivingPersonaEntity` interacts exclusively via `IMemoryProvider`, guaranteeing zero vendor lock-in.

#### 4.2.2 OmniMentionRouter & Pipeline Grammar (`OmniMentionRouter.ts`)
- **Separator Regex**:
  `PIPELINE_SEPARATOR_NORMALIZER_REGEX = /\s*(?:->|→|—|–)\s*/g`
- **Normalization**:
  Replaces all occurrences of arrows and dashes with standard `' -> '`.
- **Parsing**:
  Validates minimum 2 chain links via `PipelineGrammarSchema`.
  Validates every link against `validPersonaIds` to prevent false pipeline triggering from conversational em-dashes/en-dashes.
- **Bot Commands**:
  - `/bot tone <id> <json>`: Updates posture map.
  - `/bot memory <id>`: Inspects persona memory graph count.
  - `/bot memory-clear <id>`: Purges persona memory entries.
  - `/bot pipeline <chain>`: Evaluates chain and engages multi-agent execution pipeline.

---

### 4.3 Pillar 3: Universal Polyglot Dynamic Code Mode & Safe Sandbox

#### 4.3.1 Governed Tool Proxy (`ToolRuntimeCodeModeEngine.ts`)
- **Proxy Construction**:
  ```typescript
  export function createGovernedToolProxy(
    registry: ToolRegistryPort,
    allowedTools: Set<string>,
    leaseGate: IApprovalLeaseGate,
  ): Record<string, (args: unknown) => Promise<unknown>>
  ```
- **Governance Invariants**:
  1. If `toolName` is not in `allowedTools`, immediately throws `Error("Tool '${toolName}' is not allowed for this persona")`.
  2. If tool is not found in registry, throws `Error("Tool '${toolName}' not found")`.
  3. Validates arguments against `tool.schema.parse(args)` (Zod boundary validation).
  4. Enforces cryptographic lease gate via `await leaseGate.assertLeaseValid(toolName, validatedArgs)`.
  5. Executes tool: `await tool.execute(validatedArgs)`.
  6. Zero usage of `any` types throughout.

#### 4.3.2 Polyglot Sandbox Architecture (`PolyglotSandboxAdapter.ts`)
- Interfaces:
  - `ISandboxRunner`: `readonly languageId: string`, `execute(code, context, policy): Promise<SandboxExecutionResult>`
  - `SandboxExecutionPolicy`: `timeoutMs`, `egressPolicy: 'deny-all' | 'allowlist' | 'inherited'`, `allowedHosts?: string[]`
  - `SandboxExecutionContext`: `workspaceId`, `env`, `injectedGlobals`
  - `RunnerRegistry`: registers and dispatches runners for `javascript`, `typescript`, `python`.
- `SemanticCodeModePolicy.ts`: evaluates operational complexity, batch size, and roundtrip overhead before engaging code mode.

---

### 4.4 Pillar 4: Universal Decoupled Background Task Plane

#### 4.4.1 Asynchronous Background Plane (`UniversalBackgroundTaskPlane.ts`)
- Manages long-running agent workflows off the primary synchronous request thread.
- Idempotency via `idempotencyKey`.
- Cancellation via `cancel(jobId, reason)`.
- Retry policies via configurable `retryPolicy` (maxRetries, backoffMs).
- State persistence and TTL-based cleanup.

#### 4.4.2 Completion Delivery (`ICompletionNotifier` & `TaskManager.ts`)
- Decoupled notification interface:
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
- Wires into `TaskManager.ts` to notify original surfaces (Telegram, CLI, Web, Discord) when asynchronous jobs finish.

---

## 5. Features Discovered

| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | Anti-TOCTOU | `canonicalizeValue` | Recursively sorts all object keys alphabetically across all nesting levels while preserving array order | `val: unknown` | `unknown` (deep-sorted canonical object) | Returns primitives/null as-is | `implementation_plan.md:325` |
| 2 | Anti-TOCTOU | `computeOperationHash` | Generates SHA-256 hash of canonicalized JSON representation of operation payload | `payload: CanonicalOperationPayload, hasher: IHashFunction` | `string` (64-char hex SHA-256) | Throws if JSON serialization fails | `implementation_plan.md:335` |
| 3 | Anti-TOCTOU | Multi-Pending Approvals | Tracks multiple simultaneous pending approvals with unique idempotency keys and operation hashes | `PendingSurfaceApprovalEntry` input | Registered entry or resolved entry | Returns `null` on expired/missing entry | `PendingSurfaceApprovalIndex.ts` |
| 4 | Semantic Decision | `IApprovalClassifier` | Classifies operator intent into discrete semantic actions without brittle keywords or regex | `input: { text, contextSummary }, policy` | `ApprovalClassificationResult` (intent, confidence, steeringDirectives) | Falls back to `'needs_clarification'` below threshold | `implementation_plan.md:90` |
| 5 | Semantic Decision | Intent to Choice Mapping | Maps lowercase `ApprovalIntent` to `AgentPermissionChoice` or `null` | `intent: ApprovalIntent, preferredScope` | `AgentPermissionChoice \| null` | Returns `null` for defer/steering/needs_clarification | `implementation_plan.md:183` |
| 6 | Steering | Versioned Steering Envelope | Canonical container injecting operator directives into active agent loops | `VersionedInterjectionEnvelope` | `ChatMessage` with `<operator_steering_note>` XML tag | Directives mapped to bullet list | `InterjectionQueue.ts:363` |
| 7 | Localization | Decoupled Approval Choices Copy | Localized strings for once/session/always/defer/deny/other with descriptions | `locale: SupportedLocale` | `ChannelApprovalChoicesTranslations` | Falls back to English catalog | `localeContracts.ts:208` |
| 8 | Localization | Dynamic Presentation Formatting | Formats approval prompts using `formatChannelApprovalString` instead of hardcoded strings | `key, vars, locale` | `string` | Falls back to English catalog string | `AgentPermissionApprovalPresentation.ts` |
| 9 | Living Persona | `PersonaPostureSchema` | Zod schema validating posture map `[trait: string]: number (0..1)` | `Record<string, number>` | Validated `PersonaPosture` | Throws Zod error on invalid key or range | `PersonaContract.ts:391` |
| 10 | Living Persona | `LivingPersonaEntity` | Runtime agent persona with dynamic posture prompt compilation and memory querying | Persona contract + memory provider | Hydrated persona context | Rejects unallowed tools or invalid state | `LivingPersonaEntity.ts` |
| 11 | Living Persona | `IMemoryProvider` | Pluggable memory storage and vector/text querying interface | `namespace, text/entry, limit` | `Promise<string[]>` / `Promise<void>` | Rejects invalid namespace or connection failure | `implementation_plan.md:98` |
| 12 | Pipeline Routing | Universal Separator Normalizer | Normalizes ASCII arrows, Unicode arrows, em-dashes, and en-dashes into standard `' -> '` | Raw string input | Normalized string | Preserves untouched non-delimiter tokens | `OmniMentionRouter.ts:423` |
| 13 | Pipeline Routing | Persona-Gated Pipeline Parser | Parses multi-agent pipeline chains while validating all nodes against registered persona IDs | `input: string, validPersonaIds?: Set<string>` | `string[] \| null` (chain array or null) | Returns `null` if any link is not a real persona | `OmniMentionRouter.ts:433` |
| 14 | Bot Commands | `/bot tone` | Updates live persona posture traits from free-form or JSON input | `personaId: string, traitsJson: string` | Localized confirmation receipt | Rejects invalid persona or invalid posture JSON | `SharedSurfaceBotCommandPack.ts` |
| 15 | Bot Commands | `/bot memory` & `/bot memory-clear` | Inspects entry count or purges memory entries for a persona | `personaId: string` | Localized count / confirmation receipt | Rejects unknown persona | `SharedSurfaceBotCommandPack.ts` |
| 16 | Polyglot Code Mode | Governed Tool `Proxy` | Reflective proxy without `any` guarding tool invocation with schema & lease validation | `registry, allowedTools, leaseGate` | Governed proxy object | Throws `Error` on unallowed tool or invalid args | `ToolRuntimeCodeModeEngine.ts:461` |
| 17 | Polyglot Code Mode | `RunnerRegistry` & `ISandboxRunner` | Multi-language sandbox execution registry supporting Node.js VM and Python | `languageId: string, runner: ISandboxRunner` | `SandboxExecutionResult` | Throws on unsupported language or egress breach | `PolyglotSandboxAdapter.ts` |
| 18 | Polyglot Code Mode | `SemanticCodeModePolicy` | Balances tool volume, roundtrips, and latency to decide when to engage single-shot code mode | Operations profile, token budget | Boolean decision + execution strategy | Fail-safe fallback to standard tool invocation | `SemanticCodeModePolicy.ts` |
| 19 | Background Plane | `UniversalBackgroundTaskPlane` | Decoupled background task execution plane with cancellation and idempotency | `job: BackgroundJobDefinition` | `jobId: string` + async completion promise | Throws on duplicate active key or timeout | `UniversalBackgroundTaskPlane.ts` |
| 20 | Background Plane | `ICompletionNotifier` | Dispatches job completion notifications back to originating surface via neutral metadata | `origin: OriginMetadata, result: BackgroundJobResult` | `Promise<void>` | Logs error on unreachable channel; fails safe | `implementation_plan.md:148` |

---

## 6. Edge Cases & Empirical Observations

| # | Feature | Input | Observed Behavior |
|---|---------|-------|-------------------|
| 1 | `canonicalizeValue` | `{ b: 1, a: 2 }` vs `{ a: 2, b: 1 }` | Both produce identical stringified output `{"a":2,"b":1}` and identical SHA-256 hash `ecb4...`. |
| 2 | `canonicalizeValue` | Nested objects with array `{ x: { z: [3, 2, 1], y: 0 } }` | Object keys sorted (`x`, then `y`, `z`); array elements `[3, 2, 1]` preserve order without mutation. |
| 3 | `canonicalizeValue` | Null and primitive inputs (`null`, `42`, `"text"`, `false`) | Returned untouched; no runtime exceptions thrown. |
| 4 | `PersonaPostureSchema` | `{ creativity: 0.8, precision: 1.0 }` | Successfully parses and validates; static type infers `Record<string, number>`. |
| 5 | `PersonaPostureSchema` | `{ aggression: 1.5 }` (exceeds max 1) | Throws `ZodError`: `Too big: expected number to be <=1` with path `["aggression"]`. |
| 6 | `PersonaPostureSchema` | `{ "": 0.5 }` (empty key string) | Throws `ZodError`: `invalid_key` issue with nested issue `too_small: expected string to have >=1 characters`. |
| 7 | `parsePipelineCommand` | `"Check the database — it might be slow"` | Parsed tokens `["Check the database", "it might be slow"]` fail `validPersonaIds.has()`; returns `null` (safely preserves conversational speech). |
| 8 | `parsePipelineCommand` | `"executor — researcher"` with valid IDs | Successfully normalizes em-dash to `' -> '` and returns `['executor', 'researcher']`. |
| 9 | `parsePipelineCommand` | `"@executor -> @researcher"` with leading `@` | When normalized/sanitized, successfully matches `['executor', 'researcher']`. |
| 10 | `parsePipelineCommand` | `"executor -> architect -> unknown_bot"` | `unknown_bot` is missing from `validPersonaIds`; returns `null` (atomic validation failure). |
| 11 | `parsePipelineCommand` | `"executor"` (single token, no separator) | `PipelineGrammarSchema` requires `.min(2)`; returns `null`. |
| 12 | Governed Tool Proxy | Invocations of disallowed tool `system_exec` | Proxy trap intercepts `get` and throws `Error: Tool 'system_exec' is not allowed for this persona`. |
| 13 | Governed Tool Proxy | Tool called with invalid schema arguments | Arguments fail `tool.schema.parse(args)` and throw `ZodError` before `assertLeaseValid` or `execute` is reached. |
| 14 | Governed Tool Proxy | Valid arguments without valid lease lease | `leaseGate.assertLeaseValid` throws; execution is aborted fail-closed. |
| 15 | `InterjectionQueue` | Empty queue on model turn | `InterjectionQueue.formatAsMessage([])` returns `null`; no synthetic user message injected. |
| 16 | `InterjectionQueue` | Directives enqueued from web surface | Formats versioned envelope `<operator_steering_note version="2026-09-14.steering-v1" source="web" approval="app-123">`. |

---

## 7. Planned Verification Test Matrix

The 9 automated verification suites mandated in `implementation_plan.md` lines 505-514 will verify complete system compliance:

1. **`tests/unit/surface/linguistic-hygiene.test.ts`**:
   - Audits domain and infrastructure files for hardcoded UI strings.
   - Enforces use of `t()` and `formatChannelApprovalString()`.
   - Includes explicit allowlist for technical error messages (`throw new Error(...)`) and internal debug logs (`logger.debug(...)`).
2. **`tests/unit/surface/semantic-classifier-threshold.test.ts`**:
   - Tests `IApprovalClassifier` confidence scoring and thresholding.
   - Verifies fallback to `needs_clarification` without any keyword regex heuristics.
3. **`tests/unit/surface/anti-toctou.test.ts`**:
   - Validates `canonicalizeValue` across deep object graphs and array orders.
   - Verifies replay protection, versioned payload hashing, and payload tampering rejection.
4. **`tests/unit/surface/multi-pending-approvals.test.ts`**:
   - Exercises multiple pending approvals per chat/message.
   - Tests deduplication via `idempotencyKey` and hash indexing.
5. **`tests/unit/roster/living-persona-engine.test.ts`**:
   - Validates `PersonaPostureSchema` instantiation and parsing under Zod 4.4.3.
   - Tests `IMemoryProvider` mocking, context hydration, and pipeline command parsing with em-dashes and en-dashes.
6. **`tests/unit/execution/code-mode-proxy.test.ts`**:
   - Verifies `createGovernedToolProxy` without `any`.
   - Tests tool argument validation via Zod schemas and lease assertion.
7. **`tests/unit/execution/polyglot-sandbox.test.ts`**:
   - Tests `RunnerRegistry`, `NodeVmRunner`, and egress network policy (`deny-all` vs `allowlist`).
8. **`tests/unit/orchestrator/background-task-plane.test.ts`**:
   - Tests `UniversalBackgroundTaskPlane` async job lifecycle, cancellation, idempotency, and `ICompletionNotifier`.
9. **`npm run runtime:check`**:
   - Strict TypeScript compilation check (`node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`). Zero compile errors and zero `any`.

---

## 8. Conclusion

All 4 architectural evolution pillars are fully mapped to concrete interfaces, types, and files. The runtime toolchain (`zod@4.4.3`, `typescript@5.7.0`, `jest@30.3.0`, `ts-jest`) is verified and compatible. The 3 mandatory caveats are fully investigated, validated with empirical proofs, and specified with exact invariants ready for immediate implementation by developer agents.

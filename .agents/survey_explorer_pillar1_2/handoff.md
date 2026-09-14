# Handoff Report: Pillar 1 & 2 Architectural Survey

**Agent**: `survey_explorer_pillar1_2`  
**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2`  
**Handoff Type**: Hard (Task Complete)  
**Deliverable**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2/pillar1_2_survey.md`

---

## 1. Observation

1. **`PendingSurfaceApprovalIndex.ts` (`src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`)**:
   - Lines 6-15 define `PendingSurfaceApprovalEntry`:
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
   - Lines 30-58 define `registerPendingSurfaceApproval(input: { approvalId, surface, chatId, messageId, highRisk?, numberedOptions?, ttlMs? })`.
   - Callers across the project:
     - `TelegramSurfaceResponseSender.ts:92`
     - `TelegramPermissionController.ts:383, 456`
     - `DiscordSurfaceResponseSender.ts:179`
     - `DiscordGatewayInboundService.ts:386`
     - `MessagingSurfaceResponseSender.ts:30`
     - `SharedSurfaceResponseSender.ts:105`
     - Test files: `SiblingApprovalStackParity.test.ts:19`, `MessagingSurfaceAdoption.test.ts:30`, `SurfaceProjectionObservability.test.ts:75`, `DiscordSurfaceApprovalDecision.test.ts:225`.

2. **`parseSurfaceInteraction.ts` (`src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.ts`)**:
   - Lines 214-339 define synchronous `parseSurfaceInteraction(input: ParseSurfaceInteractionInput): SemanticInteractionEvent | null`.
   - Unrecognized input currently returns `kind: 'unknown', action: 'unknown'` without semantic fallback (lines 331-338).
   - In `AgentPermissionContract.ts:74, 83`, hardcoded string checks exist:
     `v === 'once' || v === 'run' || v === 'approve' || v === 'allow' || v === 'yes'`
     `v === 'deny' || v === 'reject' || v === 'no' || v === 'block'`

3. **`InterjectionQueue.ts` (`src/runtime/agent/InterjectionQueue.ts`)**:
   - Lines 9-14 define `InterjectionItem`: `{ id, text, source, timestamp }`.
   - Static methods: `enqueue`, `hasPending`, `peekAll`, `dequeueAll`, `clear`, `formatAsMessage`.
   - Active callers: `UnifiedSlashCommandHandler.ts:885`, `ExternalAgentSupervisorService.ts:68, 131`, `steeringBus.ts:44, 48, 52`, `AgentLLMRuntime.ts:108-110`.

4. **`AgentPermissionApprovalPresentation.ts` (`src/services/permission/AgentPermissionApprovalPresentation.ts`)**:
   - Lines 40-45 hardcode `CHOICE_LABELS: Record<AgentPermissionChoice, string> = { once: 'Run once', session: 'Session', always: 'Always', deny: 'Deny' }`.
   - Lines 134-139 and 198-204 hardcode body text lines (`'Choose how to allow this action:'`, `'• Run once — this time only'`).

5. **Localization Catalogs & Test Coupling**:
   - `localeContracts.ts:289-322` defines `ChannelApprovalPromptTranslations` (only `entry`, `hint`). Lacks `clarificationNeeded`, `choices`, and `bot`.
   - `channelApprovalStrings.ts:13-28` defines `ChannelApprovalMessageKey`.
   - `catalogs/en.ts:145-147` contains prescriptive copy:
     `hint: 'Reply 1 (or the ref) to allow once, approve / approve session / approve always, reject (or deny) to refuse, or reply other to type your answer.'`
   - `tests/channels/ChannelApprovalStrings.test.ts:43` asserts this exact string:
     `expect(formatChannelApprovalString('prompt.hint', {}, 'en-US')).toBe('Reply 1 (or the ref) to allow once, approve / approve session / approve always, reject (or deny) to refuse, or reply other to type your answer.');`

6. **Zod & `PersonaContract.ts` (`src/runtime/agent/roster/PersonaContract.ts`)**:
   - `package.json:1074` declares `"zod": "^4.3.6"`.
   - `z.record(z.string().trim().min(1), ...)` is widely used across `src/ai-gateway/shared/validation/schema-provider.ts:137, 239`.

7. **`SharedSurfaceBotCommandPack.ts` (`src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`)**:
   - Lines 38-66 handle subcommands: `list`, `create`, `inspect`, `delete`, `chat`, `review`, and fallback help.
   - Tested in `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts` lines 44-165.

---

## 2. Logic Chain

1. **Anti-TOCTOU Non-Breaking Migration**:
   - Observation 1 shows multiple existing gateways and tests call `registerPendingSurfaceApproval` with only 4 required arguments (`approvalId`, `surface`, `chatId`, `messageId`).
   - If `status`, `idempotencyKey`, and `operationHash` were made strictly mandatory without default values, over 10 existing test suites and gateway senders would break.
   - Therefore, `registerPendingSurfaceApproval` must default `status = 'pending'`, `idempotencyKey = input.approvalId`, and `operationHash = ''` (or compute from `input.payload` + `input.hasher` if supplied).

2. **Decoupled Semantic Decision Inversion**:
   - Observation 2 shows `parseSurfaceInteraction` is synchronous and widely called by synchronous channel adapters (`tryConsumeMessagingPermissionText` in `MessagingSurfaceResponseSender.ts`).
   - Turning `parseSurfaceInteraction` into an exclusively `async` function would break synchronous call sites.
   - Therefore, an asynchronous counterpart `parseSurfaceInteractionAsync(input, classifier, policy)` or semantic helper should be exposed for free-text processing, while synchronous button and numbered reply parsing remains intact.

3. **Steering Invariant & Versioned Envelopes**:
   - Observation 3 shows `InterjectionQueue` is actively invoked in production execution loops (`AgentLLMRuntime.ts`, `ExternalAgentSupervisorService.ts`).
   - To support `VersionedInterjectionEnvelope` (`2026-09-14.steering-v1`) without disrupting existing callers, `InterjectionQueue` must add `enqueueEnvelope(envelope)` while retaining `enqueue(text, source)` and `dequeueAll()`.

4. **Linguistic Neutrality & Safe Test Migration**:
   - Observations 4 and 5 show hardcoded UI text in `AgentPermissionApprovalPresentation.ts` and prescriptive verb hints in `catalogs/en.ts` and `catalogs/pt.ts`.
   - Furthermore, `tests/channels/ChannelApprovalStrings.test.ts:43` asserts the old prescriptive hint verbatim.
   - Therefore, `AgentPermissionApprovalPresentation.ts` must be parameterized with `locale?: string | null` and resolved via `formatChannelApprovalString`, and `ChannelApprovalStrings.test.ts` must be updated concurrently to match the new neutral catalog copy.

5. **Living Persona Posture & Punctuation Protection**:
   - Observation 6 confirms Zod 4.3.6 compatibility with `PersonaPostureSchema`.
   - `OmniMentionRouter.ts` must parse pipelines with separator normalizer `/\s*(?:->|→|—|–)\s*/g`.
   - Because standard text can use em-dashes (`—`) as grammatical punctuation, `parsePipelineCommand` must validate each segment against `validPersonaIds` (or check for explicit `/bot pipeline` command) to prevent false pipeline triggers.

---

## 3. Caveats

1. **Network & External Provider Mocking in Tests**: In unit tests (e.g. `semantic-classifier-threshold.test.ts`), `IApprovalClassifier` must be testable with injected mock completions or simulated responses rather than real external LLM API calls.
2. **Pillars 3 & 4 Boundary**: Pillar 3 (Polyglot Sandbox / Tool Runtime Code Mode) and Pillar 4 (Background Task Plane) were out of scope for this survey; only cross-pillar contracts (`IMemoryProvider`, `OriginMetadata`, `ICompletionNotifier`) were checked for naming conflicts.

---

## 4. Conclusion

Pillars 1 and 2 are architecturally coherent, well-defined, and fully implementable with zero breaking changes to existing channel gateways, provided:
- Backward-compatible defaults are used in `PendingSurfaceApprovalIndex.ts`.
- Synchronous interaction parsing is preserved alongside new asynchronous classifier capabilities.
- `AgentPermissionApprovalPresentation.ts` routes all strings through `formatChannelApprovalString`.
- `tests/channels/ChannelApprovalStrings.test.ts` is synchronized with the new neutral prompt hint.
- `OmniMentionRouter.ts` guards against false pipelines from em-dash punctuation.

All detailed findings, contracts, interfaces, and migration steps have been written to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2/pillar1_2_survey.md`.

---

## 5. Verification Method

1. **Inspect Survey Artifacts**:
   - Inspect `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2/pillar1_2_survey.md`.
   - Verify all 8 files for Component 1 and 5 files for Component 2 have detailed contract and caller mappings.
2. **Verify Zod Compatibility**:
   - Run node one-liner:
     `node -e "const { z } = require('zod'); const s = z.record(z.string().min(1), z.number().min(0).max(1)); console.log(s.safeParse({ caution: 0.8 }));"`
3. **Verify Existing Tests**:
   - `npx jest tests/domain/surface/SurfaceInteractionNormalizer.test.ts`
   - `npx jest tests/domain/surface/SharedSurfaceBotCommandPack.test.ts`
   - `npx jest tests/channels/ChannelApprovalStrings.test.ts`
   - `npx jest tests/runtime/agent/InterjectionQueue.test.ts`

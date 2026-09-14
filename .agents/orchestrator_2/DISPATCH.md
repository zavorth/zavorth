## 2026-09-13T23:23:02Z

Implement the complete 4-pillar architectural evolution of Zavorth following implementation_plan.md to the letter in c:/DEV WORKSPACE/Projetos/Zavorth, ensuring 100% language-agnostic logic, zero hardcoded UI strings, zero regex for intent, cryptographic anti-TOCTOU, living personas, polyglot dynamic code mode, and universal background task plane. Working directory: c:/DEV WORKSPACE/Projetos/Zavorth. Integrity mode: development.

Core Requirements & Structure:
1. Component 1: Neutral Approval System, Anti-TOCTOU, and Semantic Decision
   - Modify: PendingSurfaceApprovalIndex.ts, parseSurfaceInteraction.ts, InterjectionQueue.ts, AgentPermissionApprovalPresentation.ts, localeContracts.ts, channelApprovalStrings.ts, catalogs/en.ts, catalogs/pt.ts
   - New: SemanticApprovalClassifier.ts
   - Lowercase casing mapping, recursive canonicalization anti-TOCTOU with contractVersion, versioned steering envelope.
2. Component 2: Living Persona Engine (`/bot`)
   - Modify: PersonaContract.ts, DynamicPersonaCompilerService.ts, SharedSurfaceBotCommandPack.ts, catalogs/en.ts, catalogs/pt.ts
   - New: LivingPersonaEntity.ts, OmniMentionRouter.ts
   - Zod-validated neutral posture with PersonaIsolationMode reuse, IoC memory via IMemoryProvider, omnichannel mention router and pipeline separator normalizer.
3. Component 3: Universal Polyglot Dynamic Code Mode & Secure Sandbox
   - Modify: ToolRuntimeCodeModeEngine.ts
   - New: PolyglotSandboxAdapter.ts, SemanticCodeModePolicy.ts
   - Dynamic reflexive Proxy with zero `any`, ISandboxRunner registry, semantic activation policy.
4. Component 4: Universal Decoupled Background Task Plane
   - Modify: TaskManager.ts
   - New: UniversalBackgroundTaskPlane.ts
   - Idempotency, cancellation, retry policy, decoupled completion notifier via ICompletionNotifier with OriginMetadata.
5. Automated Verification Suites:
   - tests/unit/surface/linguistic-hygiene.test.ts
   - tests/unit/surface/semantic-classifier-threshold.test.ts
   - tests/unit/surface/anti-toctou.test.ts
   - tests/unit/surface/multi-pending-approvals.test.ts
   - tests/unit/roster/living-persona-engine.test.ts
   - tests/unit/execution/code-mode-proxy.test.ts
   - tests/unit/execution/polyglot-sandbox.test.ts
   - tests/unit/orchestrator/background-task-plane.test.ts
   - TypeScript check (`npm run runtime:check` or `npx tsc --noEmit`) with zero errors and zero `any`.
6. Mandatory Code Review Caveats:
   - Avoid false pipeline triggers with dashes (`—`/`–`) by validating against real persona IDs.
   - Verify `z.record()` signature compatibility with the installed Zod version.
   - Ensure an appropriate allowlist for internal engineering errors and debug logs in `linguistic-hygiene.test.ts`.

## 2026-09-14T04:43:32Z

Sentinel liveness check: Please update your progress.md and BRIEFING.md with your latest execution status and milestone completions.

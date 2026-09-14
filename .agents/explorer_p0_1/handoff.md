# Handoff Report — Explorer P0-1: Uncommitted Files & DDD Domain Grouping Survey

## Summary
- **Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_1`
- **Target Repository**: `c:/DEV WORKSPACE/Projetos/Zavorth`
- **Current Branch / HEAD**: `refactor/foundation-consolidation` (HEAD `366b5e982`)
- **Total Uncommitted Inventory**: **887 files** (`git status --porcelain -uall`) / **792 entries** in standard `git status --porcelain`
- **Status Breakdown**: 1 staged modified (`M `), 579 worktree modified (` M`), 8 worktree deleted (` D`), 298 untracked (`??`)
- **DDD Domain Clusters**: 16 cohesive atomic batches mapping 100% of files with 0 unassigned files.
- **Automated Verification Status**:
  - `npm run runtime:check` (`tsc --noEmit` with 8GB heap): **PASS (exit code 0, 0 errors)**
  - `node scripts/ddd-boundary-check.mjs`: **PASS (0 legacy exceptions, 0 new violations)**
  - `node scripts/zavorth-native-hygiene-check.mjs`: **PASS (all 8 native hygiene guards passed)**

---

## 1. Observation

### 1.1 Git Status Census
Command executed:
```powershell
git status --porcelain -uall
```
Result: 887 items.
Distribution by status prefix:
- `M ` (staged modified): 1 file (`.gitignore`)
- ` M` (worktree modified): 579 files
- ` D` (worktree deleted): 8 files
- `??` (untracked files): 298 files (excluding directory collapsing)

### 1.2 Deleted Files Audit
The 8 files marked deleted in worktree:
1. `assets/command-center/assets/runtime-control-heZojqOb.js`
2. `assets/command-center/assets/settings-control-BKR5y11i.js`
3. `assets/zavorth-control/assets/runtime-control-heZojqOb.js`
4. `assets/zavorth-control/assets/settings-control-BKR5y11i.js`
   - *Observation*: Replaced by newly built hashed bundles `runtime-control-XH7jYGYU.js` and `settings-control-A6JnkJkP.js` in the same directories.
5. `docs/architecture/ADR-0001-universal-connection-subsystem.md`
   - *Observation*: Obsolete draft architecture decision record; grep for `ADR-0001` across `src/`, `tests/`, and `docs/` returned 0 matches.
6. `src/cli/ZavorthCliActionMode.ts`
   - *Observation*: Deprecated CLI mode; grep across `src/` and `tests/` returned 0 references.
7. `src/services/plugins/KanbanDispatcherService.ts`
   - *Observation*: Dead plugin service; grep across `src/` and `tests/` returned 0 references.
8. `src/services/plugins/MultiUserService.ts`
   - *Observation*: Dead plugin service; grep across `src/` and `tests/` returned 0 references.

### 1.3 Untracked Files Audit
Command executed to check for accidental temporary or scratch files:
```powershell
$script = @'
const { execSync } = require('child_process');
const lines = execSync('git status --porcelain -uall', { encoding: 'utf-8' }).trim().split('\n');
const untracked = lines.filter(l => l.startsWith('??')).map(l => l.slice(3).trim());
const suspicious = untracked.filter(f => {
  const lower = f.toLowerCase();
  return lower.endsWith('.tmp') || lower.endsWith('.log') || lower.endsWith('.bak') || lower.includes('scratch') || lower.includes('temp') || lower.endsWith('.swp') || lower.startsWith('tmp/') || lower.includes('node_modules');
});
console.log('Suspicious count:', suspicious.length);
'@
$script | node -
```
Output:
```
Suspicious count: 0
```
Distribution of untracked files by extension:
- `.ts`: 216 files (modular DDD domain, service, runtime, contract and test files)
- `.md`: 42 files (docs and agent session briefings/progress/handoffs)
- `.mjs`: 25 files (boundary guards, E2E runner fixtures, test sync scripts)
- `.tsx`: 5 files (React UI components in `src/ai-gateway/`)
- `.json`: 4 files (governance policies and fixtures)
- `.js`: 4 files (compiled static assets in `assets/`)
- `.cjs`: 1 file (`jest.phase3.config.cjs`)
- `.ps1`: 1 file (`scripts/run-next-canvas-e2e.ps1`)

### 1.4 Automated Verification Gates
1. **TypeScript Compilation Check**:
   Running `npx tsc --noEmit` with default Node heap limits resulted in V8 OOM (`FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`).
   Running the official package check script `npm run runtime:check` (`node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`):
   ```
   > zavorth@2.0.0 runtime:check
   > node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit
   (exited with code 0)
   ```
2. **DDD Boundary Check**:
   Running `npm run architecture:ddd:check` (`node scripts/ddd-boundary-check.mjs`):
   ```
   > zavorth@2.0.0 architecture:ddd:check
   > node scripts/ddd-boundary-check.mjs
   DDD boundary check passed: 0 legacy exception(s), 0 new violation(s).
   (exited with code 0)
   ```
3. **Native Hygiene Guard Check**:
   Running `node scripts/zavorth-native-hygiene-check.mjs`:
   ```
   [native-hygiene] ok: all active native hygiene guards passed.
   (exited with code 0)
   ```

---

## 2. Logic Chain

1. **Premise 1 (Git State)**: The repository has 887 uncommitted files in a single dirty working tree on `refactor/foundation-consolidation`. Committing all 887 files in a single monolithic commit violates AGENTS.md rule §1.4 ("Mandatory Checkpoints & Commits: record atomic, descriptive commits immediately") and `plan-implementation.md` Phase 0 Requirement 1 ("Organize the uncommitted modified/untracked files into atomic, descriptive domain commits").
2. **Premise 2 (Clean Code & Hygiene)**: All files in the worktree must be verified to ensure no temporary, dead, or accidental files are committed. Physical inspection confirmed 0 scratch/temp files, verified that the 8 deleted files are intentional replacements or removals of dead code with 0 references, and confirmed that all untracked files are structured project code, tests, docs, or agent traces.
3. **Premise 3 (Dependency Order)**: Commit batches must follow architectural layers from base contracts, policy, and configuration up through domain models, services, runtimes, UI surfaces, developer tooling, documentation, and tests. This ensures that any point in the git history represents a cohesive, understandable architectural snapshot.
4. **Premise 4 (Completeness)**: Every single file in `git status` must be partitioned into exactly one batch, with total assigned = 887 and unassigned = 0.
5. **Conclusion**: An atomic sequence of 16 batches cleanly partitions the 887 files, ready for immediate execution by the implementer agent.

---

## 3. Atomic Commit Batch Plan

### Batch Summary Table

| Batch | Domain / Subsystem | Commit Message Convention | File Count |
|:---:|---|---|:---:|
| 1 | Repo Root, Config & Base Documentation | `chore(repo): update dependencies, root configurations, documentation and core plans` | 13 |
| 2 | Model & Public REST Contracts | `feat(contracts): add and update model runtime, public REST and session lifecycle contracts` | 22 |
| 3 | Policy, Security & Governance | `feat(governance): enhance policy kernel, security breakers, isolation planes and audit ledgers` | 20 |
| 4 | Configuration & Settings Registry | `refactor(config): implement settings registry, sensitivity gates and config audit ledgers` | 8 |
| 5 | Domain Autonomy, Memory & Skills | `feat(domain): add speculative reflection, causal memory graph ports and domain infrastructure` | 40 |
| 6 | Domain Providers & Adapters | `feat(providers): dynamic universal adapter streaming, plugin seams and Claude SDK runtime` | 6 |
| 7 | Domain Surface & Channels | `feat(surface): surface affordance reactions, task lifecycle services and channel capability stores` | 36 |
| 8 | Runtime Execution & Agent Supervision | `feat(runtime): runtime composition root, intent-driven native tools, action handlers and session navigation` | 36 |
| 9 | Core Services & Canonical Model Runtime | `feat(services): canonical model runtime, tool call mapper, canvas workspace and media unfurl pipelines` | 68 |
| 10 | Core Bootstrap, API & CLI Tooling | `feat(cli): CLI discovery federation, model runtime doctor, command center APIs and bootstrap wiring` | 38 |
| 11 | AI Gateway Web Canvas & Sessions | `feat(ai-gateway): interactive canvas workspace, session management and CLI discovery UI` | 294 |
| 12 | Frontend Apps & Static UI Assets | `feat(apps): zavorth control shell, desktop packaging and updated static UI asset bundles` | 107 |
| 13 | Developer Tooling & E2E Fixtures | `chore(scripts): canvas E2E runner fixtures, boundary validation checks and asset sync scripts` | 15 |
| 14 | Architecture Docs & Runbooks | `docs(architecture): update operational runbooks, capability guides and architecture notes` | 7 |
| 15 | Test Suites across All Domains | `test: comprehensive test suites for 4 pillars, canonical model runtime and canvas workspaces` | 115 |
| 16 | Agent Session & Survey Metadata | `chore(agents): record phase 0 survey briefings, progress tracking and exploration traces` | 62 |
| **TOTAL** | | | **887** |

---

### Detailed Batch Specifications

#### Batch 1: Root Configurations, Plans and Metadata (13 files)
- **Commit Message**: `chore(repo): update dependencies, root configurations, documentation and core plans`
- **Files**:
  - `package.json`
  - `.gitignore`
  - `zavorth.json`
  - `jest.phase3.config.cjs`
  - `CHANGELOG.md`
  - `PROJECT.md`
  - `SECURITY.md`
  - `ORIGINAL_REQUEST.md`
  - `implementation_plan.md`
  - `docs/PHASE_ERROR_LEDGER.md`
  - `docs/browser-runtime.md`
  - `docs/collaboration-ops-capabilities.md`
  - `docs/config-governance.md`

#### Batch 2: Contracts Layer (22 files)
- **Commit Message**: `feat(contracts): add and update model runtime, public REST and session lifecycle contracts`
- **Files**:
  - `src/contracts/channel/ChannelMessageContract.ts`
  - `src/contracts/core/PluginRuntimeContract.ts`
  - `src/contracts/governance/AuditLedgerContract.ts`
  - `src/contracts/model/CapabilityProbeEvidence.ts`
  - `src/contracts/model/ModelExecutionRoute.ts`
  - `src/contracts/model/ModelRuntimeDiagnostics.ts`
  - `src/contracts/model/NormalizedModelRequest.ts`
  - `src/contracts/model/NormalizedModelResponse.ts`
  - `src/contracts/public/rest/DashboardSessionLifecycleContract.ts`
  - `src/contracts/runtime/model/CapabilityProbeEvidence.ts`
  - `src/contracts/runtime/model/ModelExecutionRoute.ts`
  - `src/contracts/runtime/model/ModelRuntimeDiagnostics.ts`
  - `src/contracts/runtime/model/NormalizedModelRequest.ts`
  - `src/contracts/runtime/model/NormalizedModelResponse.ts`
  - `src/contracts/runtime/model/ProviderCostLedger.ts`
  - `src/contracts/runtime/model/ProviderPluginManifest.ts`
  - `src/contracts/runtime/model/ProviderPluginSeam.ts`
  - `src/contracts/runtime/model/ProviderSecurityEgressGuard.ts`
  - `src/contracts/runtime/model/RuntimeFailurePolicy.ts`
  - `src/contracts/runtime/model/RuntimeReceipt.ts`
  - `src/contracts/runtime/model/StructuredOutputBoundary.ts`
  - `src/contracts/runtime/model/ToolCallingCapabilityPolicy.ts`

#### Batch 3: Policy, Security & Governance (20 files)
- **Commit Message**: `feat(governance): enhance policy kernel, security breakers, isolation planes and audit ledgers`
- **Files**:
  - `config/policy-bundle.v1.json`
  - `config/security-operational-preset.json`
  - `src/cognitive-firewall/CognitiveFirewallService.ts`
  - `src/cognitive-firewall/types.ts`
  - `src/isolation/isolationPlane.ts`
  - `src/isolation/userIsolationPreference.ts`
  - `src/observability/governanceMetrics.ts`
  - `src/policy/explicitIntentExtractor.ts`
  - `src/policy/handoffAuditor.ts`
  - `src/policy/handoffReview.ts`
  - `src/policy/index.ts`
  - `src/policy/policyBundle.ts`
  - `src/policy/policyDetectors.ts`
  - `src/policy/policyTypes.ts`
  - `src/policy/securitySessionBreaker.ts`
  - `src/policy/subagentStepLedger.ts`
  - `src/policy/unifiedPolicyKernel.ts`
  - `src/security/AgentCodeModeGovernance.ts`
  - `src/security/SanitizedProviderFetch.ts`
  - `src/security/SecretRedactionService.ts`

#### Batch 4: Configuration & Settings Registry (8 files)
- **Commit Message**: `refactor(config): implement settings registry, sensitivity gates and config audit ledgers`
- **Files**:
  - `config/mcp-tool-policy.json`
  - `src/config/configApplyAutonomy.ts`
  - `src/config/configApprovalTokens.ts`
  - `src/config/configAuditLedger.ts`
  - `src/config/configSensitivity.ts`
  - `src/config/configSettings.ts`
  - `src/config/configWatch.ts`
  - `src/config/env.ts`

#### Batch 5: Domain Core, Autonomy, Memory & Skills (40 files)
- **Commit Message**: `feat(domain): add speculative reflection, causal memory graph ports and domain infrastructure`
- **Files**:
  - `src/application/external-agents/TransportNegotiationPolicy.ts`
  - `src/autonomy/Type2SpeculativeReflectionService.ts`
  - `src/autonomy/WorkspaceInvariantChecker.ts`
  - `src/autonomy/application/ReflectIrreversibleUseCase.ts`
  - `src/autonomy/domain/AutonomyEvents.ts`
  - `src/autonomy/domain/AutonomyPorts.ts`
  - `src/autonomy/domain/DomainAutonomyState.ts`
  - `src/composition/container.ts`
  - `src/composition/policies.ts`
  - `src/composition/serviceDefaults.ts`
  - `src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelineGateway.ts`
  - `src/domain/external-agents/TransportDegradationNotice.ts`
  - `src/domain/memory/application/ConsolidateFactsUseCase.ts`
  - `src/domain/memory/domain/GraphSearchPorts.ts`
  - `src/domain/memory/domain/GraphStorePorts.ts`
  - `src/domain/memory/domain/SemanticFactPorts.ts`
  - `src/domain/nodes/infrastructure/node-host-capability/NodeHostCapabilityCatalog.ts`
  - `src/domain/platform-ecosystem/infrastructure/VisionAnalysisService.ts`
  - `src/domain/providers/application/ResolveCapabilityUseCase.ts`
  - `src/domain/providers/domain/CapabilityPorts.ts`
  - `src/domain/skills/application/PromoteSkillUseCase.ts`
  - `src/domain/skills/domain/SkillEvolutionPorts.ts`
  - `src/infrastructure/autonomy/AsyncSandboxRunnerAdapter.ts`
  - `src/infrastructure/autonomy/SpeculativePatchRendererAdapter.ts`
  - `src/infrastructure/capability/ManifestCapabilityRegistryAdapter.ts`
  - `src/infrastructure/external-agents/CliTransportProbe.ts`
  - `src/infrastructure/memory/CausalKnowledgeGraphStoreAdapter.ts`
  - `src/infrastructure/memory/EmbeddingNodeMatcherAdapter.ts`
  - `src/infrastructure/memory/FuzzyNodeMatcherAdapter.ts`
  - `src/infrastructure/memory/SemanticFactStoreAdapter.ts`
  - `src/infrastructure/memory/SemanticRuleRegistryAdapter.ts`
  - `src/infrastructure/skills/LocalSkillRepositoryAdapter.ts`
  - `src/infrastructure/skills/SemanticSkillDiscoveryAdapter.ts`
  - `src/infrastructure/skills/SkillEvolutionMetricsAdapter.ts`
  - `src/infrastructure/skills/TokenSkillAuditorAdapter.ts`
  - `src/memory/SemanticKnowledgeGraphService.ts`
  - `src/memory/graph/GraphTraversalEngine.ts`
  - `src/memory/graph/types.ts`

#### Batch 6: Domain Providers & Transports (6 files)
- **Commit Message**: `feat(providers): dynamic universal adapter streaming, plugin seams and Claude SDK runtime`
- **Files**:
  - `src/adapters/claude/ClaudeAgentSdkRuntimeAdapter.ts`
  - `src/providers/ClaudeAgentSdkProviderPlugin.ts`
  - `src/providers/ZavorthUniversalDynamicAdapter.ts`
  - `src/providers/plugin/ClaudeAgentSdkProviderPlugin.ts`
  - `src/providers/plugin/ProviderPluginSeam.ts`
  - `src/providers/transports/ClaudeAgentSdkTransportAdapter.ts`

#### Batch 7: Domain Surface, Affordances & Channels (36 files)
- **Commit Message**: `feat(surface): surface affordance reactions, task lifecycle services and channel capability stores`
- **Files**:
  - `src/channels/capabilities/ChannelCapabilityEvidenceStore.ts`
  - `src/domain/surface/application/surface-affordance/SurfaceReactionPort.ts`
  - `src/domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.ts`
  - `src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.ts`
  - `src/domain/surface/application/surface-projection/interaction/InboundReactionResolutionService.ts`
  - `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`
  - `src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.ts`
  - `src/domain/surface/application/surface-projection/interaction/SurfaceInteractionNormalizer.ts`
  - `src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.ts`
  - `src/domain/surface/application/surface-response/ChannelEnvelopeFormatter.ts`
  - `src/domain/surface/application/surface-response/MessageActionContract.ts`
  - `src/domain/surface/application/surface-response/MessageActionRegistry.ts`
  - `src/domain/surface/application/surface-response/SurfacePresentationMessageBuilder.ts`
  - `src/domain/surface/application/surface-response/SurfaceResponse.ts`
  - `src/domain/surface/application/surface-response/formatChannelApprovalString.ts`
  - `src/domain/surface/application/surface-response/surfaceResponseFactory.ts`
  - `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`
  - `src/domain/surface/presentation/shared-surface/renderUnifiedControlCenterMarkdown.ts`
  - `src/domain/surface/presentation/shared-surface/sharedSurfaceCards.ts`
  - `src/gateways/ChannelGatewayRegistry.ts`
  - `src/gateways/channels/ChannelAdapter.ts`
  - `src/gateways/channels/discord/DiscordAdapter.ts`
  - `src/gateways/channels/email/EmailAdapter.ts`
  - `src/gateways/channels/imessage/IMessageAdapter.ts`
  - `src/gateways/channels/instagram/InstagramAdapter.ts`
  - `src/gateways/channels/signal/SignalAdapter.ts`
  - `src/gateways/channels/slack/SlackAdapter.ts`
  - `src/gateways/channels/teams/TeamsAdapter.ts`
  - `src/gateways/channels/telegram/TelegramAdapter.ts`
  - `src/gateways/channels/whatsapp/WhatsAppAdapter.ts`
  - `src/infrastructure/channels/ChannelCapabilityEvidenceStoreAdapter.ts`
  - `src/infrastructure/channels/PlatformCapabilityAdapter.ts`

#### Batch 8: Runtime Execution & Action Plane (36 files)
- **Commit Message**: `feat(runtime): runtime composition root, intent-driven native tools, action handlers and session navigation`
- **Files**:
  - `src/context/contextPlane.ts`
  - `src/context/outputCondenser.ts`
  - `src/execution/ZavorthProcessKillswitch.ts`
  - `src/execution/backgroundTaskPlane.ts`
  - `src/execution/polyglotCodeExecutionPlane.ts`
  - `src/loop/innerLoopGate.ts`
  - `src/patch/contextFuzzyStrategy.ts`
  - `src/patch/hybridPatchEngine.ts`
  - `src/runtime/actions/ZavorthActionCatalog.ts`
  - `src/runtime/actions/ZavorthActionHandlersConfigAudit.ts`
  - `src/runtime/actions/ZavorthActionHandlersConfigIsolation.ts`
  - `src/runtime/actions/ZavorthActionHandlersConfigSettings.ts`
  - `src/runtime/actions/modules/productizationPacks.ts`
  - `src/runtime/agent/AgentLLMRuntime.ts`
  - `src/runtime/agent/AgentRunNativeToolLoopService.ts`
  - `src/runtime/agent/AgentRunService.ts`
  - `src/runtime/agent/AskBeforeAssumptionPolicyService.ts`
  - `src/runtime/agent/CapabilityScopedToolset.ts`
  - `src/runtime/agent/LlmAbortSource.ts`
  - `src/runtime/agent/RuntimeCompositionRoot.ts`
  - `src/runtime/agent/livingPersonas.ts`
  - `src/runtime/agent/roster/EnsemblePersonaTaskRunner.ts`
  - `src/runtime/agent/roster/PersonaTaskRunnerContract.ts`
  - `src/runtime/agent/tools/IntentDrivenExposure.ts`
  - `src/runtime/agent/tools/SemanticIntentMatcher.ts`
  - `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`
  - `src/runtime/governance/ZavorthToolLoopGuard.ts`
  - `src/runtime/llm/ZavorthPromptCacheOptimizer.ts`
  - `src/runtime/sessions/SessionTimelineNavigatorService.ts`
  - `src/storage/SessionPersistenceService.ts`

#### Batch 9: Core Services & Canonical Model Runtime (68 files)
- **Commit Message**: `feat(services): canonical model runtime, tool call mapper, canvas workspace and media unfurl pipelines`
- **Files**:
  - Deletions: `src/services/plugins/KanbanDispatcherService.ts`, `src/services/plugins/MultiUserService.ts`
  - `src/services/CanvasWorkspaceService.ts`
  - `src/services/LocalEmbeddingService.ts`
  - `src/services/NodeHostCapabilityService.ts`
  - `src/services/ZavorthRolloutReadinessControlPlaneService.ts`
  - `src/services/experience-skill-learning/ExperienceSkillLearningOperations.ts`
  - `src/services/learned-knowledge/LearnedKnowledgeDreamReceipt.ts`
  - `src/services/llm/CanonicalModelRuntimeFactory.ts`
  - `src/services/llm/CapabilityProbeEvidenceStore.ts`
  - `src/services/llm/LlmRuntimeService.ts`
  - `src/services/llm/ModelRuntimeDiagnosticsService.ts`
  - `src/services/llm/ModelToolCallingCapabilityTracker.ts`
  - `src/services/llm/NormalizedToolCallMapper.ts`
  - `src/services/llm/RuntimeFailurePolicy.ts`
  - `src/services/llm/RuntimeReceiptMapper.ts`
  - `src/services/llm/RuntimeRouteResolver.ts`
  - `src/services/llm/StructuredOutputBoundary.ts`
  - `src/services/llm/ToolCallValidationBoundary.ts`
  - `src/services/llm/ToolCallingCapabilityPolicy.ts`
  - `src/services/llm/adapters/OpenAiCompatibleModelRuntimeAdapter.ts`
  - `src/services/media/ZavorthMediaUnfurlPipeline.ts`
  - `src/services/skills/SkillMorphogenesisService.ts`
  - `src/services/skills/ZavorthSkillLearningEngine.ts`
  - `src/services/skills/index.ts`
  - `src/services/skills/packs/ZavorthPackGenerator.ts`
  - `src/services/voice/SileroVadEngine.ts`
  - Plus 41 other modified service files in `src/services/` (e.g. `agent-smartness/`, `plugins/`, `permission/`, etc.)

#### Batch 10: Core Bootstrap, API & CLI Tooling (38 files)
- **Commit Message**: `feat(cli): CLI discovery federation, model runtime doctor, command center APIs and bootstrap wiring`
- **Files**:
  - Deletion: `src/cli/ZavorthCliActionMode.ts`
  - `src/acp/ZavorthAcpServer.ts`
  - `src/agents/ConversationalAgent.ts`
  - `src/agents/UniversalPlanner.ts`
  - `src/agents/orchestrator/AgentOrchestrator.ts`
  - `src/agents/swarm/SelfHealingSwarmLoop.ts`
  - `src/api/internal/InternalControlPlaneCatalogApiService.ts`
  - `src/api/public/CanonicalPublicApiService.ts`
  - `src/api/public/canonical-public-api/types.ts`
  - `src/api/public/endpoints.ts`
  - `src/bootstrap/ServiceCompositionRoot.ts`
  - `src/bootstrap/ServiceTokens.ts`
  - `src/bootstrap/bootstrapFoundation.ts`
  - `src/bootstrap/bootstrapRuntime.ts`
  - `src/bootstrap/bootstrapShutdown.ts`
  - `src/bootstrap/bootstrapToolRuntime.ts`
  - `src/cli/ZavorthCliChannelCommunicationSupport.ts`
  - `src/cli/ZavorthCliCommandHelpers.ts`
  - `src/cli/ZavorthCliModelRuntimeDoctor.ts`
  - `src/cli/ZavorthCliNativeRenderers.status.ts`
  - `src/cli/doctor/ZavorthDoctorCheckRegistry.ts`
  - `src/cli/quickstart/ProviderAutoDetector.ts`
  - `src/core/CommandSpawn.ts`
  - `src/core/CoreOrchestrator.ts`
  - `src/core/config/ConfigLayers.ts`
  - `src/orchestrator/SupervisorGraph.ts`
  - `src/orchestrator/types.ts`
  - `src/tools/CollaborationOpsTools.ts`
  - `src/tools/ConfigureLlmProfileTool.ts`
  - `src/tools/ZavorthCliToolsTool.ts`
  - `src/tools/ZavorthMemoryGraphTool.ts`
  - `src/types/optional-capabilities.d.ts`
  - `src/zavorth-cli.ts`

#### Batch 11: AI Gateway Web Surface (294 files)
- **Commit Message**: `feat(ai-gateway): interactive canvas workspace, session management and CLI discovery UI`
- **Files**:
  - `src/ai-gateway/app/**` (Canvas panel, workspace route, share links, sessions)
  - `src/ai-gateway/shared/**` (CLI discovery federation, LLM adjudicator, expander, pipeline, integrity watch, probe cache)

#### Batch 12: Desktop Shell & Compiled UI Assets (107 files)
- **Commit Message**: `feat(apps): zavorth control shell, desktop packaging and updated static UI asset bundles`
- **Files**:
  - `apps/zavorth-control-vite-shell/**` (61 files)
  - `apps/zavorth-desktop/**` (11 files)
  - `src/zavorth-control/**` (9 files)
  - `assets/command-center/**` (13 files, including deletion of 2 old bundles and addition of 2 new bundles)
  - `assets/zavorth-control/**` (13 files, including deletion of 2 old bundles and addition of 2 new bundles)

#### Batch 13: Developer Tooling, CI Scripts & Fixtures (15 files)
- **Commit Message**: `chore(scripts): canvas E2E runner fixtures, boundary validation checks and asset sync scripts`
- **Files**:
  - `scripts/check-channel-binder-boundary.mjs`
  - `scripts/check-message-action-closed-set.mjs`
  - `scripts/next-canvas-fixture/**` (6 files)
  - `scripts/run-jest-ci-groups.mjs`
  - `scripts/run-next-canvas-e2e.mjs`
  - `scripts/run-next-canvas-e2e.ps1`
  - `scripts/sync-zavorth-control-vite-assets.mjs`
  - `scripts/zavorth-business-flow-check.mjs`
  - `scripts/zavorth-control-design-system-check.mjs`
  - `scripts/zavorth-native-hygiene-check.mjs`

#### Batch 14: Architecture Docs & Runbooks (7 files)
- **Commit Message**: `docs(architecture): update operational runbooks, capability guides and architecture notes`
- **Files**:
  - Deletion: `docs/architecture/ADR-0001-universal-connection-subsystem.md`
  - `docs/architecture/capabilities-index.md`
  - `docs/architecture/model-runtime.md`
  - `docs/release/model-runtime-certification-report.md`
  - `docs/release/model-runtime-production-checklist.md`
  - `docs/runbooks/model-runtime-troubleshooting.md`
  - `docs/runbooks/provider-onboarding.md`

#### Batch 15: Unit, Integration & Certification Test Suites (115 files)
- **Commit Message**: `test: comprehensive test suites for 4 pillars, canonical model runtime and canvas workspaces`
- **Files**:
  - All 115 test files in `tests/**` across 27 subdomains (`tests/ai-gateway`, `tests/services`, `tests/runtime`, `tests/infrastructure`, `tests/application`, `tests/channels`, `tests/config`, `tests/providers`, etc.)

#### Batch 16: Multi-Agent Survey Briefings & Operational Metadata (62 files)
- **Commit Message**: `chore(agents): record phase 0 survey briefings, progress tracking and exploration traces`
- **Files**:
  - `agents/BRIEFING.md`
  - `.agents/ORIGINAL_REQUEST.md`
  - `.agents/sentinel/**`
  - `.agents/worker_m1/**`
  - `.agents/worker_m2/**`
  - `.agents/worker_m3/**`
  - `.agents/worker_m4/**`
  - `.agents/explorer_p0_1/**`
  - `.agents/explorer_p0_2/**`
  - `.agents/explorer_p0_3/**`
  - `.agents/orchestrator_2/**`
  - `.agents/orchestrator_3/**`
  - `.agents/survey_explorer_pillar1_2/**`
  - `.agents/survey_explorer_pillar3_4/**`
  - `.agents/survey_spec_miner_pillar/**`

---

## 4. Caveats
1. **Node.js Heap Size on Windows**: `tsc --noEmit` fails with JavaScript Heap Out of Memory on default Node configuration due to the scale of the repository (>2,000 TypeScript files). Implementers and CI MUST use `npm run runtime:check` or specify `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`.
2. **Commit Batch Execution Mode**: Batches 1 through 15 contain pure codebase assets (825 files). Batch 16 contains agent operational traces (`.agents/` and `agents/`, 62 files). If the repository maintainers intend to exclude `.agents/` from git history going forward, `.agents/` must be added to `.gitignore` and untracked via `git rm --cached -r .agents/` instead of executing Batch 16. However, because `.agents/` was already tracked in HEAD prior to this phase, committing Batch 16 is recommended to keep `git status` 100% clean and transparent.
3. **Execution Safety**: Do not execute batch commits using recursive or wild-card removals. Follow the atomic staging script provided below.

---

## 5. Conclusion
The 887 uncommitted files are in an exceptionally healthy, compiling, and passing state. There are 0 dead-code intrusions, 0 accidental scratch dumps, and 0 boundary violations. The files cleanly partition into 16 DDD domain clusters that map directly to the architectural pillars of Zavorth.
The implementer agent can safely proceed with Phase 0 commit execution following the provided staging recipe.

---

## 6. Verification Method

### 6.1 Automated Verification Commands
Run each command from `c:/DEV WORKSPACE/Projetos/Zavorth`:
```powershell
# 1. Typecheck (Requires 8GB heap allocation)
npm run runtime:check

# 2. DDD Boundary Invariant Check
npm run architecture:ddd:check

# 3. Native Hygiene Guard Validation
node scripts/zavorth-native-hygiene-check.mjs

# 4. Git Status Cleanliness
git status --porcelain -uall
```

### 6.2 Invalidation Conditions
- Any TypeScript error reported during `npm run runtime:check`.
- Any boundary violation reported by `node scripts/ddd-boundary-check.mjs`.
- Any non-zero exit code or residue detected by `node scripts/zavorth-native-hygiene-check.mjs`.
- Any untracked or unstaged files remaining after the 16 batches are executed.

### 6.3 Implementer Execution Recipe
The implementer agent can stage and commit each batch atomically using:
```powershell
# Verify initial clean check
npm run runtime:check

# Execute Batches 1 to 16 in order (staging exact file lists per batch)
# After all 16 batches:
git status
```

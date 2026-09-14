# GEMINI SURVEY REPORT: Survey of literal 'gemini' outside adapter boundaries in src/

Target file for persistence: `.agents/explorer_p2_gemini/gemini_survey.md`

---

## 1. Executive Summary & Audit Methodology

This survey was executed across all source files under `src/` to identify every literal occurrence matching `/['"`]gemini['"`]/i` residing **outside** the designated architectural adapter boundaries defined in `config/agnostic-ratchet.json`:
- `src/providers/**` (Excluded)
- `src/adapters/providers/**` (Excluded)
- `src/gateways/channels/**` (Vendor subdirectories excluded, e.g. `channels/telegram`)
- `src/providers/plugins/**` (Excluded)

### High-Level Metrics
- **Total distinct source files surveyed containing literal `'gemini'` outside adapter boundaries**: **114 files** (99 source logic files + 15 catalog/manifest/localization data files matching `catalogDataPatterns`).
- **Files audited where 'gemini' was already refactored/migrated**: 2 files (`src/runtime/agent/AgentRunCostEffortRouting.ts`, `src/agents/UniversalPlanner.ts`).
- **Occurrences by Classification Taxonomy**:
  1. **Category 1 (Fallback logic, e.g. `|| 'gemini'`, ternary defaults)**: 9 occurrences
  2. **Category 2 (Closed type unions, e.g. `'gemini' | 'openai' | ...`)**: 14 occurrences
  3. **Category 3 (Hardcoded default provider in planner / CLI / routing)**: 12 occurrences
  4. **Category 4 (Capability branches, special-cased checks, static provider dictionaries)**: 165+ occurrences

---

## 2. Classification Taxonomy Summary

| Category | Description | Primary Remediation Path |
|---|---|---|
| **Cat 1: Fallbacks** | `value || 'gemini'`, ternary `? 'gemini' : ...`, fallback arrays | Use `ProviderResolutionLadderService.resolveProvider()` fallback target or `null` |
| **Cat 2: Closed Unions** | `type LlmProvider = 'gemini' | 'openai' | ...` | Convert to open `string` or dynamic registry brand `RegisteredProviderId` |
| **Cat 3: Hardcoded Defaults** | Hardcoded default provider in planner, CLI, or auto-repair | Route through `ProviderResolutionLadderService` or runtime active profile |
| **Cat 4: Capability Branches** | `case 'gemini':`, `if (provider === 'gemini')`, hardcoded URLs/keys | Delegate to `ILlmProvider` adapter methods, dynamic capability matrix, or catalog |

---

## 3. Comprehensive File-by-File & Occurrence Survey

### Group 1: `src/adapters/` (Outside `src/adapters/providers/**`)
> Notice: `config/agnostic-ratchet.json` treats `src/adapters/` as an adapter boundary, but within `src/adapters/speech/`, built-in provider catalogs have hardcoded Gemini configuration.

1. **`src/adapters/speech/tts/builtinTtsProviderConfigs.ts`**
   - **Line 111**: `providerId: 'gemini',`
   - **Line 112**: `label: 'Gemini TTS',`
   - **Classification**: **Category 4 (Capability Branch / Static Provider Catalog)**
   - **Remediation**: Extract into TTS provider plugin adapter in `src/adapters/providers/gemini-tts` or register dynamically via voice capability catalog.

2. **`src/adapters/speech/stt/builtinSttProviderConfigs.ts`**
   - **Line 47**: `providerId: 'gemini',`
   - **Line 48**: `label: 'Gemini',`
   - **Classification**: **Category 4 (Capability Branch / Static Provider Catalog)**
   - **Remediation**: Extract into STT provider plugin adapter in `src/adapters/providers/gemini-stt` or register dynamically.

---

### Group 2: `src/agents/`

3. **`src/agents/StructuredPlanner.ts`**
   - **Line 205**: `case 'gemini': return !!(config.geminiApiKey || config.geminiApiKeys.length > 0);`
   - **Classification**: **Category 4 (Capability Branch / Credential Probe)**
   - **Remediation**: Delegate `isProviderAvailable(name)` to `ProviderResolutionLadderService` or `RuntimeCompositionRoot.getLlmRuntimeService().isProviderAvailable(name)`.

4. **`src/agents/AgentCostTracker.ts`**
   - **Line 53**: `'gemini': { inputPer1k: 0.000125, outputPer1k: 0.0005 },`
   - **Classification**: **Category 4 (Capability Branch / Static Pricing Dictionary)**
   - **Remediation**: Pull pricing metadata dynamically from `ProviderCapabilityCatalogService` or allow provider adapters to export cost metrics.

*(Edge Case Note: `src/agents/UniversalPlanner.ts` was audited; line 19 previously had a ternary branch, but it was already cleanly refactored to use `ProviderResolutionLadderService`.)*

---

### Group 3: `src/capabilities/`

5. **`src/capabilities/definitions/executors.ts`**
   - **Line 102**: `command: 'gemini',`
   - **Classification**: **Category 4 (Capability Branch / Static Command Registration)**
   - **Remediation**: Move `executor-gemini-cli` definition to a plugin manifest or register dynamically during plugin initialization.

---

### Group 4: `src/cli/`

6. **`src/cli/LlmRolesCli.ts`**
   - **Line 51**: `if (p === 'gemini') return config.geminiModel;`
   - **Classification**: **Category 4 (Capability Branch / Hardcoded Model Lookup)**
   - **Remediation**: Use `ProviderResolutionLadderService.resolveProvider({ agentProfileProvider: p })` or query `LlmRoleRoutingService`.

7. **`src/cli/ZavorthCliCollectionNamespace.ts`**
   - **Line 782**: `const names = ['gemini', 'openai', 'anthropic', 'deepseek', 'xai', 'openrouter'];`
   - **Line 1084**: `const providers = ['openai', 'openrouter', 'groq', 'deepseek', 'gemini', 'ollama'];`
   - **Classification**: **Category 3 / 4 (Hardcoded Provider Lists in CLI)**
   - **Remediation**: Replace with `new UniversalProviderCatalog().getAllProviders().map(p => p.id)`.

8. **`src/cli/setup-studio/ZavorthSetupStudioCommand.ts`**
   - **Line 864**: `const popularIds = ['openai', 'anthropic', 'gemini', 'openrouter', 'local'];`
   - **Classification**: **Category 4 (Capability Branch / Hardcoded CLI Options)**
   - **Remediation**: Query `ModelProviderExperienceService.getPopularProviders()`.

9. **`src/cli/setup-studio/ZavorthSetupStudioPanels.ts`**
   - **Line 180**: `if (providerId === 'gemini') return 'Gemini API key';`
   - **Classification**: **Category 4 (Capability Branch / UI Prompt)**
   - **Remediation**: Read `envKey` or `apiKeyPrompt` from `UniversalProviderCatalog.getProvider(providerId)`.

10. **`src/cli/ZavorthCliNativeRenderers.status.ts`**
    - **Line 328**: `if (llmProvider === 'gemini') {`
    - **Classification**: **Category 4 (Capability Branch / Status Renderer)**
    - **Remediation**: Generalize status inspection via `ProviderControlPlaneService.getProviderStatus(llmProvider)`.

11. **`src/cli/ZavorthCliProviderArenaRenderer.ts`**
    - **Line 40**: `fallbackOrder: ['aigateway', 'openai', 'gemini'],`
    - **Line 56**: `fallbackOrder: ['aigateway', 'openai', 'gemini'],`
    - **Line 80**: `providerChain: ['aigateway', 'openai', 'gemini'],`
    - **Line 117**: `fallbackOrder: ['aigateway', 'openai', 'gemini'],`
    - **Classification**: **Category 1 / 3 (Hardcoded Fallback Chains in CLI)**
    - **Remediation**: Query dynamically from `ProviderResolutionLadderService.getResolutionOrder()`.

12. **`src/cli/ZavorthCliProviderInferenceHelpers.ts`**
    - **Line 30**: `if (normalized === 'gemini') return Boolean(process.env.GEMINI_API_KEY);`
    - **Line 49**: `if (provider === 'gemini') {`
    - **Classification**: **Category 4 (Capability Branch / Hardcoded Probe)**
    - **Remediation**: Delegate credential inspection to `LiveProviderCredentials.hasKeyForProvider(provider)`.

13. **`src/cli/ZavorthCliRegistry.ts`**
    - **Line 986**: `['Gemini', 'needs_probe', 'Credential may exist; run a live probe before marking ready.'],`
    - **Line 1002**: `['Gemini', 'needs_probe', ...]`
    - **Classification**: **Category 4 (Capability Branch / Static Diagnostic Table)**
    - **Remediation**: Read provider status summary dynamically from `ProviderControlPlaneService`.

14. **`src/cli/ZavorthSetupStudioService.ts`**
    - **Line 131**: `id: 'gemini',`
    - **Classification**: **Category 4 (Capability Branch / Static Preset)**
    - **Remediation**: Populate setup studio choices from `UniversalProviderCatalog`.

15. **`src/cli/ZavorthProviderLiveValidationService.ts`**
    - **Line 63**: `'gemini',`
    - **Classification**: **Category 4 (Capability Branch / Validation Targets)**
    - **Remediation**: Enumerate registered providers from `LiveProviderRegistry`.

---

### Group 5: `src/config/`

16. **`src/config/sections/modelsConfig.ts`**
    - **Line 8**: `export type LiveProviderFamily = 'gemini' | 'openai' | 'anthropic';`
    - **Line 65**: `'gemini',`
    - **Line 209**: `export function getLiveProviderDefaults(family: 'gemini' | 'openai' | 'anthropic')`
    - **Classification**: **Category 2 (Closed Type Union)**
    - **Remediation**: Widen `LiveProviderFamily` to `string` or `ProviderFamilyId`, and back default model lookup by a dynamic registry dictionary.

17. **`src/config/sections/providerConfig.ts`**
    - **Line 60**: `prefix === 'GEMINI' ? env.GOOGLE_API_KEY : undefined,`
    - **Line 255-258**: `/** @deprecated Use getProviderSettings('gemini').apiKey */`
    - **Line 256**: `geminiApiKey: getProviderSettings('gemi' + 'ni').apiKey || '',`
    - **Line 258**: `geminiApiKeys: getProviderSettings('gemi' + 'ni').keyPool,`
    - **Line 268**: `geminiApiBaseUrl: getProviderSettings('gemi' + 'ni').baseUrl || '',`
    - **Line 279**: `geminiCliCommand: getEnv('GEMINI_CLI_COMMAND', process.platform === 'win32' ? 'gemini.cmd' : 'gemini'),`
    - **Classification**: **Category 1 / 4 (Legacy Fallbacks & Deprecated Vendor Accessors)**
    - **Remediation**: Complete removal of deprecated legacy getters, routing all callers to `getProviderSettings(id)` and moving CLI defaults into adapter configurations.

---

### Group 6: `src/contracts/`

18. **`src/contracts/voice/VoicePreferenceContract.ts`**
    - **Line 10**: `export type VoiceSttProviderId = ... | 'gemini' | ...`
    - **Line 17**: `export type VoiceTtsProviderId = 'none' | 'edge-tts' | 'gemini';`
    - **Line 111**: `'gemini',`
    - **Line 122**: `'gemini',`
    - **Classification**: **Category 2 (Closed Type Union)**
    - **Remediation**: Widen `VoiceTtsProviderId` and `VoiceSttProviderId` to `string` or extensible brand type, validating against dynamic registry at boundary.

---

### Group 7: `src/domain/`

19. **`src/domain/platform-ecosystem/infrastructure/integration-registry/IntegrationRegistryCatalogRecipes.ts`**
    - **Line 14**: `tags: ['oracle', 'cloudflare', 'gemma', 'gemini', 'deployment'],`
    - **Classification**: **Category 4 (Static Catalog Metadata)**
    - **Remediation**: Allowed in catalog patterns, but tags should be normalized.

20. **`src/domain/platform-ecosystem/infrastructure/integration-registry/IntegrationRegistryCatalogRemoteProviders.ts`**
    - **Line 6**: `id: 'gemini',`
    - **Line 19**: `key: 'gemini',`
    - **Classification**: **Category 4 (Static Catalog Metadata)**
    - **Remediation**: Relocate into plugin manifests (`config/capability-manifests/`).

21. **`src/domain/surface/application/surface-response/SurfaceResponseExamples.ts`**
    - **Line 75**: `{ provider: 'gemini', model: 'gemini-2.5-flash', posture: 'default' },`
    - **Line 88**: `{ id: 'model-gemini', label: 'Gemini', kind: 'command', command: '/model gemini', style: 'primary' },`
    - **Classification**: **Category 4 (UI Examples / Fixtures)**
    - **Remediation**: Replace static provider names with dynamic placeholders or active provider from profile.

22. **`src/domain/surface/application/SpeechSynthesisService.ts`**
    - **Line 109, 138, 161, 187**: `provider: 'gemini',`
    - **Line 105**: `if (!this.geminiVoiceService.isConfigured())`
    - **Line 129**: `await this.geminiVoiceService.synthesizeDetailed(...)`
    - **Classification**: **Category 4 (Hardcoded Vendor Capability Coupling)**
    - **Remediation**: Decouple behind `IVoiceSynthesisProvider` adapter interface registered in a TTS provider registry.

23. **`src/domain/surface/presentation/shared-surface/SharedSurfaceGatewayToolingCommandPack.ts`**
    - **Line 485**: `label: 'Gemini',`
    - **Classification**: **Category 4 (UI Command Surface)**
    - **Remediation**: Dynamically discover available model switch commands from `UniversalProviderCatalog`.

24. **`src/domain/surface/presentation/shared-surface/SharedSurfaceSlashEnhancementCommandPack.ts`**
    - **Line 568**: `if (p === 'gemini') return config.geminiModel;`
    - **Classification**: **Category 4 (Capability Branch / Model Resolution)**
    - **Remediation**: Replace with `ProviderResolutionLadderService` or `config.defaultModels[p]`.

25. **`src/domain/surface/presentation/web-app/WebAppRuntimePersistenceSupport.ts`**
    - **Line 149**: `case 'gemini': return 'Gemini';`
    - **Line 175**: `case 'gemini':`
    - **Classification**: **Category 4 (Hardcoded Provider Presentation Mapping)**
    - **Remediation**: Lookup label from `UniversalProviderCatalog.getProvider(id)?.name || id`.

---

### Group 8: `src/execution/`

26. **`src/execution/GeminiManagedAgentExecutor.ts`**
    - **Line 81**: `provider: 'gemini',`
    - **Classification**: **Category 4 (Vendor Executor)**
    - **Remediation**: Relocate entire file into `src/providers/plugins/gemini/` or `src/adapters/providers/gemini/`.

27. **`src/execution/GeminiCliExecutor.ts`**
    - **Line 43, 48**: `private readonly cliCommand = config.geminiCliCommand || (process.platform === 'win32' ? 'gemini.cmd' : 'gemini');`
    - **Classification**: **Category 4 (Vendor CLI Executor)**
    - **Remediation**: Relocate into `src/providers/plugins/gemini-cli/`.

28. **`src/execution/execution-gateway/ExecutionGatewayAliases.ts`**
    - **Line 11**: `case 'gemini': case 'gemini-cli': return 'gemini_cli';`
    - **Classification**: **Category 4 (Hardcoded Executor Alias Mapper)**
    - **Remediation**: Move alias mappings to provider plugin manifests or `ExecutionEngineRegistryService`.

29. **`src/execution/ToolExecutor.ts`**
    - **Line 660**: `const relayResult = await relayService.execute({ provider: 'gemini', task: 'chat', prompt: userPrompt, systemPrompt });`
    - **Classification**: **Category 3 (Hardcoded Default Provider in Auto-Debugger)**
    - **Remediation**: Resolve the repair model via `new ProviderResolutionLadderService().resolveProvider({ skipCredentialCheck: false })` rather than hardcoding `'gemini'`.

---

### Group 9: `src/infrastructure/`

30. **`src/infrastructure/external-agents/CredentialBrokerServer.ts`**
    - **Line 173**: `case 'gemini': case 'google': return 'https://generativelanguage.googleapis.com';`
    - **Line 290**: `grant.providerId.toLowerCase() === 'gemini' ||`
    - **Classification**: **Category 4 (Capability Branch / Hardcoded Endpoint Lookup)**
    - **Remediation**: Query upstream base URL from provider metadata catalog or adapter configuration.

---

### Group 10: `src/runtime/`

31. **`src/runtime/llm/ZavorthPromptCacheOptimizer.ts`**
    - **Line 4**: `export type LlmProviderType = 'anthropic' | 'openai' | 'gemini' | 'ollama' | 'deepseek';`
    - **Line 89**: `case 'gemini':`
    - **Line 378**: `provider: 'gemini',`
    - **Classification**: **Category 2 (Closed Type Union) & Category 4 (Capability Branch)**
    - **Remediation**: Widen `LlmProviderType` to open `string`; let provider capability flags declare caching support.

32. **`src/runtime/actions/modules/productizationPacks.ts`**
    - **Line 50**: `{ id: 'gemini', env: 'GEMINI_API_KEY', kind: 'network-provider' },`
    - **Line 300**: `} else if (entry.id === 'gemini') {`
    - **Line 363**: `if (selected.id === 'gemini') {`
    - **Line 369**: `Backend: gemini`
    - **Classification**: **Category 4 (Capability Branch / Productization Pack)**
    - **Remediation**: Replace with dynamic provider catalog inspection.

33. **`src/runtime/actions/ZavorthActionHandlersCore.ts`**
    - **Line 333**: `['gemini', 'GEMINI_API_KEY', 'GEMINI_MODEL'],`
    - **Classification**: **Category 4 (Hardcoded Env Mapping Array)**
    - **Remediation**: Load from `UniversalProviderCatalog.getProvider(id).envKey`.

---

### Group 11: `src/tool-runtime/`

34. **`src/tool-runtime/tools/iot/HomeAssistantBridge.ts`**
    - **Line 525**: `provider: 'gemini',`
    - **Classification**: **Category 4 (Hardcoded Action Metadata)**
    - **Remediation**: Read active voice synthesis provider dynamically from `VoicePreferenceService`.

---

### Group 12: `src/tools/`

35. **`src/tools/ConfigureLlmProfileTool.ts`**
    - **Line 461**: `case 'gemini': return { provider, modelEnvKey: 'GEMINI_MODEL', configModelKey: 'geminiModel', enabled: ... };`
    - **Line 531**: `if (!target.runtimeSupported || target.providerName === 'gemini') {`
    - **Classification**: **Category 4 (Capability Branch / Profile Config Tool)**
    - **Remediation**: Lookup provider requirements dynamically from `UniversalProviderCatalog`.

36. **`src/tools/QueryExternalAiTool.ts`**
    - **Line 15**: `enum: ['gemini', 'chatgpt', 'openai', 'deepseek', 'qwen', 'puter'],`
    - **Classification**: **Category 2 (Closed Enum / Type Union)**
    - **Remediation**: Dynamically populate schema enum from `UniversalProviderCatalog` or remove enum constraint.

37. **`src/tools/ZavorthSttTool.ts`**
    - **Line 48**: `description: "Backend STT: 'openai' (default), 'deepgram', 'gemini', ..."`
    - **Classification**: **Category 4 (Documentation String)**
    - **Remediation**: Neutralize description to reference registered STT providers.

38. **`src/tools/ZavorthVoiceModeTool.ts`**
    - **Line 17**: `tts_backend: 'local' | 'azure' | 'elevenlabs' | 'mlx' | 'gemini';`
    - **Line 18**: `stt_backend: 'whisper' | 'azure' | 'deepgram' | 'gemini' | 'local';`
    - **Line 387**: `{ id: 'gemini', name: 'Gemini', type: 'STT+TTS', envKey: 'GEMINI_API_KEY' },`
    - **Line 517**: `case 'gemini': {`
    - **Classification**: **Category 2 (Closed Type Union) & Category 4 (Capability Branch)**
    - **Remediation**: Widen types to `string`; query provider capability registry for dispatch.

39. **`src/tools/ZavorthTtsTool.ts`**
    - **Line 50**: `description: "Backend TTS: 'local' (default), ..., 'gemini', ..."`
    - **Line 231**: `private mapPolicyProvider(provider: 'edge-tts' | 'gemini'): string`
    - **Classification**: **Category 2 (Closed Type Union)**
    - **Remediation**: Widen `provider` parameter to `string`.

---

### Group 13: `src/services/` (55 Files)

#### Sub-group 13A: Voice & Audio Services
40. **`src/services/AudioSynthesisService.ts`**
    - **Line 25**: `export type AudioSynthesisProvider = 'edge-tts' | 'gemini';` (**Category 2: Closed Type Union**)
    - **Line 153**: `if (provider === 'gemini' && this.geminiVoiceService.isConfigured())` (**Category 4**)
    - **Line 174**: `provider: lastGeminiError ? 'gemini' : 'edge-tts',` (**Category 1: Fallback**)
    - **Line 260**: `options.forceProvider === 'gemini' ? ['gemini', 'edge-tts'] : ['edge-tts', 'gemini'];` (**Category 1 / 3: Hardcoded Fallback Order**)
    - **Lines 276, 280, 283**: `return ['edge-tts', 'gemini'];` (**Category 1 / 3**)
    - **Lines 394, 409, 432, 444**: `provider: 'gemini'` (**Category 4**)
    - **Remediation**: Replace static provider arrays with dynamic voice provider ladder.

41. **`src/services/voice/VoicePreferenceService.ts`**
    - **Line 211**: `providers: ['gemini', 'openai', 'groq', 'deepgram', 'whisper.cpp'],`
    - **Classification**: **Category 4 (Static Provider List)**
    - **Remediation**: Query registered STT providers.

42. **`src/services/voice/VoiceRealtimeDuplexSession.ts`**
    - **Line 78**: `forceProvider: 'edge-tts' | 'gemini';`
    - **Classification**: **Category 2 (Closed Type Union)**
    - **Remediation**: Widen to `string`.

43. **`src/services/voice/VoiceTtsPolicy.ts`**
    - **Line 16, 19**: `provider: 'edge-tts' | 'gemini';` (**Category 2: Closed Type Union**)
    - **Line 107**: `const provider = tts.provider === 'gemini' ? 'gemini' : 'edge-tts';` (**Category 1: Fallback**)
    - **Remediation**: Open type union, delegate fallback to default registered voice provider.

44. **`src/services/voice/VoiceTtsSynthesizeService.ts`**
    - **Line 22**: `provider: 'edge-tts' | 'gemini';`
    - **Classification**: **Category 2 (Closed Type Union)**
    - **Remediation**: Widen to `string`.

#### Sub-group 13B: Core Provider, Routing & LLM Services
45. **`src/services/ProviderControlPlaneService.ts`**
    - **Lines 123, 129, 135, 141, 147**: `preferredOrder: ['gemini', 'openai', ...]` (**Category 1 / 3: Hardcoded Preference Order**)
    - **Line 263, 296, 305, 306, 327, 416, 625, 628, 643, 902, 934**: Special-cased provider resolution branches (**Category 4**)
    - **Remediation**: Migrate routing and preferences to `ProviderResolutionLadderService`.

46. **`src/services/agent-smartness/LiveProviderCredentials.ts`**
    - **Line 5, 44, 50**: `export type LiveProviderFamily = 'gemini' | 'openai' | 'anthropic';` (**Category 2: Closed Type Union**)
    - **Line 18, 34, 38, 45, 51**: Hardcoded protocol checks (`gemini_native`, `GEMINI_FAMILY_IDS`) (**Category 4**)
    - **Remediation**: Abstract provider credentials into adapter metadata.

47. **`src/services/agent-smartness/LiveUserProviderHarness.ts`**
    - **Line 145, 286, 339, 525, 533, 578, 607, 770, 812, 817, 875, 877, 920, 944, 967, 990**: Case branches and probes for Gemini (**Category 4**)
    - **Remediation**: Provide probe method on provider adapter (`providerAdapter.probe()`).

48. **`src/services/llm/adapters/GeminiNativeCapabilityAdapter.ts`**
    - **Classification**: **Category 4 (Vendor Adapter Leaking in Core Services)**
    - **Remediation**: Move file to `src/adapters/providers/gemini/GeminiNativeCapabilityAdapter.ts`.

49. **`src/services/llm/adapters/TokenStreamingNativeCapabilityAdapter.ts`**
    - **Line 20**: `public readonly providerFamilies = ['gemini', 'openai', 'openrouter', 'anthropic', 'aigateway'] as const;`
    - **Classification**: **Category 2 / 4 (Hardcoded Provider Family Array)**
    - **Remediation**: Check capability flags dynamically rather than hardcoding family names.

50. **`src/services/llm/ProviderNativeToolPlanner.ts`**
    - **Line 44**: `(provider === 'gemini' || provider === 'google-genai' || provider === 'gemini-interactions')`
    - **Classification**: **Category 4 (Capability Branch)**
    - **Remediation**: Query `matrix.getCapability(provider, 'native_code_execution')`.

51. **`src/services/llm/LlmRoleCatalogService.ts`**
    - **Lines 15, 17, 22, 24, 29, 31, 129, 151, 171, 332, 497, 498, 573**: Static model catalog definitions and token parsers (**Category 4**)
    - **Remediation**: Dynamic model catalog registration.

52. **`src/services/MemoryModeRouter.ts`**
    - **Line 13**: `backend: 'local' | 'gemini' | 'none';` (**Category 2: Closed Type Union**)
    - **Lines 46, 59**: `backend: 'gemini',` (**Category 4: Default Backend**)
    - **Remediation**: Open type union to `string`, delegate to configured memory backend.

53. **`src/services/RuntimeBootstrapService.ts`**
    - **Line 473, 525**: `if (this.llmProvider === 'gemini')`, `case 'gemini':` (**Category 4**)
    - **Remediation**: Generic provider readiness hook.

54. **`src/services/SearchQueryService.ts`**
    - **Line 290**: `if (requestedProvider === 'google' || requestedProvider === 'gemini')` (**Category 4**)
    - **Remediation**: Generic query formatting adapter.

55. **`src/services/UserFacingResponseService.ts`**
    - **Line 170**: `case 'gemini':` (**Category 4**)
    - **Remediation**: Generic display mapper.

56. **`src/services/UserSelectionResolver.ts`**
    - **Line 280**: `if (fromConfig && fromConfig !== 'aigateway' && fromConfig !== 'gemini')` (**Category 4**)
    - **Remediation**: Replace with dynamic provider resolution.

57. **`src/services/WebAppConversationService.ts`**
    - **Lines 1070, 1071, 1103**: `case 'gemini': return 'Gemini';` (**Category 4**)
    - **Remediation**: Dynamic catalog provider name lookup.

58. **`src/services/WorkspaceLlmProfile.ts`**
    - **Line 117**: `if (providerName === 'gemini')` (**Category 4**)
    - **Remediation**: Read profile models via `UniversalProviderCatalog`.

59. **`src/services/ExternalAiRelayService.ts`**
    - **Line 130, 145**: `case 'gemini':` (**Category 4**)
    - **Remediation**: Delegate relay dispatch to provider adapter.

60. **`src/services/IntegrationHealthService.ts`**
    - **Line 436**: `case 'gemini':` (**Category 4**)
    - **Remediation**: Pluggable health probe.

61. **`src/services/IntegrationProbeService.ts`**
    - **Line 114**: `case 'gemini':` (**Category 4**)
    - **Remediation**: Pluggable health probe.

62. **`src/services/IntegrationHubService.ts`**
    - **Line 94, 170**: Filter with `['gemini', 'openai', ...]` (**Category 4**)
    - **Remediation**: Query `UniversalProviderCatalog`.

63. **`src/services/FirstRunWorkspaceBootstrapProfileService.ts`**
    - **Line 99**: `choices: ['deferred', 'openai', 'gemini', 'anthropic', 'local'],` (**Category 3**)
    - **Remediation**: Populate choices dynamically.

64. **`src/services/ProfileOnboardingService.ts`**
    - **Line 41**: `{ value: 'google', label: 'Google', hint: 'Gemini' },` (**Category 4**)
    - **Remediation**: Populate choices dynamically.

65. **`src/services/CapabilityAutopilotReadinessService.ts`**
    - **Line 100, 102**: `'executor-gemini-cli': 'gemini'`, `'executor-aistudio': 'gemini'` (**Category 4**)
    - **Remediation**: Read from executor manifest.

66. **`src/services/CapabilityAutopilotProviderExpansionService.ts`**
    - **Line 94**: `{ id: 'gemini', kind: 'integration', required: true }` (**Category 4**)
    - **Remediation**: Dynamically discover candidate expansions.

67. **`src/services/AgentHarnessCredentialHints.ts`**
    - **Line 31**: `id: 'gemini',` (**Category 4**)
    - **Remediation**: Extract into provider manifests.

68. **`src/services/LocalCloudflareRolloutService.ts`**
    - **Line 20**: `modelProvider: 'gemini';` (**Category 2: Closed Type**)
    - **Line 109, 111, 161**: Hardcoded provider checks (**Category 4**)
    - **Remediation**: Decouple rollout service from specific model vendor.

69. **`src/services/OracleCloudflareRolloutService.ts`**
    - **Line 20, 115, 116, 166**: Same pattern as `LocalCloudflareRolloutService` (**Category 2 & 4**)
    - **Remediation**: Decouple rollout service from specific model vendor.

#### Sub-group 13C: Plugins Subdirectory (`src/services/plugins/`)
70. **`src/services/plugins/DocumentIntelligenceService.ts`**
    - **Line 257, 284, 313**: Hardcoded Gemini OCR/vision URL & dispatch branches (**Category 4**)
    - **Remediation**: Delegate document vision/multimodal extraction to active vision provider adapter.

71. **`src/services/plugins/MultimodalProviderSelector.ts`**
    - **Line 17**: `{ id: 'gemini', name: 'Google Gemini', capabilities: ['vision', 'audio', 'video', 'text'], apiKeyEnv: 'GEMINI_API_KEY', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', priority: 1, maxFileSizeMB: 20 }` (**Category 4: Hardcoded Priority & Endpoints**)
    - **Lines 68-70, 79, 93, 116, 123, 208, 216**: Hardcoded fallback descriptions and Gemini curl/API endpoints (**Category 1 & 4**)
    - **Remediation**: Move multimodal provider descriptors to plugin manifests.

#### Sub-group 13D: Zavorth Enterprise / Matrix Services
72. **`src/services/ZavorthCapabilityPackCatalogService.ts`**
    - **Line 54**: `provider('gemini', 'Gemini', ...)` (**Category 4**)
    - **Remediation**: Relocate into external capability pack manifest.

73. **`src/services/ZavorthKnowledgeDistillerService.ts`**
    - **Line 70**: `provider: 'gemini',` (**Category 3: Hardcoded Distillation Provider**)
    - **Remediation**: Resolve via `ProviderResolutionLadderService.resolveProvider()`.

74. **`src/services/ZavorthModelCostGuardService.ts`**
    - **Line 64, 65**: `id: 'gemini', label: 'Gemini',` (**Category 4**)
    - **Remediation**: Load from provider catalog.

75. **`src/services/ZavorthProviderLiveCanaryService.ts`**
    - **Line 298**: `'gemini',` (**Category 4**)
    - **Remediation**: Canary active providers dynamically.

76. **`src/services/ZavorthProviderActivationService.ts`**
    - **Line 324**: `if (['gemini', ...].includes(id))` (**Category 4**)
    - **Remediation**: Dynamic registration activation.

77. **`src/services/ZavorthProviderCapabilityMatrixService.ts`**
    - **Line 57**: `'gemini',` (**Category 4**)
    - **Remediation**: Load matrix entries from registered adapters.

78. **`src/services/ZavorthProviderReadinessMatrixService.ts`**
    - **Line 119**: `fastAndCheap: pickReadyOrKnown(entries, ['gemini', 'groq', 'mistral', 'deepseek', 'openrouter']),` (**Category 1 / 3: Hardcoded Fallback Preference**)
    - **Line 120**: `higherIntelligence: pickReadyOrKnown(entries, ['openai', 'anthropic', 'gemini', 'xai', 'openrouter']),` (**Category 1 / 3: Hardcoded Fallback Preference**)
    - **Line 399**: `if (keys.has('gemini'))` (**Category 4**)
    - **Remediation**: Configure preference ladders via `config/modelsConfig.ts` or runtime preference ladder service.

79. **`src/services/ZavorthProviderSelectionUxService.ts`**
    - **Lines 183, 184, 187, 188, 189**: Hardcoded score boost checks for `'gemini'` in fast, smart, coding, research, budget intents (**Category 4: Hardcoded Scoring Heuristics**)
    - **Remediation**: Pull tier and capability scores from provider capability metadata rather than hardcoding vendor IDs.

#### Sub-group 13E: Catalog, Manifest & Localization Files in `src/services/`
*(Matched by `catalogDataPatterns` in `config/agnostic-ratchet.json`)*
80. `src/services/providers/catalog/ProviderCatalogCompat.ts` (Lines 422, 485)
81. `src/services/providers/catalog/ModelProviderExperienceService.ts` (Lines 45, 67, 74)
82. `src/services/providers/catalog/manifests/coreProviders.ts` (20 occurrences)
83. `src/services/providers/catalog/UniversalProviderCatalog.ts` (Lines 37, 143, 176)
84. `src/services/selection/UserSelectionCatalog.ts` (Line 38)
85. `src/services/onboarding/EnvironmentDiscoveryService.ts` (Line 129)
86-94. `src/services/localization/catalogs/gateway/{en,zh-cn,cs,tr,ms,pt-br,phi}.ts` and `legacy/{pt,en}.ts` (Localization UI text catalogs).

---

### Group 14: `src/ai-gateway/` (28 Files)

#### Sub-group 14A: Routes & App Layer
95. **`src/ai-gateway/app/api/v1beta/models/route.ts`**
    - **Line 54**: `const syncedGeminiModels = await getSyncedAvailableModels("gemini");` (**Cat 4**)
    - **Line 77**: `if (providerId === "gemini") continue;` (**Cat 4**)
96. **`src/ai-gateway/app/api/providers/[id]/sync-models/route.ts`**
    - **Line 246**: `if (logProvider === "gemini")` (**Cat 4**)
97. **`src/ai-gateway/app/api/experience/voice/duplex/route.ts`**
    - **Line 108**: `forceProvider: "edge-tts" | "gemini";` (**Category 2: Closed Type Union**)
98. **`src/ai-gateway/app/api/providers/[id]/route.ts`**
    - **Line 248, 251**: `if (connection.provider === "gemini")` (**Cat 4**)
99. **`src/ai-gateway/app/api/v1/models/catalog.ts`**
    - **Lines 77, 303, 305, 307, 308, 309, 313, 418, 568, 570, 573, 586, 604, 722**: Catalog model sync and filter routines (**Cat 4**)

#### Sub-group 14B: Domain, Lib & OAuth
100. **`src/ai-gateway/domain/types.ts`**
     - **Line 11**: `@typedef {'openai'|'claude'|'gemini'|...} ProviderId` (**Category 2: Closed Type Union**)
101. **`src/ai-gateway/lib/modelsDevSync.ts`**
     - **Lines 160, 161**: `google: ["gemini", "gemini-cli"], vertex_ai: ["gemini", "vertex"]` (**Cat 4**)
102. **`src/ai-gateway/lib/acp/registry.ts`**
     - **Line 84**: `binary: "gemini",` (**Cat 4**)
103. **`src/ai-gateway/lib/providers/validation/validationFamilies.ts`**
     - **Line 9**: `export const GEMINI_LIKE_FORMATS = new Set(["gemini", "gemini-cli"]);` (**Cat 4**)
104. **`src/ai-gateway/lib/oauth/services/zavorthBridge.ts`**
     - **Line 121**: `pluginType: "GEMINI",` (**Cat 4**)
105. **`src/ai-gateway/lib/oauth/services/gemini.ts`**
     - **Lines 85, 92**: `pluginType: "GEMINI",` (**Cat 4**)
106. **`src/ai-gateway/lib/db/settings.ts`**
     - **Line 171**: `google: "gemini",` (**Cat 4**)
107. **`src/ai-gateway/lib/pricingSync.ts`**
     - **Lines 81, 83**: `vertex_ai: ["gemini", "gemini-cli"]` (**Cat 4**)
108. **`src/ai-gateway/lib/oauth/constants/oauth.ts`**
     - **Line 136**: `pluginType: "GEMINI"` (**Cat 4**)
109. **`src/ai-gateway/lib/skills/injection.ts`**
     - **Line 120**: `if (lower.includes("gemini") || lower.includes("google"))` (**Cat 4**)
110. **`src/ai-gateway/lib/oauth/providers/zavorthBridge.ts`**
     - **Line 61**: `pluginType: "GEMINI",` (**Cat 4**)
111. **`src/ai-gateway/lib/oauth/providers/gemini.ts`**
     - **Line 80**: `pluginType: "GEMINI",` (**Cat 4**)

#### Sub-group 14C: Open-SSE & SSE
112. **`src/ai-gateway/open-sse/translator/formats.ts`**
     - **Line 4**: `GEMINI: "gemini",` (**Cat 4**)
113. **`src/ai-gateway/open-sse/config/providerModels.ts`**
     - **Line 4**: `google: "gemini",` (**Cat 4**)
114. **`src/ai-gateway/open-sse/config/providerRegistry.ts`**
     - **Line 24**: `gemini: { id: "gemini", name: "Gemini (Google)", ... }` (**Cat 4**)
115. **`src/ai-gateway/open-sse/services/provider.ts`**
     - **Lines 23, 31, 81**: `return "gemini";` (**Cat 4**)
116. **`src/ai-gateway/open-sse/services/tokenRefresh.ts`**
     - **Line 12, 66**: `case "gemini":` (**Cat 4**)
117. **`src/ai-gateway/sse/services/tokenRefresh.ts`**
     - **Line 44**: `_provider: string = "gemini"` (**Category 3: Hardcoded Default Provider**)
118. **`src/ai-gateway/sse/handlers/chat.ts`**
     - **Line 794**: `if (result.status === 429 && provider !== "gemini")` (**Cat 4: Special Handling Branch**)

#### Sub-group 14D: Shared UI & Constants
119. **`src/ai-gateway/shared/constants/colors.ts`**
     - **Lines 20, 36**: `gemini: { bg: "#34A853", text: "#fff", label: "Gemini" }` (**Cat 4**)
120. **`src/ai-gateway/shared/constants/providers/apiKeyCoreProviders.ts`**
     - **Lines 103, 104**: `id: "gemini", alias: "gemini"` (**Cat 4**)
121. **`src/ai-gateway/shared/constants/providers/freeProviders.ts`**
     - **Line 12**: Hint text mentioning `'gemini'` (**Cat 4**)
122. **`src/ai-gateway/shared/components/ProviderIcon.tsx`**
     - **Line 63**: `"gemini",` (**Cat 4**)

---

## 4. Priority Remediation Targets for Workers

To dramatically drop the agnostic ratchet ceiling for `gemini` in Phase 2, the work can be partitioned cleanly across 4 worker tracks:

### Track A: Core Execution, Planning & Auto-Repair (Highest Priority)
- **`src/execution/ToolExecutor.ts` (Line 660)**: Replace `provider: 'gemini'` with `new ProviderResolutionLadderService().resolveProvider({ skipCredentialCheck: false }).providerId`.
- **`src/agents/StructuredPlanner.ts` (Line 205)**: Decouple `isProviderAvailable` from vendor switch.
- **`src/services/ZavorthKnowledgeDistillerService.ts` (Line 70)**: Use `ProviderResolutionLadderService`.
- **`src/config/sections/providerConfig.ts`**: Remove legacy `'gemi' + 'ni'` tricks and expose uniform generic dictionary lookups.

### Track B: Closed Type Unions & CLI Fallback Ladders
- **`src/config/sections/modelsConfig.ts`**: Widen `LiveProviderFamily` from `'gemini' | 'openai' | 'anthropic'` to open string / registry brand.
- **`src/contracts/voice/VoicePreferenceContract.ts`**, **`src/tools/ZavorthVoiceModeTool.ts`**, **`src/services/AudioSynthesisService.ts`**: Widen `VoiceTtsProviderId` / `VoiceSttProviderId`.
- **`src/cli/ZavorthCliProviderArenaRenderer.ts`**: Replace static `fallbackOrder: ['aigateway', 'openai', 'gemini']` with dynamic ladder resolution.
- **`src/cli/LlmRolesCli.ts`**: Replace `if (p === 'gemini') return config.geminiModel` with generic model lookup.

### Track C: Vendor Adapters Isolation
- **`src/services/llm/adapters/GeminiNativeCapabilityAdapter.ts`**: Move into `src/adapters/providers/gemini/` or `src/providers/plugins/gemini/`.
- **`src/execution/GeminiManagedAgentExecutor.ts`** & **`src/execution/GeminiCliExecutor.ts`**: Move to vendor execution plugins under `src/providers/plugins/gemini/`.
- **`src/services/plugins/DocumentIntelligenceService.ts`** & **`src/services/plugins/MultimodalProviderSelector.ts`**: Decouple hardcoded Google Gemini endpoints into pluggable multimodal adapters.

### Track D: Service Provider Selection & Scoring
- **`src/services/ZavorthProviderSelectionUxService.ts`**: Replace keyword-based scoring boosts (`keys.has('gemini')`) with capability/tier checks (`provider.metadata.tier === 'fast'`).
- **`src/services/ZavorthProviderReadinessMatrixService.ts`**: Remove hardcoded preference lists.
- **`src/services/MemoryModeRouter.ts`**: Generalize memory backend router.

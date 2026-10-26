/**
 * ProviderControlPlaneOpsBridge
 *
 * Concrete backing of `ProviderControlPlaneOpsPort`
 * (`src/contracts/runtime/ProviderControlPlaneOpsPort.ts`).
 *
 * This file lives outside the guarded domain tier on purpose: it is the only
 * place allowed to import the concrete catalog, selection and runtime ops
 * modules (`src/services/**`, `src/providers/**`). Every method delegates 1:1
 * exactly the way the control-plane application service used to call those
 * modules directly, so the port mirrors cannot drift silently: if a concrete
 * type diverges from a mirror, tsc fails here.
 */

import type {
  ModelPickerContract,
  SelectedModelProfile,
} from '../../../contracts/provider/ModelPickerContract.js';
import type {
  AccessRouteHealthInput,
  CapabilitySourceNormalizer,
  ChannelMeshConsistencySnapshotBuilder,
  ConfiguredRuntimeProvider,
  ContextImageCompressorPort,
  DialectLearningSink,
  LiveReadinessSnapshotBuilder,
  ModelSelectionServiceInput,
  ModelSelectionServiceResult,
  ProviderAccessRouteResolver,
  ProviderAuditLogger,
  ProviderCatalogContractBuildRequest,
  ProviderControlPlaneOpsPort,
  ProviderErrorNormalizer,
  ProviderInvocationOutcome,
  ProviderLlmRuntimeFacade,
  ProviderProbeEvidenceStore,
  ProviderRuntimeChatClient,
  ProviderRuntimeConnectionConfig,
  ProviderRuntimeInvoker,
  ProviderRuntimeRequestMirror,
  RegisteredProviderCatalogEntry,
  ReleaseCertificationSnapshotBuilder,
  ResilientRoutePolicyEngine,
  ResolvedProviderRuntimeRoute,
  ResolveWorkspaceLlmStrategyRequest,
  SelectedProfileBuildRequest,
  ToolCallingCapabilityTracker,
  ToolCallingEmulationAdapter,
  WorkspaceLlmStrategyResolution,
  WorkspaceTaskKind,
  WorkspaceTaskSubtype,
  ZavorthLlmChatRuntime,
} from '../../../contracts/runtime/ProviderControlPlaneOpsPort.js';
import { AccessRouteResolutionService } from '../../../domain/providers/catalog/AccessRouteResolutionService.js';
import {
  buildProviderCatalogContract,
  toSelectedModelProfile,
} from '../../../domain/providers/catalog/ProviderCatalogCompat.js';
import { ModelSelectionService } from '../../../domain/providers/catalog/ModelSelectionService.js';
import { providerCatalogRegistry } from '../../../domain/providers/catalog/ProviderCatalogRegistry.js';
import { ZavorthProviderLiveProofStoreService } from '../../../domain/providers/application/services/ZavorthProviderLiveProofStoreService.js';
import { resolveWorkspaceLlmStrategy } from '../../../domain/providers/application/WorkspaceLlmProfile.js';
import { ProviderFactory } from '../../../domain/providers/infrastructure/adapters/ProviderFactory.ts';
import { SecurityAuditLogger } from '../../../domain/security/application/services/SecurityAuditLogger.js';
import { ErrorNormalizationService } from '../../../application/services/ErrorNormalizationService.js';
import { ResilientRoutePolicyService } from '../../../domain/governance/infrastructure/policy/ResilientRoutePolicyService.js';
import { ProviderInvocationService } from '../../../domain/providers/application/services/ProviderInvocationService.js';
import { ProviderRuntimeRouter } from '../../../domain/providers/application/services/ProviderRuntimeRouter.js';
import { ProviderRuntimeClientFactory } from '../../../domain/providers/application/services/ProviderRuntimeClientFactory.js';
import { ProviderConfigService } from '../../../domain/providers/application/services/ProviderConfigService.js';
import { LocalEncryptedProviderSecretStore } from '../../../domain/providers/application/services/ProviderSecretStore.js';
import { ChannelMeshConsistencyService } from '../../../domain/channels/application/mesh/ChannelMeshConsistencyService.js';
import { LiveReadinessService } from '../../../domain/governance/infrastructure/health/LiveReadinessService.js';
import { ReleaseCertificationService } from '../../../domain/governance/infrastructure/release/ReleaseCertificationService.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { getRuntimeCompositionRoot } from '../../../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { CapabilityProbeEvidenceStore } from '../../../../src/domain/providers/infrastructure/llm/CapabilityProbeEvidenceStore.js';
import {
  CapabilityNormalizationService,
  DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES,
} from '../../../domain/ecosystem/application/CapabilityNormalizationService.js';
import {
  ZavorthUniversalToolCallingAdapterService,
  hasLikelyToolIntent,
} from '../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';
import { ModelToolCallingCapabilityTracker } from '../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';
import { ContextImageCompressor } from '../../../../src/domain/providers/infrastructure/llm/compression/ContextImageCompressor.js';

class ProviderControlPlaneOpsBridge implements ProviderControlPlaneOpsPort {
  public createAccessRouteResolver(): ProviderAccessRouteResolver {
    return new AccessRouteResolutionService();
  }

  public buildProviderCatalogContract(input: ProviderCatalogContractBuildRequest): ModelPickerContract {
    return buildProviderCatalogContract(input);
  }

  public toSelectedModelProfile(input: SelectedProfileBuildRequest): SelectedModelProfile {
    return toSelectedModelProfile(input);
  }

  public resolveModelSelection(input: ModelSelectionServiceInput): ModelSelectionServiceResult {
    return new ModelSelectionService().resolve(input);
  }

  public readProviderLiveProofHealthMap(): Record<string, AccessRouteHealthInput> {
    return new ZavorthProviderLiveProofStoreService().readFreshHealthMap();
  }

  public clearProviderFactoryCache(): void {
    ProviderFactory.clearCache();
  }

  public listRegisteredProviders(): RegisteredProviderCatalogEntry[] {
    return providerCatalogRegistry.getAll();
  }

  public resolveWorkspaceLlmStrategy(
    taskKind: WorkspaceTaskKind,
    taskSubtype: WorkspaceTaskSubtype,
    options: ResolveWorkspaceLlmStrategyRequest = {},
  ): WorkspaceLlmStrategyResolution {
    return resolveWorkspaceLlmStrategy(taskKind, taskSubtype, options);
  }

  public findRegisteredProvider(id: string): RegisteredProviderCatalogEntry | null {
    return providerCatalogRegistry.get(id);
  }

  public normalizeProviderName(input: string): string {
    return ProviderFactory.normalizeProviderName(input);
  }

  public createSecurityAuditLogger(): ProviderAuditLogger {
    return new SecurityAuditLogger();
  }

  public getProviderErrorNormalizer(): ProviderErrorNormalizer {
    return ErrorNormalizationService.getInstance();
  }

  public createResilientRoutePolicyEngine(): ResilientRoutePolicyEngine {
    return new ResilientRoutePolicyService();
  }

  public getLlmRuntime(): ProviderLlmRuntimeFacade {
    return getRuntimeCompositionRoot('service').getLlmRuntimeService();
  }

  public createProviderRuntimeChatClient(providerName: string): ProviderRuntimeChatClient {
    return ProviderFactory.create(providerName);
  }

  public getCapabilityProbeEvidenceStore(): ProviderProbeEvidenceStore {
    return CapabilityProbeEvidenceStore.getInstance();
  }

  public createCapabilityNormalizationService(): CapabilitySourceNormalizer {
    return new CapabilityNormalizationService();
  }

  public getDefaultPrivateCapabilitySourceModules(): string[] {
    return DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES;
  }

  public createToolCallingEmulationAdapter(): ToolCallingEmulationAdapter {
    return new ZavorthUniversalToolCallingAdapterService();
  }

  public hasLikelyToolIntent(rawText: string, offeredTools?: readonly string[]): boolean {
    return hasLikelyToolIntent(rawText, offeredTools);
  }

  public getToolCallingCapabilityTracker(): ToolCallingCapabilityTracker {
    return ModelToolCallingCapabilityTracker.getInstance();
  }

  public getDialectLearningService(): DialectLearningSink {
    return DialectLearningService.getInstance();
  }

  public createContextImageCompressor(): ContextImageCompressorPort {
    return new ContextImageCompressor();
  }

  public invokeProviderRuntime(
    request: ProviderRuntimeRequestMirror,
    messages: unknown[],
  ): Promise<ProviderInvocationOutcome> {
    return ProviderInvocationService.getInstance().invoke(request, messages);
  }

  public routeProviderRuntime(request: ProviderRuntimeRequestMirror): Promise<ResolvedProviderRuntimeRoute> {
    return ProviderRuntimeRouter.getInstance().route(request);
  }

  public createProviderRuntimeInvoker(resolved: ResolvedProviderRuntimeRoute): Promise<ProviderRuntimeInvoker> {
    return ProviderRuntimeClientFactory.getInstance().createInvoker(resolved);
  }

  public getConfiguredRuntimeProviders(): Promise<ConfiguredRuntimeProvider[]> {
    return ProviderConfigService.getInstance().getProviders();
  }

  public createChannelMeshConsistencySnapshotBuilder(now: () => Date): ChannelMeshConsistencySnapshotBuilder {
    return new ChannelMeshConsistencyService({ now });
  }

  public createLiveReadinessSnapshotBuilder(now: () => Date): LiveReadinessSnapshotBuilder {
    return new LiveReadinessService({ now });
  }

  public createReleaseCertificationSnapshotBuilder(now: () => Date): ReleaseCertificationSnapshotBuilder {
    return new ReleaseCertificationService({ now });
  }

  public createZavorthLlmChatRuntime(preferredProviderName?: string): ZavorthLlmChatRuntime {
    return new LlmRuntimeService(preferredProviderName);
  }

  public getRuntimeProviderConnectionConfig(providerId: string): Promise<ProviderRuntimeConnectionConfig | null> {
    return ProviderConfigService.getInstance().getProvider(providerId);
  }

  public getRuntimeProviderSecret(secretRef: string): Promise<string | null> {
    return LocalEncryptedProviderSecretStore.getInstance().getSecret(secretRef);
  }
}

export const providerControlPlaneOpsBridge: ProviderControlPlaneOpsPort = new ProviderControlPlaneOpsBridge();

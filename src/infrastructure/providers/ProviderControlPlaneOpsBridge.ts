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
} from '../../contracts/ModelPickerContract.js';
import type {
  AccessRouteHealthInput,
  ModelSelectionServiceInput,
  ModelSelectionServiceResult,
  ProviderAccessRouteResolver,
  ProviderCatalogContractBuildRequest,
  ProviderControlPlaneOpsPort,
  RegisteredProviderCatalogEntry,
  ResolveWorkspaceLlmStrategyRequest,
  SelectedProfileBuildRequest,
  WorkspaceLlmStrategyResolution,
  WorkspaceTaskKind,
  WorkspaceTaskSubtype,
} from '../../contracts/runtime/ProviderControlPlaneOpsPort.js';
import { AccessRouteResolutionService } from '../../services/providers/catalog/AccessRouteResolutionService.js';
import {
  buildProviderCatalogContract,
  toSelectedModelProfile,
} from '../../services/providers/catalog/ProviderCatalogCompat.js';
import { ModelSelectionService } from '../../services/providers/catalog/ModelSelectionService.js';
import { providerCatalogRegistry } from '../../services/providers/catalog/ProviderCatalogRegistry.js';
import { ZavorthProviderLiveProofStoreService } from '../../services/ZavorthProviderLiveProofStoreService.js';
import { resolveWorkspaceLlmStrategy } from '../../services/WorkspaceLlmProfile.js';
import { ProviderFactory } from '../../providers/ProviderFactory.js';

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
}

export const providerControlPlaneOpsBridge: ProviderControlPlaneOpsPort = new ProviderControlPlaneOpsBridge();

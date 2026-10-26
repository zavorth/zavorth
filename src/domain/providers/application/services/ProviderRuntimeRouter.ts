import type { ProviderRuntimeRequest, ResolvedProviderRuntime } from './ModelSelectionService.js';
import { LogRepository } from '../../../../shared/infrastructure/storage/LogRepository.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

type ModelSelectionModule = typeof import('./ModelSelectionService.js');
type AgentWorkspaceConfigModule = typeof import('../../../execution/application/AgentWorkspaceConfigService.js');
type SecurityAuditModule = typeof import('../../../../domain/security/application/services/SecurityAuditLogger.js');

/**
 * Lazy loader for the concrete services this router depends on. This file sits
 * inside the ops bridge dependency graph (the bridge imports it through the
 * `src/services` shim), so routing these dependencies back through the ops
 * accessor would close a runtime module cycle. The requires stay lazy and keep
 * resolving through the legacy `src/services` paths so existing test mocks of
 * those paths keep intercepting the concrete singletons.
 */
function loadServicesModule<TModule>(specifier: string): TModule {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new Error('Provider runtime dependencies are unavailable: the services root could not be loaded in this process.');
  }
  return dynamicRequire(specifier) as TModule;
}

function loadModelSelectionService(): ModelSelectionModule['ModelSelectionService'] {
  return loadServicesModule<ModelSelectionModule>('./ModelSelectionService.js').ModelSelectionService;
}

function loadAgentWorkspaceConfigService(): AgentWorkspaceConfigModule['AgentWorkspaceConfigService'] {
  return loadServicesModule<AgentWorkspaceConfigModule>('../../../execution/application/AgentWorkspaceConfigService.js')
    .AgentWorkspaceConfigService;
}

function loadSecurityAuditLogger(): SecurityAuditModule['SecurityAuditLogger'] {
  return loadServicesModule<SecurityAuditModule>('../../../../domain/security/application/services/SecurityAuditLogger.js').SecurityAuditLogger;
}

export class ProviderRuntimeRouter {
  private static instance: ProviderRuntimeRouter;

  private constructor() {}

  public static getInstance(): ProviderRuntimeRouter {
    if (!ProviderRuntimeRouter.instance) {
      ProviderRuntimeRouter.instance = new ProviderRuntimeRouter();
    }
    return ProviderRuntimeRouter.instance;
  }

  /**
   * Routes a request to an appropriate provider runtime.
   * Enforces that the returned runtime is fully ready (e.g. has keys if required).
   * Respects workspace configuration bounds (e.g., fallback allowed, capability allowed).
   * Throws strictly normalized errors (e.g., 'missing_key', 'provider_not_found').
   */
  public async route(request: ProviderRuntimeRequest): Promise<ResolvedProviderRuntime> {
    const configService = loadAgentWorkspaceConfigService().getInstance();
    const workspaceId = request.workspaceId || 'global';
    const config = await configService.getConfig(workspaceId);

    // Provide defaults from config if not explicitly requested
    const effectiveRequest = {
      ...request,
      providerId: request.providerId || config.defaultProviderId,
      modelId: request.modelId || config.defaultModelId,
      allowFallback: request.allowFallback !== undefined ?         (request.allowFallback && config.allowProviderFallback) :
        config.allowProviderFallback
    };

    const selector = loadModelSelectionService().getInstance();

    let resolved: ResolvedProviderRuntime;
    try {
      resolved = await selector.selectProvider(effectiveRequest);
    } catch (error: unknown) { const err = asErrorLike(error); if (err.message === 'missing_key' || err.message === 'provider_not_found' || err.message === 'capability_not_supported') {
        throw error;
      }
      throw new Error('routing_error');
    }

    if (!resolved.runtimeReady) {
      throw new Error('missing_key');
    }

    // Capability check against workspace policy
    if (request.capability) {
      if (!config.allowedCapabilities.includes(request.capability)) {
        throw new Error('capability_not_supported');
      }
    }

    // Ensure we audit if fallback was used
    if (resolved.providerId !== effectiveRequest.providerId) {
      const auditLogger = new (loadSecurityAuditLogger())(new LogRepository());
      await auditLogger.logWorkspaceEvent({
        event: 'provider_runtime_fallback_succeeded',
        workspaceId,
        providerId: resolved.providerId,
        reason: `Fallback activated for model ${resolved.modelId}`,
      });
    }

    return resolved;
  }
}

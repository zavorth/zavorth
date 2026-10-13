import { logger } from '../../../../logger.js';
import type { ProviderRuntimeRequest } from '../../../../domain/providers/application/services/ModelSelectionService.js';
import type { ProviderInvocationResult } from '../../../../domain/providers/application/services/ProviderRuntimeClientFactory.js';
import {
  readProviderControlPlaneOps,
  type ResolvedProviderRuntimeRoute,
} from '../../../../contracts/runtime/ProviderControlPlaneOpsPort.js';

export class ProviderInvocationService {
  private static instance: ProviderInvocationService;

  private constructor() {}

  public static getInstance(): ProviderInvocationService {
    if (!ProviderInvocationService.instance) {
      ProviderInvocationService.instance = new ProviderInvocationService();
    }
    return ProviderInvocationService.instance;
  }

  public async invoke(request: ProviderRuntimeRequest, messages: unknown[]): Promise<ProviderInvocationResult> {
    const startMs = Date.now();
    let resolved: ResolvedProviderRuntimeRoute | null = null;
    const auditLogger = readProviderControlPlaneOps().createSecurityAuditLogger();
    const wsId = request.workspaceId || 'system';

    if (wsId === 'system') {
      logger.info('[ProviderInvocationService] Warning: Fallback to system-level workspaceId. Diagnostic/global invocation.');
    }

    try {
      const router = readProviderControlPlaneOps();
      resolved = await router.routeProviderRuntime(request);

      const factory = readProviderControlPlaneOps();
      const invoker = await factory.createProviderRuntimeInvoker(resolved);

      await auditLogger.logWorkspaceEvent({
        event: 'provider_invocation_started',
        workspaceId: wsId,
        providerId: resolved.providerId,
        metadata: {
          providerType: resolved.providerType,
          modelId: resolved.modelId,
          capability: request.capability || 'chat'
        }
      });

      const result = await invoker.invoke({ messages, stream: false });

      const durationMs = Date.now() - startMs;
      await auditLogger.logWorkspaceEvent({
        event: 'provider_invocation_succeeded',
        workspaceId: wsId,
        providerId: resolved.providerId,
        durationMs,
        metadata: {
          providerType: resolved.providerType,
          modelId: resolved.modelId,
          capability: request.capability || 'chat'
        }
      });

      return result;
    } catch (error: unknown) {const durationMs = Date.now() - startMs;
      const normalized = readProviderControlPlaneOps().getProviderErrorNormalizer().normalize(error);
      const errorCode = normalized.code;

      await auditLogger.logWorkspaceEvent({
        event: 'provider_invocation_failed',
        workspaceId: wsId,
        providerId: resolved?.providerId || request.providerId || 'unknown',
        durationMs,
        metadata: {
          providerType: resolved?.providerType || 'unknown',
          modelId: resolved?.modelId || request.modelId || 'unknown',
          capability: request.capability || 'chat',
          errorCode,
          fallbackUsed: false
        }
      });

      throw new Error(normalized.message);
    }
  }
}

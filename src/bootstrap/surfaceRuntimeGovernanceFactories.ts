import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { DiscordSurfacePolicyService } from '../services/DiscordSurfacePolicyService.js';
import { ZavorthMiddlewareChainService } from '../application/middleware/ZavorthMiddlewareChainService.js';

export function registerSurfaceRuntimeGovernanceFactories(): void {
  registerOnce(ServiceTokens.DiscordSurfacePolicyService, () =>
    new DiscordSurfacePolicyService());

  // Unified middleware governance chain. Services consult it at phase
  // boundaries (pre_tool_call, post_inference, render); handlers registered
  // under this token can deny, timeout, or audit without modifying consumer
  // code. See ZavorthMiddlewareChainService + MiddlewareChainContract.
  registerOnce(ServiceTokens.MiddlewareChainService, () =>
    new ZavorthMiddlewareChainService());
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}

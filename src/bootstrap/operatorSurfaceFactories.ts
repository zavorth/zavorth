import { PermissionService } from '../services/PermissionService.js';
import { OperatorModeService } from '../services/OperatorModeService.js';
import { HostIdentityService } from '../services/HostIdentityService.js';
import { EchoOutputStageService } from '../services/EchoOutputStageService.js';
import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';

export function registerOperatorSurfaceFactories(): void {
  registerOnce(ServiceTokens.OperatorSurfacePermissionService, () => new PermissionService());
  registerOnce(ServiceTokens.OperatorSurfaceModeService, () => new OperatorModeService());
  registerOnce(ServiceTokens.OperatorSurfaceHostIdentityService, () => new HostIdentityService());
  registerOnce(ServiceTokens.OperatorSurfaceEchoOutputStageService, () => new EchoOutputStageService());
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}

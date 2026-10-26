import { PermissionService } from '../domain/security/application/services/PermissionService.js';
import { OperatorModeService } from '../application/services/OperatorModeService.js';
import { HostIdentityService } from '../application/services/HostIdentityService.js';
import { OutputStageService } from '../domain/surface/application/OutputStageService.js';
import { AuditLogger } from '../domain/observability/monitoring/AuditLogger.js';
import { SecurityLockService } from '../domain/governance/application/services/SecurityLockService.js';
import { WslControlService } from '../application/services/WslControlService.js';
import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';

export function registerOperatorSurfaceFactories(): void {
  registerOnce(ServiceTokens.OperatorSurfacePermissionService, () => new PermissionService(
    undefined,
    ServiceRegistry.has(ServiceTokens.TelemetryRuntimeService)
      ? ServiceRegistry.get(ServiceTokens.TelemetryRuntimeService)
      : null,
  ));
  registerOnce(ServiceTokens.OperatorSurfaceModeService, () => new OperatorModeService());
  registerOnce(ServiceTokens.OperatorSurfaceHostIdentityService, () => new HostIdentityService());
  registerOnce(ServiceTokens.OperatorSurfaceOutputStageService, () => new OutputStageService());
  registerOnce(ServiceTokens.OperatorAuditLogger, () => new AuditLogger());
  registerOnce(ServiceTokens.OperatorSecurityLockService, () => new SecurityLockService());
  registerOnce(ServiceTokens.OperatorWslControlService, () => new WslControlService());
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}

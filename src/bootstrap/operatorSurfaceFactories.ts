import { PermissionService } from '../domain/security/application/services/PermissionService.js';
import { OperatorModeService } from '../services/OperatorModeService.js';
import { HostIdentityService } from '../services/HostIdentityService.js';
import { EchoOutputStageService } from '../services/EchoOutputStageService.js';
import { AuditLogger } from '../domain/observability/monitoring/AuditLogger.js';
import { SecurityLockService } from '../domain/governance/application/services/SecurityLockService.js';
import { WslControlService } from '../services/WslControlService.js';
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
  registerOnce(ServiceTokens.OperatorSurfaceEchoOutputStageService, () => new EchoOutputStageService());
  registerOnce(ServiceTokens.OperatorAuditLogger, () => new AuditLogger());
  registerOnce(ServiceTokens.OperatorSecurityLockService, () => new SecurityLockService());
  registerOnce(ServiceTokens.OperatorWslControlService, () => new WslControlService());
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}

import { registerOperatorSurfaceFactories } from '../../src/bootstrap/operatorSurfaceFactories.js';
import { ServiceCompositionRoot } from '../../src/bootstrap/ServiceCompositionRoot.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { PermissionService } from '../../src/domain/security/application/services/PermissionService.js';
import { OperatorModeService } from '../../src/application/services/OperatorModeService.js';
import { HostIdentityService } from '../../src/application/services/HostIdentityService.js';
import { OutputStageService } from '../../src/domain/surface/application/OutputStageService.js';
import { AuditLogger } from '../../src/domain/observability/monitoring/AuditLogger.js';
import { SecurityLockService } from '../../src/domain/governance/application/services/SecurityLockService';;
import { WslControlService } from '../../src/application/services/WslControlService.js';
import type { TelemetryRuntimeService } from '../../src/domain/governance/infrastructure/telemetry/TelemetryRuntimeService.js';

type AnyAsService = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsService;

describe('operatorSurfaceFactories', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('declares every standalone operator surface service in the container', () => {
    registerOperatorSurfaceFactories();

    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceModeService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceHostIdentityService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceOutputStageService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorAuditLogger)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSecurityLockService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorWslControlService)).toBe(true);
  });

  it('resolves the real services and caches one instance per token', () => {
    registerOperatorSurfaceFactories();

    const permission = ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService);
    const mode = ServiceRegistry.get(ServiceTokens.OperatorSurfaceModeService);
    const hostIdentity = ServiceRegistry.get(ServiceTokens.OperatorSurfaceHostIdentityService);
    const echoStage = ServiceRegistry.get(ServiceTokens.OperatorSurfaceOutputStageService);
    const auditLogger = ServiceRegistry.get(ServiceTokens.OperatorAuditLogger);
    const securityLock = ServiceRegistry.get(ServiceTokens.OperatorSecurityLockService);
    const wslControl = ServiceRegistry.get(ServiceTokens.OperatorWslControlService);

    expect(permission).toBeInstanceOf(PermissionService);
    expect(mode).toBeInstanceOf(OperatorModeService);
    expect(hostIdentity).toBeInstanceOf(HostIdentityService);
    expect(echoStage).toBeInstanceOf(OutputStageService);
    expect(auditLogger).toBeInstanceOf(AuditLogger);
    expect(securityLock).toBeInstanceOf(SecurityLockService);
    expect(wslControl).toBeInstanceOf(WslControlService);
    expect(ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)).toBe(permission);
  });

  it('wires the shared telemetry runtime into the permission service when present', () => {
    const telemetryRuntime = asService<TelemetryRuntimeService>({ marker: 'telemetry' });
    ServiceRegistry.register(ServiceTokens.TelemetryRuntimeService, telemetryRuntime);
    registerOperatorSurfaceFactories();

    const permission = ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService);
    const probed = permission as unknown as { telemetryRuntime: TelemetryRuntimeService | null };

    expect(probed.telemetryRuntime).toBe(telemetryRuntime);
  });

  it('falls back to a telemetry-less permission service when no runtime is registered', () => {
    registerOperatorSurfaceFactories();

    const permission = ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService);
    const probed = permission as unknown as { telemetryRuntime: TelemetryRuntimeService | null };

    expect(probed.telemetryRuntime).toBeNull();
  });

  it('stays idempotent under recomposition', () => {
    registerOperatorSurfaceFactories();

    expect(() => registerOperatorSurfaceFactories()).not.toThrow();
    expect(ServiceRegistry.get(ServiceTokens.OperatorSurfaceModeService)).toBeInstanceOf(OperatorModeService);
  });

  it('reaches the operator surface home through the composition root bootstrap', () => {
    ServiceCompositionRoot.resetForTests();
    ServiceCompositionRoot.bootstrap();

    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceOutputStageService)).toBe(true);
    expect(ServiceRegistry.get(ServiceTokens.OperatorSurfaceHostIdentityService)).toBeInstanceOf(HostIdentityService);
  });
});

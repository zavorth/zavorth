import { SharedWorkspaceService } from '../domain/workspace/SharedWorkspaceService.js';
import { RoleBasedAccessService } from '../domain/domain/security/RoleBasedAccessService.js';
import { CircuitBreakerService } from '../domain/execution/CircuitBreakerService.js';
import { RetryService } from '../domain/execution/RetryService.js';
import { HealthCheckService } from '../domain/observability/HealthCheckService.js';
import { BackupService } from '../domain/workspace/BackupService.js';

export function createSharedWorkspaceService(): SharedWorkspaceService {
  return new SharedWorkspaceService();
}

export function createRoleBasedAccessService(): RoleBasedAccessService {
  return new RoleBasedAccessService();
}

export function createCircuitBreakerService(): CircuitBreakerService {
  return new CircuitBreakerService();
}

export function createRetryService(): RetryService {
  return new RetryService();
}

export function createHealthCheckService(): HealthCheckService {
  return new HealthCheckService();
}

export function createBackupService(): BackupService {
  return new BackupService();
}

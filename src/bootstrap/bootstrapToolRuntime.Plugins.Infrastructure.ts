import { SharedWorkspaceService } from '../services/plugins/SharedWorkspaceService.js';
import { RoleBasedAccessService } from '../services/plugins/RoleBasedAccessService.js';
import { CircuitBreakerService } from '../services/plugins/CircuitBreakerService.js';
import { RetryService } from '../services/plugins/RetryService.js';
import { HealthCheckService } from '../services/plugins/HealthCheckService.js';
import { BackupService } from '../services/plugins/BackupService.js';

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

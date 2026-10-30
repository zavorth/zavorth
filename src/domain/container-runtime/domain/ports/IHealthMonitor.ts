import type { ContainerHandle } from '../models/index.js';

export interface HealthCheckResult {
  readonly containerId: string;
  readonly healthy: boolean;
  readonly detail: string;
  readonly checkedAt: Date;
}

/**
 * IHealthMonitor — watches container health and triggers repairs. The CRM
 * core never calls Docker CLI directly; it delegates to this monitor.
 */
export interface IHealthMonitor {
  registerContainer(handle: ContainerHandle): void;
  unregisterContainer(containerId: string): void;
  checkAll(): Promise<readonly HealthCheckResult[]>;
  repair(containerId: string): Promise<boolean>;
  startMonitoring(intervalMs?: number): void;
  stopMonitoring(): void;
}

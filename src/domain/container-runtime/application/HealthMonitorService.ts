import type { ContainerHandle, HealthCheckResult } from '../domain/ports/index.js';
import { logger } from '../../../logger.js';

/**
 * HealthMonitorService — watches container health and triggers repairs.
 * The CRM core never calls Docker CLI directly; it delegates to this monitor.
 * Stateless per container; monitoring is opt-in via startMonitoring().
 */
export class HealthMonitorService {
  private readonly containers = new Map<string, ContainerHandle>();
  private readonly results = new Map<string, HealthCheckResult>();
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number = 30_000;

  registerContainer(handle: ContainerHandle): void {
    this.containers.set(handle.id, handle);
  }

  unregisterContainer(containerId: string): void {
    this.containers.delete(containerId);
    this.results.delete(containerId);
  }

  async checkAll(): Promise<readonly HealthCheckResult[]> {
    const results: HealthCheckResult[] = [];
    const now = new Date();

    for (const [containerId, handle] of this.containers) {
      let healthy = false;
      let detail = 'unknown';

      try {
        // A container in 'running' state is considered healthy by default.
 // Concrete engines can override with real health checks.
        healthy = handle.status === 'running';
        detail = healthy
          ? `container ${handle.id} is running on engine ${handle.engine}`
          : `container ${handle.id} is ${handle.status}`;
      } catch (error: unknown) {
        healthy = false;
        detail = error instanceof Error ? error.message : String(error);
      }

      const result: HealthCheckResult = {
        containerId,
        healthy,
        detail,
        checkedAt: now,
      };
      results.push(result);
      this.results.set(containerId, result);
    }

    return results;
  }

  async repair(containerId: string): Promise<boolean> {
    const handle = this.containers.get(containerId);
    if (!handle) return false;

 // Default repair: no-op. Concrete engines implement restart logic.
    // Returning false signals "not repairable by default monitor".
    return false;
  }

  startMonitoring(intervalMs = 30_000): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    this.intervalMs = intervalMs;
    this.timer = setInterval(() => {
      void this.checkAll().catch((error: unknown) => {
        // Monitoring must never crash the process
        logger.error('[HealthMonitorService] Health check failed:', error);
      });
    }, intervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stopMonitoring(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getLastResult(containerId: string): HealthCheckResult | undefined {
    return this.results.get(containerId);
  }
}

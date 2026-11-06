import { describe, it, expect } from '@jest/globals';
import { HealthMonitorService } from '../../../src/domain/container-runtime/application/HealthMonitorService.js';
import { type ContainerHandle } from '../../../src/domain/container-runtime/domain/models/ContainerHandle.js';

function makeHandle(id: string, status: 'running' | 'stopped' = 'running'): ContainerHandle {
  return {
    id,
    engine: 'test-engine',
    status,
    ports: [],
    urls: [],
    createdAt: new Date(),
  } as unknown as ContainerHandle;
}

describe('HealthMonitorService', () => {
  it('registers and unregisters containers', () => {
    const monitor = new HealthMonitorService();
    const handle = makeHandle('c1');
    monitor.registerContainer(handle);
    expect(monitor.getLastResult('c1')).toBeUndefined();
    monitor.unregisterContainer('c1');
  });

  it('checkAll reports running containers as healthy', async () => {
    const monitor = new HealthMonitorService();
    monitor.registerContainer(makeHandle('c1', 'running'));
    monitor.registerContainer(makeHandle('c2', 'stopped'));
    const results = await monitor.checkAll();
    expect(results).toHaveLength(2);
    const c1 = results.find((r) => r.containerId === 'c1');
    const c2 = results.find((r) => r.containerId === 'c2');
    expect(c1?.healthy).toBe(true);
    expect(c2?.healthy).toBe(false);
  });

  it('repair returns false by default', async () => {
    const monitor = new HealthMonitorService();
    const result = await monitor.repair('c1');
    expect(result).toBe(false);
  });

  it('startMonitoring and stopMonitoring do not throw', () => {
    const monitor = new HealthMonitorService();
    expect(() => monitor.startMonitoring(100)).not.toThrow();
    expect(() => monitor.stopMonitoring()).not.toThrow();
  });
});

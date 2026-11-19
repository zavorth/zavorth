import { describe, it, expect } from '@jest/globals';
import { ContainerRuntimeManager } from '../../../src/domain/container-runtime/application/ContainerRuntimeManager.js';
import { EngineRegistryService } from '../../../src/domain/container-runtime/application/EngineRegistryService.js';
import { HealthMonitorService } from '../../../src/domain/container-runtime/application/HealthMonitorService.js';
import { EngineSelector } from '../../../src/domain/container-runtime/domain/services/EngineSelector.js';
import { type IContainerEngine } from '../../../src/domain/container-runtime/domain/ports/IContainerEngine.js';

function makeEngine(name: string, available = true, shouldFailCreate = false): IContainerEngine {
  return {
    name,
    capabilities: { exec: true, attach: false, snapshot: false, desktop: name === 'desktop', rootless: name === 'podman' },
    isAvailable: async () => available,
    create: async () => {
      if (shouldFailCreate) throw new Error(`create failed on ${name}`);
      return { id: `ctr-${name}`, engine: name, status: 'running', ports: [], urls: [], createdAt: new Date() };
    },
    exec: async () => ({ stdout: '', stderr: '', exitCode: 0, durationMs: 10 }),
    remove: async () => {},
  } as unknown as IContainerEngine;
}

function makeRegistry(engines: IContainerEngine[]): EngineRegistryService {
  const registry = new EngineRegistryService();
  for (const e of engines) registry.register(e);
  return registry;
}

describe('ContainerRuntimeManager', () => {
  it('creates container on first available engine', async () => {
    const registry = makeRegistry([makeEngine('docker', true), makeEngine('podman', true)]);
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    const handle = await crm.create({ image: 'test:latest' });
    expect(handle.status).toBe('running');
    expect(handle.engine).toBe('docker');
  });

  it('falls back to next engine when first fails', async () => {
    const registry = makeRegistry([
      makeEngine('docker', true, true),
      makeEngine('podman', true),
    ]);
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    const handle = await crm.create({ image: 'test:latest' });
    expect(handle.engine).toBe('podman');
  });

  it('throws when no engine available', async () => {
    const registry = makeRegistry([makeEngine('docker', false)]);
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    await expect(crm.create({ image: 'test:latest' })).rejects.toThrow();
  });

  it('lists engines with availability', async () => {
    const registry = makeRegistry([makeEngine('docker', true), makeEngine('podman', false)]);
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    const statuses = await crm.listEngines();
    expect(statuses).toHaveLength(2);
    const docker = statuses.find((s) => s.name === 'docker');
    const podman = statuses.find((s) => s.name === 'podman');
    expect(docker?.available).toBe(true);
    expect(podman?.available).toBe(false);
  });

  it('removes container and unregisters from monitor', async () => {
    const registry = makeRegistry([makeEngine('docker', true)]);
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    const handle = await crm.create({ image: 'test:latest' });
    await crm.remove(handle);
    const containers = await crm.listContainers();
    expect(containers).toHaveLength(0);
  });

  it('removes an image from every available image-owning engine', async () => {
    const removed: string[] = [];
    const docker = {
      ...makeEngine('docker', true),
      removeImage: async (image: string) => {
        removed.push(`docker:${image}`);
      },
    };
    const podman = {
      ...makeEngine('podman', true),
      removeImage: async (image: string) => {
        removed.push(`podman:${image}`);
      },
    };
    const crm = new ContainerRuntimeManager(
      makeRegistry([docker, podman]),
      new EngineSelector(),
      new HealthMonitorService(),
    );

    const result = await crm.removeImage('sandbox:latest');

    expect(result.ok).toBe(true);
    expect(removed).toEqual(['docker:sandbox:latest', 'podman:sandbox:latest']);
  });

  it('fails image removal when any image-owning engine fails', async () => {
    const docker = {
      ...makeEngine('docker', true),
      removeImage: async () => {
        throw new Error('image is in use');
      },
    };
    const crm = new ContainerRuntimeManager(
      makeRegistry([docker]),
      new EngineSelector(),
      new HealthMonitorService(),
    );

    const result = await crm.removeImage('sandbox:latest');

    expect(result.ok).toBe(false);
    expect(result.detail).toContain('image is in use');
  });

  it('health reports unhealthy when no engines available', async () => {
    const registry = new EngineRegistryService();
    const monitor = new HealthMonitorService();
    const crm = new ContainerRuntimeManager(registry, new EngineSelector(), monitor);
    const health = await crm.health();
    expect(health.healthy).toBe(false);
    expect(health.activeContainers).toBe(0);
  });
});

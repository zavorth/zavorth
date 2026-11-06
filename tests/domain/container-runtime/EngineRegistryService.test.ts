import { describe, it, expect } from '@jest/globals';
import { EngineRegistryService } from '../../../src/domain/container-runtime/application/EngineRegistryService.js';
import { type IContainerEngine } from '../../../src/domain/container-runtime/domain/ports/IContainerEngine.js';

function makeEngine(name: string, available = true): IContainerEngine {
  return {
    name,
    capabilities: { exec: true, attach: false, snapshot: false, desktop: false, rootless: false },
    isAvailable: async () => available,
    create: async () => ({} as any),
    exec: async () => ({} as any),
    remove: async () => {},
  } as unknown as IContainerEngine;
}

describe('EngineRegistryService', () => {
  it('registers and retrieves engines by name', () => {
    const registry = new EngineRegistryService();
    const docker = makeEngine('docker');
    registry.register(docker);
    expect(registry.get('docker')).toBe(docker);
    expect(registry.get('nonexistent')).toBeNull();
  });

  it('throws on duplicate registration', () => {
    const registry = new EngineRegistryService();
    registry.register(makeEngine('docker'));
    expect(() => registry.register(makeEngine('docker'))).toThrow(/already registered/);
  });

  it('getAll returns all registered engines', () => {
    const registry = new EngineRegistryService();
    registry.register(makeEngine('docker'));
    registry.register(makeEngine('podman'));
    expect(registry.getAll()).toHaveLength(2);
  });

  it('resolve matches by exact name', () => {
    const registry = new EngineRegistryService();
    const docker = makeEngine('docker');
    registry.register(docker);
    expect(registry.resolve('docker')).toBe(docker);
  });

  it('resolve matches by capability substring', () => {
    const registry = new EngineRegistryService();
    const podman = makeEngine('podman');
    registry.register(podman);
    expect(registry.resolve('pod')).toBe(podman);
  });

  it('listAvailable returns only available engines', async () => {
    const registry = new EngineRegistryService();
    registry.register(makeEngine('docker', true));
    registry.register(makeEngine('podman', false));
    const available = await registry.listAvailable();
    expect(available).toHaveLength(1);
    expect(available[0].name).toBe('docker');
  });
});

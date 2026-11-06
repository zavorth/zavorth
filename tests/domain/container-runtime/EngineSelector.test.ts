import { describe, it, expect } from '@jest/globals';
import { EngineSelector } from '../../../src/domain/container-runtime/domain/services/EngineSelector.js';
import { type IContainerEngine } from '../../../src/domain/container-runtime/domain/ports/IContainerEngine.js';
import { type EngineCapabilities } from '../../../src/domain/container-runtime/domain/models/EngineCapabilities.js';

function makeEngine(
  name: string,
  caps: Partial<EngineCapabilities> & { desktop?: boolean; rootless?: boolean },
): IContainerEngine {
  return {
    name,
    capabilities: {
      exec: caps.exec ?? false,
      attach: caps.attach ?? false,
      snapshot: caps.snapshot ?? false,
      desktop: caps.desktop ?? false,
      rootless: caps.rootless ?? false,
    },
    isAvailable: async () => true,
    create: async () => ({} as any),
    exec: async () => ({} as any),
    remove: async () => {},
  } as unknown as IContainerEngine;
}

describe('EngineSelector', () => {
  it('returns null when no engine matches required capabilities', () => {
    const selector = new EngineSelector();
    const engines = [makeEngine('docker', { exec: true, desktop: false, rootless: false })];
    const result = selector.pickBestFor(
      { desktop: true, exec: true },
      engines,
      {},
    );
    expect(result).toBeNull();
  });

  it('picks the engine matching all required capabilities', () => {
    const selector = new EngineSelector();
    const docker = makeEngine('docker', { exec: true, desktop: false, rootless: false });
    const desktop = makeEngine('desktop', { exec: true, desktop: true, rootless: false });
    const engines = [docker, desktop];
    const result = selector.pickBestFor({ desktop: true, exec: true }, engines, {});
    expect(result?.name).toBe('desktop');
  });

  it('respects exclude list', () => {
    const selector = new EngineSelector();
    const docker = makeEngine('docker', { exec: true, desktop: false, rootless: false });
    const podman = makeEngine('podman', { exec: true, desktop: false, rootless: true });
    const engines = [docker, podman];
    const result = selector.pickBestFor({ exec: true }, engines, { exclude: ['podman'] });
    expect(result?.name).toBe('docker');
  });

  it('ranks rootless higher when preferRootless is set', () => {
    const selector = new EngineSelector();
    const docker = makeEngine('docker', { exec: true, desktop: false, rootless: false });
    const podman = makeEngine('podman', { exec: true, desktop: false, rootless: true });
    const engines = [docker, podman];
    const result = selector.pickBestFor(
      { exec: true },
      engines,
      { preferRootless: true },
    );
    expect(result?.name).toBe('podman');
  });

  it('ranks by capabilities in rankByCapabilities', () => {
    const selector = new EngineSelector();
    const localJail = makeEngine('local-jail', { exec: true, desktop: false, rootless: true });
    const docker = makeEngine('docker', { exec: true, desktop: false, rootless: false });
    const engines = [docker, localJail];
    const ranked = selector.rankByCapabilities(engines, { desktop: false, exec: true });
    expect(ranked.map((e) => e.name)).toEqual(['docker', 'local-jail']);
  });
});

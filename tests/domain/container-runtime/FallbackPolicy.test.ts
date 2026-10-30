import { describe, it, expect } from '@jest/globals';
import { FallbackPolicy } from '../../../src/domain/container-runtime/domain/services/FallbackPolicy.js';

const engines = [
  { name: 'docker', capabilities: { desktop: false, rootless: false } },
  { name: 'podman', capabilities: { desktop: false, rootless: true } },
  { name: 'firecracker', capabilities: { desktop: false, rootless: true } },
  { name: 'desktop', capabilities: { desktop: true, rootless: false } },
  { name: 'local-jail', capabilities: { desktop: false, rootless: true } },
];

describe('FallbackPolicy', () => {
  it('computes desktop chain with desktop engines first', () => {
    const policy = new FallbackPolicy(engines);
    const { primary, chain } = policy.bestForDesktop();
    expect(primary).toBe('desktop');
    expect(chain[0]).toBe('desktop');
    expect(chain).toContain('docker');
    expect(chain).toContain('podman');
  });

  it('computes execution chain without requiring desktop', () => {
    const policy = new FallbackPolicy(engines);
    const { primary, chain } = policy.bestForExecution();
    expect(chain[0]).not.toBe('desktop'); // desktop not required for execution
    expect(chain).toContain('docker');
    expect(chain).toContain('podman');
  });

  it('excludes engines from the chain', () => {
    const policy = new FallbackPolicy(engines);
    const { chain } = policy.bestForDesktop({ exclude: ['desktop', 'docker'] });
    expect(chain).not.toContain('desktop');
    expect(chain).not.toContain('docker');
    expect(chain[0]).toBeDefined();
  });

  it('returns null primary when no engines available after exclude', () => {
    const policy = new FallbackPolicy(engines);
    const { primary, chain } = policy.bestForDesktop({ exclude: ['docker', 'podman', 'firecracker', 'desktop', 'local-jail'] });
    expect(primary).toBeNull();
    expect(chain).toHaveLength(0);
  });
});

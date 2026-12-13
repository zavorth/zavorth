// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import {
  ensureSpawnHelperExecutable,
  needsExecBit,
  spawnHelperCandidates,
  writableNodePtyRoot,
  withExecBits,
  type SpawnHelperFs,
} from '../electron/spawn-helper-perms.js';

function fakeFs(overrides: Partial<SpawnHelperFs> = {}): SpawnHelperFs {
  return {
    existsSync: vi.fn(() => true),
    readdirSync: vi.fn(() => ['win32-x64', 'darwin-arm64']),
    statSync: vi.fn(() => ({ mode: 0o644 })),
    chmodSync: vi.fn(),
    ...overrides,
  };
}

describe('exec-bit helpers', () => {
  it('detects missing execute bits and adds them preserving other bits', () => {
    expect(needsExecBit(0o644)).toBe(true);
    expect(needsExecBit(0o755)).toBe(false);
    expect(withExecBits(0o644)).toBe(0o755);
  });

  it('redirects asar-internal roots to the unpacked tree', () => {
    expect(writableNodePtyRoot('/app/app.asar/node_modules/node-pty')).toBe(
      '/app/app.asar.unpacked/node_modules/node-pty',
    );
    expect(writableNodePtyRoot('/app/app.asar.unpacked/node_modules/node-pty')).toBe(
      '/app/app.asar.unpacked/node_modules/node-pty',
    );
  });
});

describe('spawnHelperCandidates', () => {
  it('lists one helper per prebuild plus the compiled copy', () => {
    const candidates = spawnHelperCandidates('/root/node-pty', fakeFs());
    expect(candidates).toEqual([
      path.join('/root/node-pty', 'prebuilds', 'win32-x64', 'spawn-helper'),
      path.join('/root/node-pty', 'prebuilds', 'darwin-arm64', 'spawn-helper'),
      path.join('/root/node-pty', 'build', 'Release', 'spawn-helper'),
    ]);
  });
});

describe('ensureSpawnHelperExecutable', () => {
  it('chmods only helpers that lack exec bits and reports the fixes', () => {
    const fs = fakeFs();
    const result = ensureSpawnHelperExecutable('/root/node-pty', fs);
    expect(result.errors).toEqual([]);
    expect(result.fixed).toHaveLength(3);
    expect(fs.chmodSync).toHaveBeenCalledTimes(3);
    expect(fs.chmodSync).toHaveBeenCalledWith(expect.any(String), 0o755);
  });

  it('skips already-executable helpers untouched', () => {
    const fs = fakeFs({ statSync: vi.fn(() => ({ mode: 0o755 })) });
    const result = ensureSpawnHelperExecutable('/root/node-pty', fs);
    expect(result.fixed).toEqual([]);
    expect(fs.chmodSync).not.toHaveBeenCalled();
  });

  it('collects chmod failures instead of throwing', () => {
    const fs = fakeFs({
      chmodSync: vi.fn(() => {
        throw new Error('read-only fs');
      }),
    });
    const result = ensureSpawnHelperExecutable('/root/node-pty', fs);
    expect(result.fixed).toEqual([]);
    expect(result.errors).toHaveLength(3);
    expect(result.errors[0]?.error).toBe('read-only fs');
  });
});

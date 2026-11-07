import { Win32AtomicBinarySwapAdapter } from '../../../../src/domain/updater/infrastructure/Win32AtomicBinarySwapAdapter';
import type * as fs from 'node:fs';

describe('Win32AtomicBinarySwapAdapter', () => {
  it('applies Rename-Before-Replace pattern: renames active binary to backup and copies new binary', async () => {
    const existingFiles = new Set(['C:\\app\\zavorth.exe', 'C:\\temp\\staged.exe']);
    const renames: Array<{ from: string; to: string }> = [];
    const copies: Array<{ from: string; to: string }> = [];

    const mockFs: Partial<typeof fs> = {
      existsSync: jest.fn((p: fs.PathLike) => existingFiles.has(String(p))),
      renameSync: jest.fn((from: fs.PathLike, to: fs.PathLike) => {
        renames.push({ from: String(from), to: String(to) });
        existingFiles.delete(String(from));
        existingFiles.add(String(to));
      }),
      copyFileSync: jest.fn((from: fs.PathLike, to: fs.PathLike) => {
        copies.push({ from: String(from), to: String(to) });
        existingFiles.add(String(to));
      }),
    };

    const adapter = new Win32AtomicBinarySwapAdapter({
      platform: 'win32',
      fsModule: mockFs as typeof fs,
    });

    const result = await adapter.swapBinary({
      currentBinaryPath: 'C:\\app\\zavorth.exe',
      stagedNewBinaryPath: 'C:\\temp\\staged.exe',
    });

    expect(result.success).toBe(true);
    expect(result.rolledBack).toBe(false);
    expect(result.previousBinaryBackupPath).toBeDefined();
    expect(renames.length).toBe(1);
    expect(renames[0].from).toBe('C:\\app\\zavorth.exe');
    expect(renames[0].to).toContain('zavorth.exe.bak_');
    expect(copies.length).toBe(1);
    expect(copies[0].from).toBe('C:\\temp\\staged.exe');
    expect(copies[0].to).toBe('C:\\app\\zavorth.exe');
  });

  it('restores previous binary when rollback is requested', async () => {
    const existingFiles = new Set(['C:\\app\\zavorth.exe', 'C:\\app\\zavorth.exe.bak_123']);
    const renames: Array<{ from: string; to: string }> = [];

    const mockFs: Partial<typeof fs> = {
      existsSync: jest.fn((p: fs.PathLike) => existingFiles.has(String(p))),
      renameSync: jest.fn((from: fs.PathLike, to: fs.PathLike) => {
        renames.push({ from: String(from), to: String(to) });
      }),
    };

    const adapter = new Win32AtomicBinarySwapAdapter({
      platform: 'win32',
      fsModule: mockFs as typeof fs,
    });

    const success = await adapter.rollback(
      'C:\\app\\zavorth.exe',
      'C:\\app\\zavorth.exe.bak_123',
    );

    expect(success).toBe(true);
    expect(renames.length).toBeGreaterThanOrEqual(1);
  });

  it('returns true when binary --version exits with code 0', async () => {
    const mockSpawnSync = jest.fn().mockReturnValue({
      status: 0,
      stdout: '2.1.0\n',
      stderr: '',
    });

    const mockFs: Partial<typeof fs> = {
      existsSync: jest.fn(() => true),
    };

    const adapter = new Win32AtomicBinarySwapAdapter({
      platform: 'win32',
      fsModule: mockFs as typeof fs,
      spawnSyncFn: mockSpawnSync,
    });

    const healthy = await adapter.verifyBinaryHealth('C:\\app\\zavorth.exe');
    expect(healthy).toBe(true);
    expect(mockSpawnSync).toHaveBeenCalledWith(
      'C:\\app\\zavorth.exe',
      ['--version'],
      expect.any(Object),
    );
  });

  it('returns false when binary health check crashes or fails with non-zero exit code', async () => {
    const mockSpawnSync = jest.fn().mockReturnValue({
      status: 1,
      stdout: '',
      stderr: 'Segmentation fault\n',
    });

    const mockFs: Partial<typeof fs> = {
      existsSync: jest.fn(() => true),
    };

    const adapter = new Win32AtomicBinarySwapAdapter({
      platform: 'win32',
      fsModule: mockFs as typeof fs,
      spawnSyncFn: mockSpawnSync,
    });

    const healthy = await adapter.verifyBinaryHealth('C:\\app\\zavorth.exe');
    expect(healthy).toBe(false);
  });
});

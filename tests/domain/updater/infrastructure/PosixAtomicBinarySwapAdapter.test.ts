import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PosixAtomicBinarySwapAdapter } from '../../../../src/domain/updater/infrastructure/PosixAtomicBinarySwapAdapter';

describe('PosixAtomicBinarySwapAdapter', () => {
  let tempDir: string;
  let currentBinary: string;
  let stagedBinary: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-posix-swap-test-'));
    currentBinary = path.join(tempDir, 'zavorth');
    stagedBinary = path.join(tempDir, 'zavorth.new');

    fs.writeFileSync(currentBinary, 'echo "v1.0.0"', { mode: 0o755 });
    fs.writeFileSync(stagedBinary, 'echo "v2.0.0"', { mode: 0o755 });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('fails cleanly when staged new binary does not exist', async () => {
    const adapter = new PosixAtomicBinarySwapAdapter({ platform: 'linux' });
    const result = await adapter.swapBinary({
      currentBinaryPath: currentBinary,
      stagedNewBinaryPath: path.join(tempDir, 'non-existent'),
    });

    expect(result.success).toBe(false);
    expect(result.rolledBack).toBe(false);
    expect(result.error).toContain('Staged new binary not found');
  });

  it('swaps binary atomically and cleans backup when health check passes', async () => {
    const mockSpawnSync = jest.fn().mockReturnValue({
      status: 0,
      stdout: 'zavorth version 2.0.0',
      stderr: '',
    });

    const adapter = new PosixAtomicBinarySwapAdapter({
      platform: 'darwin',
      spawnSyncFn: mockSpawnSync as unknown as PosixAtomicBinarySwapAdapter['spawnSyncFn'],
    });

    const result = await adapter.swapBinary({
      currentBinaryPath: currentBinary,
      stagedNewBinaryPath: stagedBinary,
    });

    expect(result.success).toBe(true);
    expect(result.rolledBack).toBe(false);
    expect(fs.readFileSync(currentBinary, 'utf8')).toBe('echo "v2.0.0"');
    expect(fs.existsSync(stagedBinary)).toBe(false);
  });

  it('rolls back automatically if post-flight health verification fails', async () => {
    const mockSpawnSync = jest.fn().mockReturnValue({
      status: 1,
      stdout: '',
      stderr: 'Segmentation fault (core dumped)',
    });

    const adapter = new PosixAtomicBinarySwapAdapter({
      platform: 'linux',
      spawnSyncFn: mockSpawnSync as unknown as PosixAtomicBinarySwapAdapter['spawnSyncFn'],
    });

    const result = await adapter.swapBinary({
      currentBinaryPath: currentBinary,
      stagedNewBinaryPath: stagedBinary,
    });

    expect(result.success).toBe(false);
    expect(result.rolledBack).toBe(true);
    expect(result.error).toContain('Post-flight health verification failed');
    // Active binary must be restored to v1.0.0
    expect(fs.readFileSync(currentBinary, 'utf8')).toBe('echo "v1.0.0"');
  });

  it('performs manual rollback correctly via rollback method', async () => {
    const adapter = new PosixAtomicBinarySwapAdapter({ platform: 'linux' });
    const backupPath = `${currentBinary}.manual_bak`;
    fs.writeFileSync(backupPath, 'echo "backup version"');

    const rollbackSuccess = await adapter.rollback(currentBinary, backupPath);

    expect(rollbackSuccess).toBe(true);
    expect(fs.readFileSync(currentBinary, 'utf8')).toBe('echo "backup version"');
  });
});

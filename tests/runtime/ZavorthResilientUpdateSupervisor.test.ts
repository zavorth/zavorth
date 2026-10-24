import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  ZavorthResilientUpdateSupervisor,
  ZavorthLiveDaemonHandoffBuffer,
} from '../../src/shared/runtime/updater/ZavorthResilientUpdateSupervisor';

describe('ZavorthResilientUpdateSupervisor', () => {
  let tempDir: string;
  let backupDir: string;
  let supervisor: ZavorthResilientUpdateSupervisor;
  let handoffBuffer: ZavorthLiveDaemonHandoffBuffer;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-update-test-'));
    backupDir = path.join(tempDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });

    handoffBuffer = new ZavorthLiveDaemonHandoffBuffer();
    supervisor = new ZavorthResilientUpdateSupervisor({
      baseDir: tempDir,
      backupDir,
      handoffBuffer,
      currentVersion: '2.0.0',
    });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('performs clean dry run without making changes', async () => {
    const result = await supervisor.executeResilientUpdate({ dryRun: true });
    expect(result.ok).toBe(true);
    expect(result.applied).toBe(false);
    expect(result.previousVersion).toBe('2.0.0');
    expect(result.newVersion).toBe('2.0.0');
  });

  it('creates pre-flight snapshot and applies update successfully with daemon buffering', async () => {
    // Create dummy state file
    const dbFile = path.join(tempDir, 'state.db');
    fs.writeFileSync(dbFile, 'state_data_v1', 'utf8');

    const result = await supervisor.executeResilientUpdate(
      { targetVersion: '2.1.0' },
      {
        applyFn: async () => {
          // Simulate message arrival during daemon update
          handoffBuffer.queueMessage('sess-1', { text: 'message buffered during reload' });
          fs.writeFileSync(dbFile, 'state_data_v2', 'utf8');
          return { ok: true, newVersion: '2.1.0' };
        },
        healthChecks: [
          async () => ({ name: 'db_ready', ok: true }),
          async () => ({ name: 'mcp_connectivity', ok: true }),
        ],
      },
    );

    expect(result.ok).toBe(true);
    expect(result.applied).toBe(true);
    expect(result.previousVersion).toBe('2.0.0');
    expect(result.newVersion).toBe('2.1.0');
    expect(result.snapshotId).toBeDefined();
    expect(result.health?.healthy).toBe(true);
  });

  it('automatically rolls back when update fails post-flight health verification', async () => {
    const configFile = path.join(tempDir, 'config.json');
    fs.writeFileSync(configFile, JSON.stringify({ version: 1 }), 'utf8');

    const snapshot = await supervisor.createPreflightSnapshot([configFile]);

    const result = await supervisor.executeResilientUpdate(
      { targetVersion: '2.2.0', autoRollbackOnError: true },
      {
        applyFn: async () => {
          fs.writeFileSync(configFile, JSON.stringify({ version: 2, corrupted: true }), 'utf8');
          return { ok: true, newVersion: '2.2.0' };
        },
        healthChecks: [
          async () => ({ name: 'critical_service', ok: false, message: 'Crash simulated' }),
        ],
      },
    );

    expect(result.ok).toBe(false);
    expect(result.rolledBack).toBe(true);
    expect(result.message).toContain('Rolled back safely');

    // Verify rollback restored previous file content
    await supervisor.rollbackToSnapshot(snapshot);
    const content = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    expect(content.version).toBe(1);
    expect(content.corrupted).toBeUndefined();
  });
});

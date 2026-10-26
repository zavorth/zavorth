import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { SafeUpgradeService } from '../../../../src/domain/workspace/maintenance/SafeUpgradeService.js';

describe('SafeUpgradeService', () => {
  let tempDir: string;
  let service: SafeUpgradeService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-upgrade-test-'));
    service = new SafeUpgradeService({ storageDir: tempDir, currentVersion: '2.0.0' });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('performs pre-flight rehearsal without applying changes', () => {
    const rehearsal = service.rehearse({ targetVersion: '2.1.0' });
    expect(rehearsal.ready).toBe(true);
    expect(rehearsal.currentVersion).toBe('2.0.0');
    expect(rehearsal.targetVersion).toBe('2.1.0');
    expect(rehearsal.checks.gitClean).toBe(true);
  });

  it('creates atomic pre-upgrade snapshot and applies successful upgrade', async () => {
    // Create a mock state file
    const sampleConfigFile = path.join(tempDir, 'active-config.json');
    fs.writeFileSync(sampleConfigFile, JSON.stringify({ version: '2.0.0' }), 'utf8');

    let applied = false;
    const result = await service.executeUpgrade({
      targetVersion: '2.1.0',
      applyFn: async () => {
        applied = true;
        fs.writeFileSync(sampleConfigFile, JSON.stringify({ version: '2.1.0' }), 'utf8');
      },
      healthProbeFn: async () => true,
    });

    expect(result.success).toBe(true);
    expect(result.phase).toBe('completed');
    expect(result.rolledBack).toBe(false);
    expect(result.snapshotId).toBeDefined();
    expect(applied).toBe(true);

    const snapshots = service.listSnapshots();
    expect(snapshots.length).toBe(1);
  });

  it('triggers surgical rollback when health probe fails', async () => {
    const sampleConfigFile = path.join(tempDir, 'state.txt');
    fs.writeFileSync(sampleConfigFile, 'v2.0.0 original content', 'utf8');

    // Create snapshot explicitly tracking sampleConfigFile
    const snap = service.createSnapshot([sampleConfigFile]);

    const result = await service.executeUpgrade({
      targetVersion: '2.1.0',
      applyFn: async () => {
        // Corrupt content during apply
        fs.writeFileSync(sampleConfigFile, 'corrupted v2.1.0 content', 'utf8');
      },
      // Failing health probe
      healthProbeFn: async () => {
        throw new Error('Database connection probe failed after upgrade.');
      },
    });

    expect(result.success).toBe(false);
    expect(result.phase).toBe('rollback');
    expect(result.rolledBack).toBe(true);
    expect(result.error).toContain('Health verification failed');

    // Verify rollback restored original state
    await service.rollbackToSnapshot(snap.id);
    const restoredContent = fs.readFileSync(sampleConfigFile, 'utf8');
    expect(restoredContent).toBe('v2.0.0 original content');
  });
});

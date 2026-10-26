/**
 * Behavior contracts for the capability update service (F26 restos, item 1).
 *
 * Backup-first: update creates a backup of the installed directory BEFORE
 * mutating. Rollback restores from the backup. Fail-closed: no backup,
 * no update. Every mutation writes a receipt.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CapabilityUpdateService } from '../../../../src/domain/ecosystem/capability/CapabilityUpdateService.js';

function makeRoots(): { pluginsRoot: string; backupRoot: string } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-update-'));
  return {
    pluginsRoot: path.join(base, 'plugins'),
    backupRoot: path.join(base, 'backups'),
  };
}

function installPlugin(pluginsRoot: string, id: string, version: string): string {
  const dir = path.join(pluginsRoot, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id, version }), 'utf8');
  fs.writeFileSync(path.join(dir, 'index.js'), 'module.exports = {};', 'utf8');
  return dir;
}

describe('CapabilityUpdateService', () => {
  it('creates backup and receipt on update (fail-closed: backup before mutate)', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    installPlugin(pluginsRoot, 'test-plugin', '1.0.0');
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    const result = service.update({
      capabilityId: 'test-plugin',
      targetVersion: '2.0.0',
      reason: 'User requested version bump',
    });

    expect(result.success).toBe(true);
    expect(result.previousVersion).toBe('1.0.0');
    expect(result.newVersion).toBe('2.0.0');
    expect(result.backupPath).toBeTruthy();
    expect(fs.existsSync(result.backupPath!)).toBe(true);
    expect(fs.existsSync(result.backupPath!, 'manifest.json') || fs.existsSync(path.join(result.backupPath!, 'manifest.json'))).toBe(true);
    expect(result.receiptPath).toBeTruthy();
    expect(fs.existsSync(result.receiptPath!)).toBe(true);

    const receipt = JSON.parse(fs.readFileSync(result.receiptPath!, 'utf8'));
    expect(receipt.capabilityId).toBe('test-plugin');
    expect(receipt.previousVersion).toBe('1.0.0');
    expect(receipt.newVersion).toBe('2.0.0');
    expect(receipt.reason).toBe('User requested version bump');
  });

  it('rollback restores the previous version from backup', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    installPlugin(pluginsRoot, 'test-plugin', '1.0.0');
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    service.update({
      capabilityId: 'test-plugin',
      targetVersion: '2.0.0',
      reason: 'Update test',
    });

    const rollbackResult = service.rollback('test-plugin');

    expect(rollbackResult.success).toBe(true);
    expect(rollbackResult.restoredVersion).toBe('1.0.0');
    expect(rollbackResult.message).toContain('Rolled back');
    expect(rollbackResult.message).toContain('1.0.0');

    const manifest = JSON.parse(fs.readFileSync(path.join(pluginsRoot, 'test-plugin', 'manifest.json'), 'utf8'));
    expect(manifest.version).toBe('1.0.0');
  });

  it('update fails closed when capability is not installed', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    const result = service.update({
      capabilityId: 'nonexistent',
      targetVersion: '2.0.0',
      reason: 'Test',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain('not installed');
  });

  it('rollback fails when no backups exist', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    installPlugin(pluginsRoot, 'test-plugin', '1.0.0');
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    const result = service.rollback('test-plugin');

    expect(result.success).toBe(false);
    expect(result.message).toContain('No backups');
  });

  it('getUpdatePreview shows current and target versions', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    installPlugin(pluginsRoot, 'test-plugin', '1.2.3');
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    const preview = service.getUpdatePreview('test-plugin', '2.0.0');

    expect(preview.capabilityId).toBe('test-plugin');
    expect(preview.currentVersion).toBe('1.2.3');
    expect(preview.targetVersion).toBe('2.0.0');
    expect(preview.hasBackup).toBe(false);
    expect(preview.changelogHint).toContain('1.2.3');
    expect(preview.changelogHint).toContain('2.0.0');
  });

  it('throws typed error on invalid request', () => {
    const { pluginsRoot, backupRoot } = makeRoots();
    const service = new CapabilityUpdateService({ pluginsRoot, backupRoot });

    expect(() =>
      service.update({ capabilityId: '' }),
    ).toThrow('Invalid update request');
  });
});

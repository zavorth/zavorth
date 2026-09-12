import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { EnvironmentDiscoveryService } from '../../../src/services/onboarding/EnvironmentDiscoveryService.js';

describe('EnvironmentDiscoveryService', () => {
  let tempDir: string;
  let vaultPath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onboarding-test-'));
    vaultPath = path.join(tempDir, 'vault.enc');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('discovers environment, runtimes, and vault state', async () => {
    // Create an ephemeral vault file
    fs.writeFileSync(vaultPath, 'dummy-vault-data', 'utf8');

    const service = new EnvironmentDiscoveryService({
      vaultPath,
      ollamaUrl: 'http://127.0.0.1:99999', // Closed port for offline test
    });

    const report = await service.discover();

    expect(report.overallScore).toBeGreaterThanOrEqual(20);
    expect(report.system.platform).toBe(process.platform);
    expect(report.system.nodeVersion).toBe(process.version);
    expect(report.runtimes.some((r) => r.id === 'node')).toBe(true);
    expect(report.vault.exists).toBe(true);
    expect(report.vault.path).toBe(vaultPath);
  });
});

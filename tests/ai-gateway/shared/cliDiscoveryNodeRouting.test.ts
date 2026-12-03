import fs from 'fs';
import os from 'os';
import path from 'path';
import { NodeHostCapabilityService } from '../../../src/domain/ecosystem/application/NodeHostCapabilityService.js';
import { recordIntegrityPin } from '../../../src/ai-gateway/shared/services/cli-runtime/cliIntegrity.js';

const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p6-routing-'));
process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryOverrideDir, 'cli-tools.json');

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

describe('P6 node-host routing for cli.discover and cli.execute', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  function trackDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  it('lists cli.discover and cli.execute as supported capabilities', () => {
    const service = new NodeHostCapabilityService({ platform: 'linux' });
    expect(service.listSupportedCapabilityIds()).toEqual(
      expect.arrayContaining(['cli.discover', 'cli.execute']),
    );
  });

  it('routes cli.discover assignments to the federated handler', async () => {
    const service = new NodeHostCapabilityService({ platform: 'linux' });
    const result = await service.executeAssignment({
      id: 'invoke-cli-discover',
      capabilityId: 'cli.discover',
      action: 'search',
      payload: {
        utterance: 'definitely-not-a-real-cli-xyz',
        variants: ['definitely-not-a-real-cli-xyz'],
        budgetMs: 8000,
        timeoutMs: 3000,
      },
    });
    expect(result.invocationId).toBe('invoke-cli-discover');
    expect(result.ok).toBe(true);
    expect(result.data).toEqual(
      expect.objectContaining({
        platform: expect.any(String),
        candidates: expect.any(Array),
      }),
    );
  }, 30000);

  it('rejects cli.discover without search input', async () => {
    const service = new NodeHostCapabilityService({ platform: 'linux' });
    const result = await service.executeAssignment({
      id: 'invoke-cli-discover-empty',
      capabilityId: 'cli.discover',
      action: 'search',
      payload: {},
    });
    expect(result.ok).toBe(false);
  });

  it('routes cli.execute through pin verification before spawning', async () => {
    const dir = trackDir('zavorth-node-exec-');
    const binary = process.platform === 'win32'
      ? path.join(dir, 'nodeexec.cmd')
      : path.join(dir, 'nodeexec');
    fs.writeFileSync(
      binary,
      process.platform === 'win32' ? '@echo off\r\necho NODE_EXEC_OK\r\n' : '#!/bin/sh\necho NODE_EXEC_OK\n',
      'utf8',
    );
    if (process.platform !== 'win32') {
      fs.chmodSync(binary, 0o755);
    }
    const pin = recordIntegrityPin('p6-node-exec', binary);
    expect(pin?.sha256).toBeTruthy();

    const service = new NodeHostCapabilityService({ platform: 'linux' });
    const refused = await service.executeAssignment({
      id: 'invoke-cli-exec-nopin',
      capabilityId: 'cli.execute',
      action: 'exec',
      payload: { toolId: 'p6-ghost-exec', expectedSha256: null, args: [] },
    });
    expect(refused.ok).toBe(false);

    const executed = await service.executeAssignment({
      id: 'invoke-cli-exec-ok',
      capabilityId: 'cli.execute',
      action: 'exec',
      payload: { toolId: 'p6-node-exec', expectedSha256: pin?.sha256 || null, args: [] },
    });
    expect(executed.ok).toBe(true);
    expect(executed.stdout).toContain('NODE_EXEC_OK');
    expect(executed.data).toEqual(expect.objectContaining({ reason: null }));
  }, 30000);
});

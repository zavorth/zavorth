import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SpawnSyncReturns } from 'node:child_process';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

describe('ZavorthExternalAgentGatewayService per-profile env forwarding', () => {
  let tmpDir: string;
  let registryFile: string;
  let capturedEnvs: Array<NodeJS.ProcessEnv | undefined>;
  const openServices: ZavorthExternalAgentGatewayService[] = [];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gw-env-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
    capturedEnvs = [];
    // Force the synchronous spawn path: the async path spawns real processes.
    process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = '0';
  });

  afterEach(() => {
    for (const service of openServices.splice(0)) {
      service.close();
    }
    delete process.env.ZAVORTH_TEST_FWD_KEY;
    delete process.env.ZAVORTH_TEST_NO_FWD_KEY;
    delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeService(): ZavorthExternalAgentGatewayService {
    const service = new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      spawnSync: ((command: string, args: readonly string[], options?: Record<string, unknown>) => {
        capturedEnvs.push((options as { env?: NodeJS.ProcessEnv } | undefined)?.env);
        return {
          status: 0, stdout: 'agent answer', stderr: '', pid: 1, signal: null, output: [], spawnargs: [],
        } as SpawnSyncReturns<string>;
      }) as unknown as typeof import('node:child_process').spawnSync,
    });
    openServices.push(service);
    return service;
  }

  it('forwards only allowlisted host vars and nothing else', async () => {
    process.env.ZAVORTH_TEST_FWD_KEY = 'forward-me';
    process.env.ZAVORTH_TEST_NO_FWD_KEY = 'stay-back';
    const service = makeService();
    service.registerProfile({
      id: 'envagent',
      label: 'Env Agent',
      adapter: 'cli',
      command: process.execPath,
      args: ['agent.js'],
      approvalGranted: true,
      enableLive: true,
      envAllowlist: ['ZAVORTH_TEST_FWD_KEY', 'not a valid name!!', ''],
    });

    const receipt = await service.invoke({ profileId: 'envagent', prompt: 'hi', approvalGranted: true, timeoutMs: 10_000 });

    expect(receipt.status).toBe('completed');
    expect(capturedEnvs.length).toBeGreaterThan(0);
    const env = capturedEnvs[capturedEnvs.length - 1] || {};
    expect(env.ZAVORTH_TEST_FWD_KEY).toBe('forward-me');
    expect(env.ZAVORTH_TEST_NO_FWD_KEY).toBeUndefined();
    expect(receipt.profile.safety.secretsPassedThroughEnv).toBe(true);
  });

  it('keeps a sterile env when no allowlist is declared', async () => {
    process.env.ZAVORTH_TEST_FWD_KEY = 'forward-me';
    const service = makeService();
    service.registerProfile({
      id: 'sterileagent',
      label: 'Sterile Agent',
      adapter: 'cli',
      command: process.execPath,
      args: ['agent.js'],
      approvalGranted: true,
      enableLive: true,
    });

    await service.invoke({ profileId: 'sterileagent', prompt: 'hi', approvalGranted: true, timeoutMs: 10_000 });

    const env = capturedEnvs[capturedEnvs.length - 1] || {};
    expect(env.ZAVORTH_TEST_FWD_KEY).toBeUndefined();
  });
});

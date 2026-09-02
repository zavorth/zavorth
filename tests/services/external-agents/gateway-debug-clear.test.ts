import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SpawnSyncReturns } from 'node:child_process';
import { ZavorthExternalAgentGatewayService } from '../../../src/services/ZavorthExternalAgentGatewayService.js';

describe('debug clear-on-failure', () => {
  it('shows what happens on the failing invoke', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-debug3-'));
    let call = 0;
    const service = new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile: path.join(tmpDir, 'reg.json'),
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      spawnSync: ((_command: string, _args: readonly string[]) => {
        call += 1;
        console.log('spawnSync call', call);
        if (call === 1) {
          return { status: 0, stdout: 'ok', stderr: '', pid: 1, signal: null, output: [], spawnargs: [] } as unknown as SpawnSyncReturns<string>;
        }
        return { status: 1, stdout: '', stderr: 'transport died', pid: 1, signal: 'SIGTERM', output: [], spawnargs: [] } as unknown as SpawnSyncReturns<string>;
      }) as unknown as typeof import('node:child_process').spawnSync,
    });
    service.registerProfile({
      id: 'resumable',
      label: 'Resumable',
      adapter: 'cli',
      command: process.execPath,
      args: ['agent.js'],
      sessionResume: { mode: 'flag', flagTemplate: '--session {sessionId}' },
      approvalGranted: true,
      enableLive: true,
    });
    const r1 = await service.invoke({ profileId: 'resumable', prompt: 'one', approvalGranted: true, timeoutMs: 10_000 });
    console.log('r1 status:', r1.status, 'failed:', r1.execution.transportFailed);
    const bindingFile = path.join(tmpDir, 'data', 'runtime', 'external-agent-sessions', 'resumable.json');
    console.log('binding exists after success:', fs.existsSync(bindingFile));

    const r2 = await service.invoke({ profileId: 'resumable', prompt: 'two', approvalGranted: true, timeoutMs: 10_000 });
    console.log('r2 status:', r2.status, 'failed:', r2.execution.transportFailed);
    console.log('binding exists after failure:', fs.existsSync(bindingFile));
    expect(true).toBe(true);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30_000);
});

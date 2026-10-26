import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  handleRemoteExecRequest,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryRemoteExec.js';
import {
  CLI_EXEC_ACTION,
  CLI_EXEC_CAPABILITY_ID,
  MeshDiscoveryTransport,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js';
import {
  recordIntegrityPin,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliIntegrity.js';
import {
  auditIntegrity,
  startIntegrityWatch,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliIntegrityWatch.js';
import {
  auditIntegrity,
  startIntegrityWatch,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliIntegrityWatch.js';
import { ZavorthCliToolsTool } from '../../../src/domain/ecosystem/tools/ZavorthCliToolsTool.js';

const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p6-registry-'));
process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryOverrideDir, 'cli-tools.json');

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

function makeBinary(content = 'stable-bytes'): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p6-bin-'));
  const file = path.join(dir, 'remotetool.cmd');
  fs.writeFileSync(file, content, 'utf8');
  return { dir, file };
}

describe('P6.1 node-side remote execution', () => {
  it('refuses without a pin and never spawns', async () => {
    let spawns = 0;
    const result = await handleRemoteExecRequest(
      { toolId: 'p6-ghost', expectedSha256: null, args: ['--version'] },
      { execute: async () => { spawns += 1; return { ok: true, code: 0, stdout: 'x', stderr: '', timedOut: false, error: null }; } },
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('pin-missing');
    expect(spawns).toBe(0);
  });

  it('refuses on expected-hash mismatch without spawning', async () => {
    const { dir, file } = makeBinary();
    try {
      const pin = recordIntegrityPin('p6-mismatch', file);
      expect(pin).not.toBeNull();
      let spawns = 0;
      const result = await handleRemoteExecRequest(
        { toolId: 'p6-mismatch', expectedSha256: 'deadbeef', args: [] },
        { execute: async () => { spawns += 1; return { ok: true, code: 0, stdout: 'x', stderr: '', timedOut: false, error: null }; } },
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('pin-mismatch');
      expect(spawns).toBe(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('executes on pin match and truncates oversized output', async () => {
    const { dir, file } = makeBinary();
    try {
      const pin = recordIntegrityPin('p6-runner', file);
      const big = 'x'.repeat(100000);
      const result = await handleRemoteExecRequest(
        { toolId: 'p6-runner', expectedSha256: pin?.sha256 || null, args: ['--version'] },
        { execute: async () => ({ ok: true, code: 0, stdout: big, stderr: '', timedOut: false, error: null }) },
      );
      expect(result.ok).toBe(true);
      expect(result.truncated).toBe(true);
      expect(result.stdout.length).toBeLessThanOrEqual(64 * 1024);
      expect(result.reason).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects malformed argument lists', async () => {
    const { dir, file } = makeBinary();
    try {
      recordIntegrityPin('p6-args', file);
      const execute = async () => ({ ok: true, code: 0, stdout: '', stderr: '', timedOut: false, error: null });
      for (const bad of [
        { toolId: 'p6-args', expectedSha256: null, args: ['ok', 42] },
        { toolId: 'p6-args', expectedSha256: null, args: new Array(65).fill('x') },
        { toolId: 'p6-args', expectedSha256: null, args: ['bad\0byte'] },
        { toolId: 'p6-args', expectedSha256: null, args: ['x'.repeat(5000)] },
      ]) {
        const result = await handleRemoteExecRequest(bad as never, { execute });
        expect(result.reason).toBe('invalid-args');
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports drift when bytes change under execution and leaks nothing', async () => {
    const { dir, file } = makeBinary('before');
    try {
      recordIntegrityPin('p6-drift', file);
      const result = await handleRemoteExecRequest(
        { toolId: 'p6-drift', expectedSha256: null, args: [] },
        {
          execute: async () => {
            fs.writeFileSync(file, 'tampered-during-exec', 'utf8');
            return { ok: true, code: 0, stdout: 'secret-output', stderr: '', timedOut: false, error: null };
          },
        },
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('drift-during-exec');
      expect(result.stdout).toBe('');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('clamps timeouts to a sane window', async () => {
    const { dir, file } = makeBinary();
    try {
      recordIntegrityPin('p6-clamp', file);
      let seen = 0;
      await handleRemoteExecRequest(
        { toolId: 'p6-clamp', expectedSha256: null, args: [], timeoutMs: 99999999 },
        { execute: async (_path, _args, timeout) => { seen = timeout; return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false, error: null }; } },
      );
      expect(seen).toBeLessThanOrEqual(300000);
      await handleRemoteExecRequest(
        { toolId: 'p6-clamp', expectedSha256: null, args: [], timeoutMs: 0 },
        { execute: async (_path, _args, timeout) => { seen = timeout; return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false, error: null }; } },
      );
      expect(seen).toBeGreaterThanOrEqual(1000);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('P6.1 mesh transport remote exec', () => {
  it('uses the cli.execute capability and returns node output', async () => {
    const seen: Array<{ capabilityId: string; action: string }> = [];
    const transport = new MeshDiscoveryTransport({
      registry: { listNodes: () => [] },
      invoker: {
        invoke: (request) => {
          seen.push({ capabilityId: request.capabilityId, action: request.action });
          return { ok: true, status: 'queued', invocationId: 'exec-1' };
        },
        listRecent: () => [{
          id: 'exec-1',
          status: 'completed',
          output: { data: { ok: true, stdout: 'hello-from-node', exitCode: 0 } },
        }],
      },
      pollIntervalMs: 20,
    });
    const result = await transport.requestRemoteExec('n-1', { toolId: 't', expectedSha256: 'abc', args: ['--version'] }, 5000);
    expect(seen).toEqual([{ capabilityId: CLI_EXEC_CAPABILITY_ID, action: CLI_EXEC_ACTION }]);
    expect(CLI_EXEC_CAPABILITY_ID).toBe('cli.execute');
    expect(result.ok).toBe(true);
    expect((result.result as Record<string, unknown>)?.stdout).toBe('hello-from-node');
  });

  it('surfaces invoke rejection and timeouts', async () => {
    const rejecting = new MeshDiscoveryTransport({
      invoker: {
        invoke: () => ({ ok: false, status: 'blocked', reason: 'not-approved' }),
        listRecent: () => [],
      },
      pollIntervalMs: 20,
    });
    const refused = await rejecting.requestRemoteExec('n-1', { toolId: 't', expectedSha256: null, args: [] }, 3000);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe('not-approved');

    const silent = new MeshDiscoveryTransport({
      invoker: {
        invoke: () => ({ ok: true, status: 'queued', invocationId: 'inv-never' }),
        listRecent: () => [],
      },
      pollIntervalMs: 20,
    });
    const timedOut = await silent.requestRemoteExec('n-1', { toolId: 't', expectedSha256: null, args: [] }, 1200);
    expect(timedOut.ok).toBe(false);
    expect(timedOut.reason).toBe('remote-timeout');
  }, 15000);
});

describe('P6.1 tool exec-remote validation', () => {
  it('requires toolId and nodeId without touching the mesh', async () => {
    const tool = new ZavorthCliToolsTool();
    const missingTool = JSON.parse(await tool.execute({ action: 'exec-remote', nodeId: 'n-1' }));
    expect(missingTool.status).toBe('error');
    const missingNode = JSON.parse(await tool.execute({ action: 'exec-remote', toolId: 't' }));
    expect(missingNode.status).toBe('error');
    expect(missingNode.message).toContain('nodeId');
  });
});

describe('P6.2 integrity audit and watch', () => {
  it('audits every pin with honest counts', () => {
    const keep = makeBinary('keep-stable');
    const drift = makeBinary('drift-me');
    const gone = makeBinary('delete-me');
    try {
      recordIntegrityPin('p6-audit-ok', keep.file);
      recordIntegrityPin('p6-audit-drift', drift.file);
      recordIntegrityPin('p6-audit-gone', gone.file);
      fs.appendFileSync(drift.file, '-changed');
      fs.rmSync(gone.file);
      const tool = new ZavorthCliToolsTool();
      return tool.execute({ action: 'audit' }).then((raw) => {
        const summary = JSON.parse(raw);
        expect(summary.status).toBe('attention');
        const byId = Object.fromEntries(summary.entries.map((entry: { toolId: string; status: string }) => [entry.toolId, entry.status]));
        expect(byId['p6-audit-ok']).toBe('ok');
        expect(byId['p6-audit-drift']).toBe('changed');
        expect(byId['p6-audit-gone']).toBe('unreadable');
        expect(summary.total).toBeGreaterThanOrEqual(3);
      });
    } finally {
      fs.rmSync(keep.dir, { recursive: true, force: true });
      fs.rmSync(drift.dir, { recursive: true, force: true });
      fs.rmSync(gone.dir, { recursive: true, force: true });
    }
  });

  it('auditIntegrity is a pure function over the sidecar', () => {
    const summary = auditIntegrity();
    expect(summary.total).toBeGreaterThanOrEqual(0);
    expect(summary.ok + summary.changed + summary.unreadable).toBe(summary.total);
    expect(typeof summary.checkedAt).toBe('string');
  });

  it('watcher fires once per drift and stops on demand', async () => {
    const target = makeBinary('watch-stable');
    const seen: string[] = [];
    try {
      recordIntegrityPin('p6-watch', target.file);
      const handle = startIntegrityWatch({
        intervalMs: 1000,
        onDrift: (entries) => {
          for (const entry of entries) seen.push(`${entry.toolId}:${entry.status}`);
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 1300));
      expect(handle.checks).toBeGreaterThanOrEqual(1);
      fs.appendFileSync(target.file, '-drifted');
      await new Promise((resolve) => setTimeout(resolve, 1300));
      handle.stop();
      const callsAfterStop = seen.length;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      expect(seen).toContain('p6-watch:changed');
      expect(seen.length).toBe(callsAfterStop);
      expect(seen.filter((entry) => entry === 'p6-watch:changed')).toHaveLength(1);
    } finally {
      fs.rmSync(target.dir, { recursive: true, force: true });
    }
  }, 20000);
});

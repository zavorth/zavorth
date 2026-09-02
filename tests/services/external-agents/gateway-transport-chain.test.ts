import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthExternalAgentGatewayService } from '../../../src/services/ZavorthExternalAgentGatewayService.js';

describe('ZavorthExternalAgentGatewayService transport chain persistence', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gateway-chain-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeService(): ZavorthExternalAgentGatewayService {
    return new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
    });
  }

  it('persists a transport chain provided at registration', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'chained-agent',
      label: 'Chained Agent',
      adapter: 'acp',
      command: 'sample-agent-cli',
      args: ['acp'],
      transports: [
        { kind: 'acp', command: 'sample-agent-cli', args: ['acp'], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '2026-08-31T00:00:00.000Z', latencyMs: 30, error: null } },
        { kind: 'cli', command: 'sample-agent-cli', args: [], endpoint: null, promptMode: 'arg', lastProbe: { ok: true, status: 'ok', at: '2026-08-31T00:00:00.000Z', latencyMs: 5, error: null } },
      ],
      approvalGranted: true,
      enableLive: true,
    });

    const snapshot = service.buildRegistrySnapshot();
    expect(snapshot.summary.withTransportChain).toBe(1);
    const profile = snapshot.profiles.find((p) => p.id === 'chained-agent');
    expect(profile?.transports?.map((t) => t.kind)).toEqual(['acp', 'cli']);

    const persisted = JSON.parse(fs.readFileSync(registryFile, 'utf8')) as { profiles: Array<{ transports?: Array<{ kind: string }> }> };
    expect(persisted.profiles[0].transports?.map((t) => t.kind)).toEqual(['acp', 'cli']);
  });

  it('derives a one-element legacy chain when registration omits transports', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'legacy-agent',
      label: 'Legacy Agent',
      adapter: 'cli',
      command: 'legacy-agent-cli',
      args: ['run'],
      approvalGranted: true,
    });

    const snapshot = service.buildRegistrySnapshot();
    expect(snapshot.summary.withTransportChain).toBe(0);
    const profile = snapshot.profiles.find((p) => p.id === 'legacy-agent');
    expect(profile?.transports?.map((t) => t.kind)).toEqual(['cli']);
    expect(profile?.transports?.[0].command).toBe('legacy-agent-cli');
  });

  it('re-derives the fallback chain on load when the persisted file lacks transports', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'legacy-agent',
      label: 'Legacy Agent',
      adapter: 'http',
      endpoint: 'http://127.0.0.1:9000/agent',
      approvalGranted: true,
    });

    // Simulate an old registry file written before transports existed.
    const raw = JSON.parse(fs.readFileSync(registryFile, 'utf8')) as { profiles: Array<Record<string, unknown>> };
    for (const profile of raw.profiles) {
      delete profile.transports;
    }
    fs.writeFileSync(registryFile, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');

    const reloaded = makeService();
    const snapshot = reloaded.buildRegistrySnapshot();
    const profile = snapshot.profiles.find((p) => p.id === 'legacy-agent');
    expect(profile?.transports?.map((t) => t.kind)).toEqual(['http']);
    expect(profile?.transports?.[0].endpoint).toBe('http://127.0.0.1:9000/agent');
  });

  it('drops invalid transport kinds from persisted chains instead of trusting them', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'chained-agent',
      label: 'Chained Agent',
      adapter: 'cli',
      command: 'sample-agent-cli',
      transports: [
        { kind: 'grpc' as unknown as 'acp', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
        { kind: 'cli', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
      ],
      approvalGranted: true,
    });

    const snapshot = service.buildRegistrySnapshot();
    const profile = snapshot.profiles.find((p) => p.id === 'chained-agent');
    expect(profile?.transports?.map((t) => t.kind)).toEqual(['cli']);
  });

  it('renders the chain in the registry text output', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'chained-agent',
      label: 'Chained Agent',
      adapter: 'acp',
      command: 'sample-agent-cli',
      transports: [
        { kind: 'acp', command: 'sample-agent-cli', args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
        { kind: 'cli', command: 'sample-agent-cli', args: [], endpoint: null, promptMode: 'arg', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
      ],
      approvalGranted: true,
    });
    const snapshot = service.buildRegistrySnapshot();
    const text = service.renderRegistryText(snapshot);
    expect(text).toContain('chain=acp>cli');
  });
});

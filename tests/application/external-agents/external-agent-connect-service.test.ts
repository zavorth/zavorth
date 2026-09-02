import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExternalAgentConnectService } from '../../../src/application/external-agents/ExternalAgentConnectService.js';
import { TransportProbeService } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbe } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbeDetail, TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function probeOf(kind: TransportProbeDetail['kind'], status: TransportProbeDetail['status']): TransportProbe {
  return {
    kind,
    probe: async (request: TransportProbeRequest) => ({
      kind: request.kind,
      status,
      at: '2026-08-31T00:00:00.000Z',
      latencyMs: 12,
      error: status === 'ok' ? null : `${status}`,
      metadata: {},
    }),
  };
}

describe('ExternalAgentConnectService', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-connect-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeService(probes: Partial<Record<'acp' | 'mcp' | 'http' | 'cli', TransportProbe>>) {
    return new ExternalAgentConnectService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      probeService: new TransportProbeService({ probes }),
    });
  }

  it('requires consent before any probe spawn (fail closed)', async () => {
    const service = makeService({ cli: probeOf('cli', 'ok') });
    const result = await service.connect({
      id: 'agent',
      command: process.execPath,
      consent: false,
      approvalGranted: false,
      enableLive: false,
    });
    expect(result.status).toBe('consent-required');
    expect(result.error).toContain('--consent');
    expect(fs.existsSync(registryFile)).toBe(false);
  });

  it('previews the negotiated chain without registering when approval is absent', async () => {
    const service = makeService({
      acp: probeOf('acp', 'ok'),
      cli: probeOf('cli', 'ok'),
      http: probeOf('http', 'unavailable'),
      mcp: probeOf('mcp', 'unavailable'),
    });
    const result = await service.connect({
      id: 'preview-agent',
      command: 'sample-agent-cli',
      consent: true,
      approvalGranted: false,
      enableLive: false,
    });
    expect(result.status).toBe('preview');
    expect(result.chain?.transports.map((t) => t.kind)).toEqual(['acp', 'cli']);
    expect(fs.existsSync(registryFile)).toBe(false);
  });

  it('registers the negotiated chain with one approval', async () => {
    const service = makeService({
      acp: probeOf('acp', 'ok'),
      cli: probeOf('cli', 'ok'),
      http: probeOf('http', 'unavailable'),
      mcp: probeOf('mcp', 'unavailable'),
    });
    const result = await service.connect({
      id: 'full-agent',
      label: 'Full Agent',
      command: 'sample-agent-cli',
      consent: true,
      approvalGranted: true,
      enableLive: true,
    });
    expect(result.status).toBe('registered');
    expect(result.receipt?.status).toBe('registered');
    expect(result.chain?.transports.map((t) => t.kind)).toEqual(['acp', 'cli']);

    const persisted = JSON.parse(fs.readFileSync(registryFile, 'utf8')) as {
      profiles: Array<{ id: string; adapter: string; transports?: Array<{ kind: string }> }>;
    };
    const profile = persisted.profiles.find((p) => p.id === 'full-agent');
    expect(profile?.adapter).toBe('acp');
    expect(profile?.transports?.map((t) => t.kind)).toEqual(['acp', 'cli']);
  });

  it('fails closed without registering when no transport is reachable', async () => {
    const service = makeService({
      acp: probeOf('acp', 'unavailable'),
      cli: probeOf('cli', 'unavailable'),
      http: probeOf('http', 'unavailable'),
      mcp: probeOf('mcp', 'unavailable'),
    });
    const result = await service.connect({
      id: 'dead-agent',
      command: 'nothing-here',
      consent: true,
      approvalGranted: true,
      enableLive: true,
    });
    expect(result.status).toBe('failed');
    expect(result.chain).toBeNull();
    expect(result.error).toContain('No reachable transport');
    expect(fs.existsSync(registryFile)).toBe(false);
  });

  it('normalizes the agent id', async () => {
    const service = makeService({ cli: probeOf('cli', 'ok') });
    const result = await service.connect({
      id: 'My Weird Agent_2',
      command: process.execPath,
      consent: true,
      approvalGranted: true,
      enableLive: false,
    });
    expect(result.status).toBe('registered');
    const persisted = JSON.parse(fs.readFileSync(registryFile, 'utf8')) as { profiles: Array<{ id: string }> };
    // The gateway registry owns final id normalization (underscores survive).
    expect(persisted.profiles[0].id).toBe('my-weird-agent_2');
  });
});

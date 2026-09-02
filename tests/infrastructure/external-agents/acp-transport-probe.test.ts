import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { AcpTransportProbe } from '../../../src/infrastructure/external-agents/AcpTransportProbe.js';
import type { TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function requestFor(overrides: Partial<TransportProbeRequest> = {}): TransportProbeRequest {
  return { kind: 'acp', command: null, args: null, endpoint: null, cwd: null, ...overrides };
}

const node = process.execPath;
const responderScript = path.join(__dirname, 'fixtures', 'acp-responder.cjs');
const garbageScript = path.join(__dirname, 'fixtures', 'acp-garbage-then-respond.cjs');
const exitScript = path.join(__dirname, 'fixtures', 'acp-exit-immediately.cjs');
const errorScript = path.join(__dirname, 'fixtures', 'acp-respond-error.cjs');
const hangScript = path.join(__dirname, 'fixtures', 'acp-hang.cjs');

describe('AcpTransportProbe', () => {
  const probe = new AcpTransportProbe();

  it('is unavailable when no command is declared', async () => {
    const detail = await probe.probe(requestFor({ command: null }));
    expect(detail.kind).toBe('acp');
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('No command declared');
  });

  it('is unavailable when the command does not exist (dead process)', async () => {
    const detail = await probe.probe(requestFor({ command: 'zavorth-no-such-acp-binary-4173' }), 3_000);
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('ACP');
  }, 15_000);

  it('is ok when the child answers the initialize request', async () => {
    const detail = await probe.probe(requestFor({ command: node, args: [responderScript] }), 5_000);
    expect(detail.status).toBe('ok');
    expect(detail.error).toBeNull();
    expect(detail.metadata.protocolVersion).toBe('1');
    expect(detail.metadata.authMethods).toContain('API Key');
  }, 15_000);

  it('is ok even when the child prints banners before the JSON response', async () => {
    const detail = await probe.probe(requestFor({ command: node, args: [garbageScript] }), 5_000);
    expect(detail.status).toBe('ok');
    expect(detail.metadata.protocolVersion).toBe('1');
  }, 15_000);

  it('is unavailable when the child exits before answering', async () => {
    const detail = await probe.probe(requestFor({ command: node, args: [exitScript] }), 5_000);
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('exited');
  }, 15_000);

  it('is degraded when the child returns a JSON-RPC error', async () => {
    const detail = await probe.probe(requestFor({ command: node, args: [errorScript] }), 5_000);
    expect(detail.status).toBe('degraded');
    expect(detail.error).toContain('initialize rejected');
  }, 15_000);

  it('is unavailable when the child hangs without responding', async () => {
    const detail = await probe.probe(requestFor({ command: node, args: [hangScript] }), 1_500);
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('No ACP initialize response');
  }, 15_000);
});

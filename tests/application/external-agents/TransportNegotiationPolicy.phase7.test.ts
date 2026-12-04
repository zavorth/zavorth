import { TransportNegotiationPolicy } from '../../../src/application/external-agents/TransportNegotiationPolicy.js';
import { describeTransportRoute, transportKindToProtocol } from '../../../src/shared/infrastructure/external-agents/TransportRouteMapper.js';
import type { TransportChainEntry } from '../../../src/domain/ecosystem/domain/external-agents/TransportChain.js';
import type { TransportKind } from '../../../src/domain/ecosystem/domain/external-agents/TransportKind.js';
import { ZavorthProviderLiveCanaryService } from '../../../src/domain/providers/application/services/ZavorthProviderLiveCanaryService.js';

function entry(kind: TransportKind, overrides: Partial<TransportChainEntry> = {}): TransportChainEntry {
  return {
    kind,
    command: kind === 'http' || kind === 'mcp' ? null : `agent-${kind}-cmd`,
    args: [],
    endpoint: kind === 'http' || kind === 'mcp' ? `https://agent.${kind}.test` : null,
    promptMode: 'stdin',
    lastProbe: { ok: true, status: 'ok', at: '2026-06-01T00:00:00.000Z', latencyMs: 10, error: null },
    ...overrides,
  };
}

function policyWithClock(now = new Date('2026-06-01T00:00:00.000Z')): TransportNegotiationPolicy {
  return new TransportNegotiationPolicy({ now: () => now });
}

describe('TransportRouteMapper (Phase 7)', () => {
  it('maps every transport kind onto its canonical protocol', () => {
    expect(transportKindToProtocol('acp')).toBe('acp');
    expect(transportKindToProtocol('mcp')).toBe('mcp');
    expect(transportKindToProtocol('http')).toBe('http');
    expect(transportKindToProtocol('cli')).toBe('cli');
  });

  it('builds a canonical route id and sanitized descriptor per transport', () => {
    const route = describeTransportRoute({
      agentId: 'Codex CLI',
      kind: 'cli',
      command: 'codex --key sk-test12345678901234567890',
    });
    expect(route.routeId).toBe('external-agent:codex cli:cli');
    expect(route.protocol).toBe('cli');
    expect(route.reach).toBe('command');
    expect(route.descriptor).not.toContain('sk-test12345678901234567890');
  });

  it('uses endpoint reach for network transports', () => {
    const route = describeTransportRoute({ agentId: 'a', kind: 'mcp', endpoint: 'https://mcp.test' });
    expect(route.reach).toBe('endpoint');
    expect(route.descriptor).toBe('https://mcp.test');
  });
});

describe('TransportNegotiationPolicy (Phase 7)', () => {
  it('prefers the richest transport in the chain (ACP over MCP/HTTP/CLI)', () => {
    const policy = policyWithClock();
    const assessment = policy.assessChain({
      agentId: 'agent-1',
      chain: [entry('acp'), entry('mcp'), entry('http'), entry('cli')],
    });
    expect(assessment.preferred?.kind).toBe('acp');
    expect(assessment.usable).toBe(true);
    expect(assessment.notices).toEqual([]);
  });

  it('decides the invocation fallback in richness order: acp -> mcp -> http -> cli -> none', () => {
    const policy = policyWithClock();
    const chain = [entry('acp'), entry('mcp'), entry('http'), entry('cli')];
    const first = policy.nextFallback({ agentId: 'agent-1', chain, failedIndex: 0, failureError: new Error('spawn failed') });
    expect(first.next?.kind).toBe('mcp');
    const second = policy.nextFallback({ agentId: 'agent-1', chain, failedIndex: 1, failureError: new Error('HTTP 503') });
    expect(second.next?.kind).toBe('http');
    const third = policy.nextFallback({ agentId: 'agent-1', chain, failedIndex: 2, failureError: new Error('connect ECONNREFUSED') });
    expect(third.next?.kind).toBe('cli');
    const last = policy.nextFallback({ agentId: 'agent-1', chain, failedIndex: 3, failureError: new Error('exit code 1') });
    expect(last.next).toBeNull();
  });

  it('makes degradation visible with sanitized reasons and canonical classification', () => {
    const policy = policyWithClock();
    const chain = [entry('acp'), entry('mcp')];
    const decision = policy.nextFallback({
      agentId: 'agent-1',
      chain,
      failedIndex: 0,
      failureError: new Error('handshake failed with token sk-test12345678901234567890'),
    });
    expect(decision.notice.from).toBe('acp');
    expect(decision.notice.to).toBe('mcp');
    expect(decision.notice.routeId).toBe('external-agent:agent-1:acp');
    expect(decision.notice.at).toBe('2026-06-01T00:00:00.000Z');
    expect(decision.notice.reason).not.toContain('sk-test12345678901234567890');
    expect(typeof decision.notice.classification).toBe('string');
  });

  it('classifies transport failures into the canonical taxonomy', () => {
    const policy = policyWithClock();
    expect(policy.classifyTransportFailure({
      agentId: 'agent-1',
      kind: 'http',
      error: Object.assign(new Error('request failed'), { status: 401 }),
    }).failureClass).toBe('authentication');
    expect(policy.classifyTransportFailure({
      agentId: 'agent-1',
      kind: 'http',
      error: new Error('probe timed out after 5000ms'),
    }).failureClass).toBe('network');
    expect(policy.classifyTransportFailure({
      agentId: 'agent-1',
      kind: 'mcp',
      error: Object.assign(new Error('endpoint broke'), { status: 503 }),
    }).failureClass).toBe('provider_unavailable');
    const failure = policy.classifyTransportFailure({
      agentId: 'agent-1',
      kind: 'cli',
      error: new Error('spawn failed'),
    });
    expect(failure.providerId).toBe('external-agent:agent-1');
    expect(failure.message).toContain('external-agent:agent-1:cli');
  });

  it('surfaces probe-level degradation notices for non-ok chain entries', () => {
    const policy = policyWithClock();
    const assessment = policy.assessChain({
      agentId: 'agent-1',
      chain: [
        entry('acp', { lastProbe: { ok: false, status: 'degraded', at: '2026-06-01T00:00:00.000Z', latencyMs: 12, error: 'handshake degraded' } }),
        entry('mcp'),
      ],
    });
    expect(assessment.preferred?.kind).toBe('acp');
    expect(assessment.notices).toHaveLength(1);
    expect(assessment.notices[0]).toEqual(expect.objectContaining({
      from: 'acp',
      to: 'mcp',
      classification: 'invalid_request',
    }));
  });

  it('negotiates through the probe service and reports rejected richer transports as notices', async () => {
    const negotiationService = {
      negotiate: jest.fn(async () => ({
        chain: { transports: [entry('mcp')] },
        accepted: [{ kind: 'mcp' as const, status: 'ok' as const, at: '2026-06-01T00:00:00.000Z', latencyMs: 5, error: null }],
        rejected: [{ kind: 'acp' as const, status: 'unavailable' as const, at: '2026-06-01T00:00:00.000Z', latencyMs: null, error: 'ACP handshake refused' }],
        negotiatedAt: '2026-06-01T00:00:00.000Z',
      })),
    };
    const policy = new TransportNegotiationPolicy({
      now: () => new Date('2026-06-01T00:00:00.000Z'),
      negotiationService: negotiationService as never,
    });

    const result = await policy.negotiate({ agentId: 'agent-9', command: 'agent-cmd' });
    expect(result.preferred?.kind).toBe('mcp');
    expect(result.notices).toEqual([expect.objectContaining({
      from: 'acp',
      to: 'mcp',
      reason: 'ACP handshake refused',
    })]);
  });
});

describe('AI Gateway canonical route surfacing (Phase 7)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env.LLM_PROVIDER = 'openrouter';
    process.env.OPENROUTER_API_KEY = 'test-key-1234567890';
  });

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it('surfaces the canonical resolved route in the provider certification snapshot', async () => {
    const service = new ZavorthProviderLiveCanaryService();
    const snapshot = await service.buildSnapshot({
      providerName: 'openrouter',
      modelName: 'openrouter/auto',
      runLive: false,
    });

    expect(snapshot.selectedProviderName).toBe('openrouter');
    expect(snapshot.canonicalRoute).toEqual(expect.objectContaining({
      providerId: 'openrouter',
      contractVersion: 'resolved-model-route/v1',
    }));
    expect(snapshot.canonicalRoute?.credentialRef).toBe('env:OPENROUTER_API_KEY');
    expect(JSON.stringify(snapshot.canonicalRoute)).not.toContain('test-key-1234567890');
  });
});

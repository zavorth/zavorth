import { afterAll, afterEach, describe, expect, it } from '@jest/globals';
import http from 'node:http';

import {
  getAgentIdentity,
  runWithAgentIdentity,
  type AgentIdentity,
} from '../../../../src/domain/security/sentinel/AgentIdentityContext.js';
import {
  type AgentEgressPolicy,
  type EgressEvidence,
  type EgressEvidenceSink,
  type EgressTarget,
} from '../../../../src/domain/security/sentinel/EgressPolicy.js';
import {
  AgentEgressDeniedError,
  installAgentEgressGate,
  isAgentEgressGateInstalled,
  uninstallAgentEgressGate,
} from '../../../../src/domain/security/sentinel/SentinelEgressGate.js';

/** Evidence collected by the gate, so a test can assert on both outcomes. */
class RecordingSink implements EgressEvidenceSink {
  public readonly decisions: EgressEvidence[] = [];
  public record(evidence: EgressEvidence): void {
    this.decisions.push(evidence);
  }
}

/** A policy that mirrors what production declares: known hosts, persona domains. */
function productionPolicy(extraHosts: readonly string[] | null = null): AgentEgressPolicy {
  const globalHosts = ['api.nasdaq.com', 'api.openai.com', 'api.anthropic.com'];
  return {
    decide: (identity: AgentIdentity | null, target: EgressTarget) => {
      const allowed = identity
        ? (identity.allowedDomains?.includes(target.host) ?? false)
        : globalHosts.includes(target.host) || (extraHosts?.includes(target.host) ?? false);
      return { allowed, reason: allowed ? 'host permitted by policy' : `host not permitted: ${target.host}` };
    },
  };
}

const originalFetch = globalThis.fetch;

describe('agent egress gate', () => {
  const sink = new RecordingSink();

  afterEach(() => {
    uninstallAgentEgressGate();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('is not installed until it is asked for', () => {
    expect(isAgentEgressGateInstalled()).toBe(false);
    installAgentEgressGate(productionPolicy(), sink);
    expect(isAgentEgressGateInstalled()).toBe(true);
  });

  it('installing twice does not nest the policy', () => {
    installAgentEgressGate(productionPolicy(), sink);
    const once = globalThis.fetch;
    installAgentEgressGate(productionPolicy(), sink);

    expect(globalThis.fetch).toBe(once);
  });

  it('records evidence and forwards a permitted request', async () => {
    const server = http.createServer((_req, res) => { res.end('ok'); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;
    sink.decisions.length = 0;

    installAgentEgressGate(productionPolicy(['127.0.0.1']), sink);

    try {
      const response = await fetch(`http://127.0.0.1:${port}/probe`);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('ok');
      const last = sink.decisions[sink.decisions.length - 1];
      expect(last?.allowed).toBe(true);
      expect(last?.host).toBe('127.0.0.1');
      expect(last?.method).toBe('GET');
    } finally {
      uninstallAgentEgressGate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('refuses a host the policy does not permit, with the reason', async () => {
    installAgentEgressGate(productionPolicy(['127.0.0.1']), sink);
    sink.decisions.length = 0;

    const error = await fetch('http://blocked.invalid/data').catch((err: unknown) => err);

    expect(error).toBeInstanceOf(AgentEgressDeniedError);
    expect((error as AgentEgressDeniedError).reason).toContain('blocked.invalid');
    const last = sink.decisions[sink.decisions.length - 1];
    expect(last?.allowed).toBe(false);
    expect(last?.personaId).toBeNull();
  });

  it('applies the persona domain list when an identity is in scope', async () => {
    const server = http.createServer((_req, res) => { res.end('ok'); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;
    sink.decisions.length = 0;

    installAgentEgressGate(productionPolicy(), sink);

    try {
      await runWithAgentIdentity(
        { personaId: 'analyst', sessionId: 's-1', allowedDomains: ['api.nasdaq.com'] },
        async () => {
          const error = await fetch(`http://127.0.0.1:${port}/probe`).catch((err: unknown) => err);
          expect(error).toBeInstanceOf(AgentEgressDeniedError);
        },
      );

      const last = sink.decisions[sink.decisions.length - 1];
      expect(last?.allowed).toBe(false);
      expect(last?.personaId).toBe('analyst');
      expect(last?.sessionId).toBe('s-1');
    } finally {
      uninstallAgentEgressGate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('lets the persona reach the host it declared', async () => {
    const server = http.createServer((_req, res) => { res.end('ok'); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;
    sink.decisions.length = 0;

    installAgentEgressGate(productionPolicy(), sink);

    try {
      await runWithAgentIdentity(
        { personaId: 'analyst', allowedDomains: ['127.0.0.1'] },
        async () => {
          const response = await fetch(`http://127.0.0.1:${port}/probe`);
          expect(response.status).toBe(200);
        },
      );

      const last = sink.decisions[sink.decisions.length - 1];
      expect(last?.allowed).toBe(true);
      expect(last?.personaId).toBe('analyst');
    } finally {
      uninstallAgentEgressGate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('accepts a Request object as well as a url string', async () => {
    installAgentEgressGate(productionPolicy(['127.0.0.1']), sink);
    sink.decisions.length = 0;

    const error = await fetch(new Request('http://blocked.invalid/from-request')).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(AgentEgressDeniedError);
    const last = sink.decisions[sink.decisions.length - 1];
    expect(last?.host).toBe('blocked.invalid');
    expect(last?.method).toBe('GET');
  });
});

describe('agent identity context', () => {
  it('carries the identity across an await boundary and clears it outside', async () => {
    expect(getAgentIdentity()).toBeNull();

    await runWithAgentIdentity({ personaId: 'analyst', sessionId: 's-1', allowedDomains: ['api.nasdaq.com'] }, async () => {
      expect(getAgentIdentity()?.personaId).toBe('analyst');
      await Promise.resolve();
      expect(getAgentIdentity()?.personaId).toBe('analyst');
    });

    expect(getAgentIdentity()).toBeNull();
  });

  it('nests: an inner identity shadows the outer one and restores it', async () => {
    await runWithAgentIdentity({ personaId: 'outer', allowedDomains: [] }, async () => {
      runWithAgentIdentity({ personaId: 'inner', allowedDomains: [] }, () => {
        expect(getAgentIdentity()?.personaId).toBe('inner');
      });
      expect(getAgentIdentity()?.personaId).toBe('outer');
    });
  });

  it('keeps two concurrent identities apart', async () => {
    const results = await Promise.all([
      runWithAgentIdentity({ personaId: 'a', allowedDomains: [] }, async () => {
        await Promise.resolve();
        return getAgentIdentity()?.personaId;
      }),
      runWithAgentIdentity({ personaId: 'b', allowedDomains: [] }, async () => {
        await Promise.resolve();
        return getAgentIdentity()?.personaId;
      }),
    ]);

    expect(results).toEqual(['a', 'b']);
  });
});

describe('egress policy decision', () => {
  it('denies a host the persona did not declare', () => {
    const decision = productionPolicy().decide(
      { personaId: 'analyst', allowedDomains: ['api.nasdaq.com'] },
      { host: 'evil.example.com', method: 'GET' },
    );

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('evil.example.com');
  });

  it('allows a host the persona declared', () => {
    const decision = productionPolicy().decide(
      { personaId: 'analyst', allowedDomains: ['api.nasdaq.com'] },
      { host: 'api.nasdaq.com', method: 'POST' },
    );

    expect(decision.allowed).toBe(true);
  });
});

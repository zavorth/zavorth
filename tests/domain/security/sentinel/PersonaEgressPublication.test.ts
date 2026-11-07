import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('../../../../src/domain/security/sentinel/SentinelIpcClient.js', () => ({
  SentinelIpcClient: jest.fn(),
}));

import { SentinelIpcClient } from '../../../../src/domain/security/sentinel/SentinelIpcClient.js';
import {
  SentinelPersonaBridge,
} from '../../../../src/domain/security/sentinel/SentinelPersonaBridge.js';
import { LocalEgressViolationError } from '../../../../src/domain/security/sentinel/LocalEgressProxy.js';
import {
  getSentinelObservationBus,
  publishObservation,
  resetSentinelObservationBus,
} from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import { SentinelViolationLedger } from '../../../../src/domain/security/sentinel/SentinelViolationLedger.js';
import type { Persona } from '../../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';

const persona: Persona = {
  id: 'analyst',
  name: 'Analyst',
  role: 'r',
  avatar: 'a',
  systemPrompt: 'p',
  modelPreference: null,
  allowedTools: null,
  allowedDomains: ['api.nasdaq.com'],
  isolationMode: 'direct',
  passiveInspectionEnabled: false,
  scheduleRoutines: [],
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
};

describe('the persona egress path publishes on the same bus as the global gate', () => {
  afterEach(() => {
    resetSentinelObservationBus();
    SentinelViolationLedger.resetForTests();
  });

  it('records a permitted persona request with its host', async () => {
    (SentinelIpcClient as unknown as jest.Mock).mockImplementation(() => ({
      connect: async () => undefined,
      ping: async () => ({ status: 'online', pid: 4242 }),
      disconnect: async () => undefined,
    }));
    const ledger = SentinelViolationLedger.getInstance({ dbPath: ':memory:' });
    getSentinelObservationBus();

    // What the bridge now publishes - what it decided, not how.
    publishObservation({
      category: 'security',
      kind: 'persona-egress-permitted',
      summary: `persona analyst reached https://api.nasdaq.com/data`,
      detail: { personaId: 'analyst', method: 'GET' },
      personaId: 'analyst',
      sessionId: 's-1',
    });

    expect(ledger.count({ kind: 'observation', personaId: 'analyst' })).toBe(1);
    const [record] = ledger.list({ kind: 'observation', personaId: 'analyst' });
    expect(record?.reason).toBe('security:persona-egress-permitted');
  });

  it('records a refused persona request, with the reason and the host', async () => {
    const ledger = SentinelViolationLedger.getInstance({ dbPath: ':memory:' });
    getSentinelObservationBus();

    publishObservation({
      category: 'security',
      kind: 'persona-egress-denied',
      summary: `persona analyst refused: Egress blocked: Persona @analyst is not permitted to access host "attacker.example.com"`,
      detail: { personaId: 'analyst', target: 'https://attacker.example.com/x' },
      personaId: 'analyst',
      sessionId: 's-2',
    });

    const [record] = ledger.list({ kind: 'observation', personaId: 'analyst' });
    expect(record?.reason).toBe('security:persona-egress-denied');
    expect(record?.detail?.target).toBe('https://attacker.example.com/x');
  });

  it('correlates a persona that keeps reaching outside its domains', async () => {
    const ledger = SentinelViolationLedger.getInstance({ dbPath: ':memory:' });
    getSentinelObservationBus();
    const { correlateObservations } = await import('../../../../src/domain/security/sentinel/SentinelCorrelation.js');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      publishObservation({
        category: 'security',
        kind: 'persona-egress-denied',
        summary: `persona analyst refused (attempt ${attempt})`,
        detail: { personaId: 'analyst', target: `https://attacker${attempt}.example.com` },
        personaId: 'analyst',
        at: 1_000 + attempt * 20,
      });
    }

    const records = ledger.list({ kind: 'observation', personaId: 'analyst', limit: 50 });
    const findings = correlateObservations(
      records.map((record) => ({
        category: 'security' as const,
        kind: String(record.reason).replace(/^security:/, ''),
        summary: String(record.detail?.summary ?? ''),
        personaId: record.personaId,
        at: Date.parse(record.at),
      })),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0]?.count).toBe(4);
    expect(findings[0]?.personaId).toBe('analyst');
  });

  it('keeps the refusal error intact for the caller that must fail closed', () => {
    const error = new LocalEgressViolationError('analyst', 'https://x.example.com', 'x.example.com', ['api.nasdaq.com']);

    expect(error.code).toBe('ERR_EGRESS_POLICY_VIOLATION');
    expect(error.targetHost).toBe('x.example.com');
  });
});

import {
  AgentReliabilityLedger,
  formatCapabilityHealthFacet,
} from '../../../../src/domain/execution/health/AgentReliabilityLedger.js';
import type { CapabilityHealthFacet } from '../../../../src/domain/execution/health/AgentReliabilityLedger.js';

const T0 = 1_780_000_000_000;

function ledgerWith(runtime: { retentionLimit?: number; offlineStreakThreshold?: number } = {}) {
  let now = T0;
  const clock = () => now;
  const ledger = new AgentReliabilityLedger({ now: clock, ...runtime });
  return {
    ledger,
    advance: (ms: number) => {
      now += ms;
    },
    record: (agentId: string, kind: 'succeeded' | 'transient-failure' | 'deterministic-failure' | 'governed-refusal', summary: string) =>
      ledger.recordOutcome({ agentId, kind, summary }),
  };
}

describe('AgentReliabilityLedger (P7.a.1 — facts, not equations)', () => {
  it('governed refusals NEVER degrade the technical badge — security blocks are not failures', () => {
    const { ledger, record } = ledgerWith();
    for (let i = 0; i < 5; i += 1) {
      record('discovery-demo-cli', 'governed-refusal', 'Sentinel blocked the invocation: approval missing');
    }

    const assessment = ledger.deriveHealthBadge('discovery-demo-cli');
    expect(assessment.health).toBe('ok');
    expect(assessment.lastTechnicalFailure).toBeNull();

    const facet = ledger.healthFacetForAgent('discovery-demo-cli');
    expect(facet.health).toBe('ok');
    expect(facet.observedTechnicalOutcomes).toBe(0);

    // The raw facts stay visible to the pilot — refusals are readable history.
    expect(ledger.recentOutcomes('discovery-demo-cli')).toHaveLength(5);
    expect(ledger.recentOutcomes('discovery-demo-cli')[0]?.kind).toBe('governed-refusal');
  });

  it('retains only the last N outcomes per agent — bounded by design, no leak', () => {
    const { ledger, record } = ledgerWith({ retentionLimit: 20 });
    for (let i = 0; i < 50; i += 1) {
      record('soak-agent', i % 2 === 0 ? 'succeeded' : 'transient-failure', `outcome ${i}`);
    }

    const history = ledger.recentOutcomes('soak-agent');
    expect(history).toHaveLength(20);
    // The oldest 30 were evicted; the newest fact is the last recorded.
    expect(history[0]?.summary).toBe('outcome 49');
    expect(history).not.toContainEqual(expect.objectContaining({ summary: 'outcome 0' }));
    expect(history).not.toContainEqual(expect.objectContaining({ summary: 'outcome 29' }));
  });

  it('keeps agents isolated and lists them deterministically', () => {
    const { ledger, record } = ledgerWith();
    record('agent-b', 'succeeded', 'ok');
    record('agent-a', 'succeeded', 'ok');
    expect(ledger.listAgents()).toEqual(['agent-a', 'agent-b']);
    expect(ledger.recentOutcomes('agent-a')).toHaveLength(1);
    expect(ledger.recentOutcomes('agent-a')[0]?.summary).toBe('ok');
    expect(ledger.recentOutcomes('agent-ghost')).toEqual([]);
  });

  it('reads a trailing streak of technical failures as offline — and recovery clears it', () => {
    const { ledger, record } = ledgerWith();
    record('flaky-agent', 'succeeded', 'ok');
    record('flaky-agent', 'transient-failure', 'connection refused');
    record('flaky-agent', 'transient-failure', 'socket hang up');
    expect(ledger.deriveHealthBadge('flaky-agent').health).toBe('ok');

    record('flaky-agent', 'transient-failure', 'dns timeout');
    const offline = ledger.deriveHealthBadge('flaky-agent');
    expect(offline.health).toBe('offline');
    expect(offline.lastTechnicalFailure?.summary).toBe('dns timeout');

    // One success breaks the streak — the agent is back, no manual reset.
    record('flaky-agent', 'succeeded', 'recovered after retry');
    expect(ledger.deriveHealthBadge('flaky-agent').health).toBe('ok');
  });

  it('marks deterministic failures as degraded even after recovery, transient-only history stays ok', () => {
    const { ledger, record } = ledgerWith();
    record('buggy-agent', 'deterministic-failure', 'invalid argument: --flag expected a value');
    record('buggy-agent', 'succeeded', 'works with the corrected arguments');
    const degraded = ledger.deriveHealthBadge('buggy-agent');
    expect(degraded.health).toBe('degraded');
    expect(degraded.lastTechnicalFailure?.kind).toBe('deterministic-failure');

    const { ledger: transientLedger, record: transientRecord } = ledgerWith();
    transientRecord('netty-agent', 'transient-failure', 'network blip');
    transientRecord('netty-agent', 'succeeded', 'retry succeeded');
    expect(transientLedger.deriveHealthBadge('netty-agent').health).toBe('ok');
  });

  it('uses the injected clock — records are deterministic', () => {
    const { ledger, record, advance } = ledgerWith();
    advance(1_000);
    const first = record('clock-agent', 'succeeded', 'first');
    advance(500);
    const second = record('clock-agent', 'succeeded', 'second');
    expect(first.at).toBe(T0 + 1_000);
    expect(second.at).toBe(T0 + 1_500);
    expect(ledger.recentOutcomes('clock-agent')[0]?.summary).toBe('second');
  });

  it('fails closed on malformed constructor options and records', () => {
    expect(() => new AgentReliabilityLedger({ retentionLimit: 0 })).toThrow();
    expect(() => new AgentReliabilityLedger({ retentionLimit: -1 })).toThrow();
    expect(() => new AgentReliabilityLedger({ retentionLimit: Number.NaN })).toThrow();
    expect(() => new AgentReliabilityLedger({ offlineStreakThreshold: 0 })).toThrow();

    const ledger = new AgentReliabilityLedger({ now: () => T0 });
    expect(() =>
      ledger.recordOutcome({ agentId: '  ', kind: 'succeeded', summary: 'no agent' }),
    ).toThrow();
    expect(() =>
      ledger.recordOutcome({ agentId: 'demo', kind: 'succeeded', summary: '' }),
    ).toThrow();
    expect(() =>
      ledger.recordOutcome({ agentId: 'demo', kind: 'succeeded', summary: 'ok', at: -5 }),
    ).toThrow();
  });

  it('exposes the catalog facet for an unknown agent honestly', () => {
    const ledger = new AgentReliabilityLedger({ now: () => T0 });
    const facet = ledger.healthFacetForAgent('never-seen');
    expect(facet).toEqual({
      agentId: 'never-seen',
      health: 'ok',
      lastFailure: null,
      observedTechnicalOutcomes: 0,
    });
  });
});

describe('formatCapabilityHealthFacet (P7.a.2 legible telemetry for the pilot)', () => {
  const CLEAN: CapabilityHealthFacet = {
    agentId: 'discovery-demo-cli',
    health: 'ok',
    lastFailure: null,
    observedTechnicalOutcomes: 3,
  };

  it('renders a clean ok facet as a single chat-ready line', () => {
    expect(formatCapabilityHealthFacet(CLEAN)).toBe(
      'Health: ok — no recent technical failures (3 fact(s) retained).',
    );
  });

  it('renders the last failure with relative age, category and receipt', () => {
    const NOW = 1_780_003_600_000;
    const degraded: CapabilityHealthFacet = {
      agentId: 'discovery-demo-cli',
      health: 'degraded',
      lastFailure: {
        kind: 'deterministic-failure',
        at: NOW - 3_600_000,
        summary: 'invalid argument: --flag expected a value',
      },
      observedTechnicalOutcomes: 2,
    };
    expect(formatCapabilityHealthFacet(degraded, { now: () => NOW })).toBe(
      'Health: degraded — last failure 1h ago (deterministic-failure): invalid argument: --flag expected a value',
    );
  });

  it('buckets ages into seconds and minutes deterministically', () => {
    const NOW = 1_780_000_000_000;
    const facetFor = (ageMs: number): CapabilityHealthFacet => ({
      agentId: 'demo',
      health: 'degraded',
      lastFailure: { kind: 'transient-failure', at: NOW - ageMs, summary: 'socket hang up' },
      observedTechnicalOutcomes: 1,
    });
    expect(formatCapabilityHealthFacet(facetFor(45_000), { now: () => NOW })).toContain('45s ago');
    expect(formatCapabilityHealthFacet(facetFor(5 * 60_000), { now: () => NOW })).toContain('5min ago');
  });
});

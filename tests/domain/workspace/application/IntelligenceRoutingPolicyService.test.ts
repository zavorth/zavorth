import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  IntelligenceRoutingPolicyService,
  type IntelligenceRoutingCandidate,
  type IntelligenceModelPerformanceEntry,
} from '@zavorth/domain/workspace/application/IntelligenceRoutingPolicyService.js';
import {
  INTELLIGENCE_ROUTING_POLICY_DEFAULTS,
  intelligenceRoutingPolicyIsInert,
  loadIntelligenceRoutingPolicySettings,
} from '../../../../src/shared/config/intelligenceRoutingGate.js';
import { ZavorthIntelligenceFabricLearningService } from '@zavorth/domain/ecosystem/application/ZavorthIntelligenceFabricLearningService.js';

function candidate(modelId: string | null, ready = true): IntelligenceRoutingCandidate {
  return { modelId, providerId: 'p', routeId: `route-${modelId}`, ready };
}

function entry(overrides: Partial<IntelligenceModelPerformanceEntry> = {}): IntelligenceModelPerformanceEntry {
  return {
    modelId: 'model-a',
    taskKind: 'coding',
    total: 40,
    success: 34,
    blocked: 1,
    averageLatencyMs: 900,
    securityIssueRate: 0,
    latestRecordedAt: new Date().toISOString(),
    ...overrides,
  };
}

function serviceWith(
  entries: readonly IntelligenceModelPerformanceEntry[],
  settings: Partial<Record<'tieBreakEnabled' | 'fallbackOrderEnabled' | 'autoSelectEnabled' | 'minSamples' | 'recencyDays' | 'securityIssueRateLimit', unknown>>,
  now: () => Date = () => new Date(),
): IntelligenceRoutingPolicyService {
  return new IntelligenceRoutingPolicyService({
    settings: { ...INTELLIGENCE_ROUTING_POLICY_DEFAULTS, ...settings },
    performance: ({ taskKind }) => entries.filter((row) => row.taskKind === taskKind),
    now,
  });
}

describe('IntelligenceRoutingPolicyService — inert by default', () => {
  it('returns the candidates untouched when every switch is disabled', () => {
    const candidates = [candidate('slow-but-configured'), candidate('model-b')];
    const advice = serviceWith([entry({ modelId: 'model-b', success: 40 })], {}).rank({
      taskKind: 'coding',
      candidates,
    });
    expect(advice.applied).toBe(false);
    expect(advice.ranked).toEqual(candidates);
    expect(advice.preferred).toBeNull();
    expect(advice.explanation.join(' ')).toContain('all switches disabled');
  });

  it('reports inert without a performance reader even when switches are on', () => {
    const service = new IntelligenceRoutingPolicyService({
      settings: { ...INTELLIGENCE_ROUTING_POLICY_DEFAULTS, autoSelectEnabled: true },
    });
    const advice = service.rank({ taskKind: 'coding', candidates: [candidate('model-a')] });
    expect(advice.applied).toBe(false);
    expect(advice.reason).toContain('no performance reader');
  });
});

describe('IntelligenceRoutingPolicyService — evidence gates', () => {
  it('ignores samples below the minimum run count', () => {
    const advice = serviceWith([entry({ modelId: 'model-b', total: 5, success: 5 })], { autoSelectEnabled: true }).rank({
      taskKind: 'coding',
      candidates: [candidate('model-a'), candidate('model-b')],
    });
    expect(advice.applied).toBe(false);
    expect(advice.explanation.join(' ')).toContain('no sample');
  });

  it('ignores samples outside the recency window', () => {
    const stale = entry({ modelId: 'model-b', latestRecordedAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString() });
    const advice = serviceWith([stale], { autoSelectEnabled: true, recencyDays: 30 }).rank({
      taskKind: 'coding',
      candidates: [candidate('model-a'), candidate('model-b')],
    });
    expect(advice.applied).toBe(false);
  });

  it('ignores models above the security issue rate limit', () => {
    const risky = entry({ modelId: 'model-b', securityIssueRate: 0.5 });
    const advice = serviceWith([risky], { autoSelectEnabled: true }).rank({
      taskKind: 'coding',
      candidates: [candidate('model-a'), candidate('model-b')],
    });
    expect(advice.applied).toBe(false);
    expect(advice.preferred).toBeNull();
  });
});

describe('IntelligenceRoutingPolicyService — steering', () => {
  it('orders evidenced ready candidates ahead of unevidenced ones on tie-break', () => {
    const candidates = [candidate('model-unevidenced'), candidate('model-weak'), candidate('model-strong')];
    const advice = serviceWith(
      [entry({ modelId: 'model-weak', success: 20, total: 40 }), entry({ modelId: 'model-strong', success: 38, total: 40 })],
      { tieBreakEnabled: true },
    ).rank({ taskKind: 'coding', candidates });
    expect(advice.applied).toBe(true);
    expect(advice.ranked[0]?.modelId).toBe('model-strong');
    expect(advice.ranked[1]?.modelId).toBe('model-weak');
    expect(advice.ranked[2]?.modelId).toBe('model-unevidenced');
  });

  it('never prefers an unevidenced or not-ready candidate on auto-select', () => {
    const candidates = [candidate('model-unevidenced'), candidate('model-strong', false)];
    const advice = serviceWith([entry({ modelId: 'model-strong', success: 39, total: 40 })], { autoSelectEnabled: true }).rank({
      taskKind: 'coding',
      candidates,
    });
    expect(advice.applied).toBe(false);
    expect(advice.preferred).toBeNull();
  });

  it('emits the scoreboard fallback order without touching the primary pick', () => {
    const candidates = [candidate('model-a'), candidate('model-b')];
    const advice = serviceWith([entry({ modelId: 'model-b', success: 39, total: 40 })], { fallbackOrderEnabled: true }).rank({
      taskKind: 'coding',
      candidates,
    });
    expect(advice.applied).toBe(false);
    expect(advice.ranked).toEqual(candidates);
    expect(advice.fallbackOrder).toEqual(['model-a', 'model-b']);
  });

  it('applies both the preference and the fallback order when auto-select is on', () => {
    const advice = serviceWith([entry({ modelId: 'model-b', success: 39, total: 40 })], {
      autoSelectEnabled: true,
      fallbackOrderEnabled: true,
    }).rank({ taskKind: 'coding', candidates: [candidate('model-a'), candidate('model-b')] });
    expect(advice.applied).toBe(true);
    expect(advice.preferred?.modelId).toBe('model-b');
    expect(advice.fallbackOrder[0]).toBe('model-b');
  });
});

describe('intelligence routing policy config gate', () => {
  it('ships every switch disabled', () => {
    expect(intelligenceRoutingPolicyIsInert(loadIntelligenceRoutingPolicySettings())).toBe(true);
    expect(loadIntelligenceRoutingPolicySettings().minSamples).toBe(INTELLIGENCE_ROUTING_POLICY_DEFAULTS.minSamples);
  });

  it('reads an explicit opt-in from zavorth.yml', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-routing-'));
    fs.writeFileSync(
      path.join(dir, 'zavorth.yml'),
      ['intelligence:', '  routingPolicy:', '    autoSelectEnabled: true', '    minSamples: 5'].join('\n'),
      'utf8',
    );
    const settings = loadIntelligenceRoutingPolicySettings(dir);
    expect(settings.autoSelectEnabled).toBe(true);
    expect(settings.minSamples).toBe(5);
    expect(settings.tieBreakEnabled).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('ZavorthIntelligenceFabricLearningService performance ledger', () => {
  it('aggregates receipts and keeps the latest recording date', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ledger-'));
    const ledgerPath = path.join(dir, 'evals.jsonl');
    const record = (overrides: Record<string, unknown>): string =>
      JSON.stringify({
        schemaVersion: 1,
        recordedAt: new Date().toISOString(),
        source: 'default',
        taskEval: {
          taskId: 't',
          taskKind: 'coding',
          complexity: 'medium',
          riskLevel: 1,
          modelUsed: 'model-a',
          success: true,
          userCorrectionNeeded: false,
          testsPassed: null,
          securityIssuesFound: false,
          latencyMs: 800,
          costEstimate: null,
          lessons: [],
        },
        routing: { modelId: 'model-a', providerId: 'p', routeId: 'r', ready: true },
        safety: {
          rawSecretsSerialized: false,
          liveActionApplied: false,
          riskGate: 'allow',
          verifierStatus: 'passed',
          capabilityBuilderStatus: 'not_needed',
        },
        lessons: [],
        ...overrides,
      });

    const older = record({ recordedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString() });
    const newer = record({ recordedAt: new Date(Date.now() - 60 * 1000).toISOString() });
    fs.writeFileSync(ledgerPath, [older, newer].map((line) => `${line}\n`).join(''), 'utf8');

    const rows = new ZavorthIntelligenceFabricLearningService({ ledgerPath }).buildModelPerformanceLedger();
    expect(rows).toHaveLength(1);
    expect(rows[0].total).toBe(2);
    expect(rows[0].success).toBe(2);
    expect(Date.parse(rows[0].latestRecordedAt as string)).toBeGreaterThan(Date.parse(JSON.parse(newer).recordedAt) - 1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

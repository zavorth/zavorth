import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REASONING_SCALE,
  DEFAULT_REASONING_SCALE_CAP,
  EFFORT_BUDGET_DEFAULTS,
  EFFORT_LEVELS,
  EFFORT_REASONING_SUMMARIES,
  EFFORT_ROUTINGS,
  MAX_EFFORT_BUDGET_CENTS,
  REASONING_SCALE_ORDER,
  decideReasoningScale,
  getEffortReasoningSummary,
  getEffortRouting,
  mapEffortToInternalEffort,
  mapEffortToProviderReasoning,
  normalizeEffortLevel,
  rankReasoningScale,
  resolveEffortApproval,
  resolveEffortBudget,
  resolveMaxCents,
  type EffortLevel,
  type ProviderReasoningScale,
} from '../../../src/domain/effort';

describe('effort ladder', () => {
  it('exposes the four canonical levels', () => {
    expect(EFFORT_LEVELS).toEqual(['low', 'standard', 'high', 'ultra-code']);
  });
});

describe('normalizeEffortLevel', () => {
  const aliasCases: ReadonlyArray<readonly [string, EffortLevel]> = [
    ['low', 'low'],
    ['light', 'low'],
    ['fast', 'low'],
    ['minimal', 'low'],
    ['none', 'low'],
    ['high', 'high'],
    ['deep', 'high'],
    ['heavy', 'high'],
    ['ultra', 'ultra-code'],
    ['ultra-code', 'ultra-code'],
    ['ultracode', 'ultra-code'],
    ['max', 'ultra-code'],
    ['massive', 'ultra-code'],
    ['xhigh', 'ultra-code'],
    ['standard', 'standard'],
    ['medium', 'standard'],
    ['mid', 'standard'],
    ['', 'standard'],
    ['something-else', 'standard'],
  ];

  it.each(aliasCases)('normalises %s to %s', (input, expected) => {
    expect(normalizeEffortLevel(input)).toBe(expected);
  });

  it('falls back to standard for a missing value', () => {
    expect(normalizeEffortLevel(null)).toBe('standard');
    expect(normalizeEffortLevel(undefined)).toBe('standard');
  });

  it('trims, lowercases and turns underscores into hyphens', () => {
    expect(normalizeEffortLevel('  HIGH  ')).toBe('high');
    expect(normalizeEffortLevel('ULTRA_CODE')).toBe('ultra-code');
    expect(normalizeEffortLevel('Ultra-Code')).toBe('ultra-code');
  });
});

describe('provider reasoning mapping', () => {
  it('maps every level onto the provider vocabulary', () => {
    expect(mapEffortToProviderReasoning('low')).toBe('low');
    expect(mapEffortToProviderReasoning('standard')).toBe('medium');
    expect(mapEffortToProviderReasoning('high')).toBe('high');
    expect(mapEffortToProviderReasoning('ultra-code')).toBe('xhigh');
  });

  it('never asks a provider for no reasoning at all', () => {
    for (const level of EFFORT_LEVELS) {
      expect(mapEffortToProviderReasoning(level)).not.toBe('none');
    }
  });
});

describe('internal effort mapping', () => {
  it('maps every level onto the internal vocabulary', () => {
    expect(mapEffortToInternalEffort('low')).toBe('light');
    expect(mapEffortToInternalEffort('standard')).toBe('standard');
    expect(mapEffortToInternalEffort('high')).toBe('heavy');
    expect(mapEffortToInternalEffort('ultra-code')).toBe('heavy');
  });
});

describe('budget defaults', () => {
  it('carries the default budget of every level', () => {
    expect(EFFORT_BUDGET_DEFAULTS.low).toEqual({
      maxCents: 10,
      approvalRequiredAboveCents: 10,
      maxSubagents: 1,
      maxToolCalls: 6,
      maxContextWindows: 1,
      stopWhenExceeded: true,
    });
    expect(EFFORT_BUDGET_DEFAULTS.standard).toEqual({
      maxCents: 25,
      approvalRequiredAboveCents: 25,
      maxSubagents: 4,
      maxToolCalls: 20,
      maxContextWindows: 4,
      stopWhenExceeded: true,
    });
    expect(EFFORT_BUDGET_DEFAULTS.high).toEqual({
      maxCents: 75,
      approvalRequiredAboveCents: 25,
      maxSubagents: 12,
      maxToolCalls: 60,
      maxContextWindows: 12,
      stopWhenExceeded: true,
    });
    expect(EFFORT_BUDGET_DEFAULTS['ultra-code']).toEqual({
      maxCents: 150,
      approvalRequiredAboveCents: 25,
      maxSubagents: 30,
      maxToolCalls: 120,
      maxContextWindows: 30,
      stopWhenExceeded: true,
    });
  });
});

describe('budget resolution', () => {
  it('rounds an accepted ceiling to whole cents', () => {
    expect(resolveMaxCents('standard', 12.7)).toBe(13);
    expect(resolveMaxCents('standard', '40')).toBe(40);
    expect(resolveMaxCents('standard', ' 18.4 ')).toBe(18);
  });

  it('caps an accepted ceiling at the maximum', () => {
    expect(resolveMaxCents('low', 500_000)).toBe(MAX_EFFORT_BUDGET_CENTS);
    expect(resolveMaxCents('low', 100_000)).toBe(MAX_EFFORT_BUDGET_CENTS);
  });

  it('rejects a ceiling that is not a finite positive number', () => {
    expect(resolveMaxCents('standard', 0)).toBe(25);
    expect(resolveMaxCents('standard', -5)).toBe(25);
    expect(resolveMaxCents('standard', Number.NaN)).toBe(25);
    expect(resolveMaxCents('standard', Number.POSITIVE_INFINITY)).toBe(25);
    expect(resolveMaxCents('standard', 'not-a-number')).toBe(25);
    expect(resolveMaxCents('standard', '')).toBe(25);
    expect(resolveMaxCents('standard', null)).toBe(25);
    expect(resolveMaxCents('standard', undefined)).toBe(25);
  });

  it('keeps every other limit at the default of the level', () => {
    const budget = resolveEffortBudget('high', { maxCents: 30 });

    expect(budget.maxCents).toBe(30);
    expect(budget.approvalRequiredAboveCents).toBe(25);
    expect(budget.maxSubagents).toBe(12);
    expect(budget.maxToolCalls).toBe(60);
    expect(budget.maxContextWindows).toBe(12);
    expect(budget.stopWhenExceeded).toBe(true);
  });

  it('returns the untouched default budget when nothing is overridden', () => {
    expect(resolveEffortBudget('ultra-code')).toEqual(EFFORT_BUDGET_DEFAULTS['ultra-code']);
    expect(resolveEffortBudget('ultra-code', {})).toEqual(EFFORT_BUDGET_DEFAULTS['ultra-code']);
  });
});

describe('approval reasons', () => {
  it('asks for no approval on the quiet lanes', () => {
    expect(resolveEffortApproval('low', EFFORT_BUDGET_DEFAULTS.low)).toEqual({
      required: false,
      reasons: [],
    });
    expect(resolveEffortApproval('standard', EFFORT_BUDGET_DEFAULTS.standard)).toEqual({
      required: false,
      reasons: [],
    });
  });

  it('names the premium tier and the loud budget on the high lane', () => {
    expect(resolveEffortApproval('high', EFFORT_BUDGET_DEFAULTS.high)).toEqual({
      required: true,
      reasons: ['premium synthesis tier', 'budget above quiet lane'],
    });
  });

  it('names every reason on the ultra-code lane', () => {
    expect(resolveEffortApproval('ultra-code', EFFORT_BUDGET_DEFAULTS['ultra-code'])).toEqual({
      required: true,
      reasons: ['premium synthesis tier', 'large fanout route', 'budget above quiet lane'],
    });
  });

  it('raises the budget reason as soon as the ceiling passes the quiet lane', () => {
    const decision = resolveEffortApproval('standard', resolveEffortBudget('standard', { maxCents: 26 }));

    expect(decision.required).toBe(true);
    expect(decision.reasons).toEqual(['budget above quiet lane']);
  });

  it('keeps the budget quiet while the ceiling stays at the threshold', () => {
    const decision = resolveEffortApproval('standard', resolveEffortBudget('standard', { maxCents: 25 }));

    expect(decision.required).toBe(false);
    expect(decision.reasons).toEqual([]);
  });
});

describe('routing', () => {
  it('routes every level onto its model classes and features', () => {
    expect(EFFORT_ROUTINGS.low).toEqual({
      workerModelClass: 'cheap',
      synthesisModelClass: 'standard',
      dynamicWorkflows: false,
      agentTeams: false,
      subagents: false,
      reason: 'Use low effort for short answers, summaries and cheap first passes.',
    });
    expect(EFFORT_ROUTINGS.standard).toEqual({
      workerModelClass: 'cheap',
      synthesisModelClass: 'standard',
      dynamicWorkflows: false,
      agentTeams: false,
      subagents: true,
      reason: 'Use standard effort for normal daily tasks with bounded tool use.',
    });
    expect(EFFORT_ROUTINGS.high).toEqual({
      workerModelClass: 'standard',
      synthesisModelClass: 'premium',
      dynamicWorkflows: false,
      agentTeams: true,
      subagents: true,
      reason: 'Use high effort for deeper review, coding and multi-step synthesis.',
    });
    expect(EFFORT_ROUTINGS['ultra-code']).toEqual({
      workerModelClass: 'cheap',
      synthesisModelClass: 'premium',
      dynamicWorkflows: true,
      agentTeams: true,
      subagents: true,
      reason:
        'Use ultra-code for wide repository work: cheap fanout, governed synthesis and explicit budget.',
    });
  });

  it('returns the routing and the summary of a level', () => {
    expect(getEffortRouting('high')).toBe(EFFORT_ROUTINGS.high);
    expect(getEffortReasoningSummary('low')).toBe(
      'Short planning, minimal tool use and cheap model routing.',
    );
    expect(EFFORT_REASONING_SUMMARIES.standard).toBe(
      'Balanced planning, normal tool use and bounded subagent routing.',
    );
    expect(EFFORT_REASONING_SUMMARIES.high).toBe(
      'Deeper planning, agent-team review and premium synthesis behind approval.',
    );
    expect(EFFORT_REASONING_SUMMARIES['ultra-code']).toBe(
      'Wide parallel evidence gathering with cheap workers and governed final synthesis.',
    );
  });
});

describe('provider reasoning scale', () => {
  it('pins the default scale and the default cap', () => {
    expect(DEFAULT_REASONING_SCALE).toBe('medium');
    expect(DEFAULT_REASONING_SCALE_CAP).toBe('ultra');
  });

  it('honours a request as it was asked for', () => {
    const decision = decideReasoningScale('high');

    expect(decision.requested).toBe('high');
    expect(decision.scale).toBe('high');
    expect(decision.reason).toBe('as-requested');
  });

  it('falls back to the default when the request is unknown', () => {
    const decision = decideReasoningScale('turbo');

    expect(decision.requested).toBeNull();
    expect(decision.scale).toBe('medium');
    expect(decision.reason).toBe('fallback');
  });

  it('falls back for a missing request', () => {
    expect(decideReasoningScale(null).reason).toBe('fallback');
    expect(decideReasoningScale(undefined).scale).toBe('medium');
  });

  it('lowers a request that sits above the cap', () => {
    const decision = decideReasoningScale('ultra', 'high');

    expect(decision.requested).toBe('ultra');
    expect(decision.scale).toBe('high');
    expect(decision.reason).toBe('capped');
    expect(decision.cap).toBe('high');
  });

  it('never raises none', () => {
    expect(decideReasoningScale('none').scale).toBe('none');
    expect(decideReasoningScale('none').reason).toBe('as-requested');
    expect(decideReasoningScale('none', 'ultra').scale).toBe('none');
  });

  it('orders the scale from the weakest to the strongest', () => {
    expect(REASONING_SCALE_ORDER).toEqual([
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
      'ultra',
    ]);
    expect(rankReasoningScale('none')).toBeLessThan(rankReasoningScale('medium'));
    expect(rankReasoningScale('medium')).toBeLessThan(rankReasoningScale('ultra'));
  });

  it('reads a hyphenated request as its scale value', () => {
    const decision = decideReasoningScale('x-high');

    expect(decision.scale).toBe('xhigh');
    expect(decision.reason).toBe('as-requested');
  });

  it('keeps the reasoning scale apart from the effort ladder', () => {
    const scale: ProviderReasoningScale = 'minimal';

    expect(scale).not.toBe(normalizeEffortLevel('minimal'));
    expect(normalizeEffortLevel('minimal')).toBe('low');
  });
});

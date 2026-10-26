import { routeEffort } from '../../src/domain/execution/execution/EffortRouterService.js';

describe('EffortRouterService', () => {
  it('prefers an available API over browser and desktop routes', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'desktop-vision', kind: 'desktop', label: 'Vision desktop', available: true, confidence: 0.98, estimatedLatencyMs: 5000, estimatedCost: 0.8, mutation: true },
        { id: 'browser-dom', kind: 'browser', label: 'Browser DOM', available: true, confidence: 0.92, estimatedLatencyMs: 1200, estimatedCost: 0.3, mutation: true },
        { id: 'direct-api', kind: 'api', label: 'Direct API', available: true, confidence: 0.78, estimatedLatencyMs: 80, estimatedCost: 0.05, mutation: true },
      ],
      mutationRequested: true,
    });
    expect(decision.selected?.id).toBe('direct-api');
    expect(decision.receipt.scoredBy).toBe('capability-confidence-cost-policy');
  });

  it('uses script before browser when no API exists', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'browser', kind: 'browser', label: 'DOM', available: true, confidence: 0.99, estimatedLatencyMs: 1000, estimatedCost: 0.2, mutation: false },
        { id: 'script', kind: 'script', label: 'CLI script', available: true, confidence: 0.8, estimatedLatencyMs: 200, estimatedCost: 0.1, mutation: false },
      ],
    });
    expect(decision.selected?.id).toBe('script');
  });

  it('ignores unavailable capabilities and reports no route when all are unavailable', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'api', kind: 'api', label: 'API', available: false, confidence: 1, estimatedLatencyMs: 1, estimatedCost: 0, mutation: false },
        { id: 'browser', kind: 'browser', label: 'Browser', available: false, confidence: 1, estimatedLatencyMs: 1, estimatedCost: 0, mutation: false },
      ],
    });
    expect(decision.selected).toBeNull();
    expect(decision.explanation).toContain('No eligible');
    expect(decision.candidates.every((candidate) => !candidate.eligible)).toBe(true);
  });

  it('does not choose a blocked risk route', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'bank-api', kind: 'api', label: 'Bank API', available: true, confidence: 1, estimatedLatencyMs: 10, estimatedCost: 0, mutation: true },
        { id: 'bank-browser', kind: 'browser', label: 'Bank browser', available: true, confidence: 0.5, estimatedLatencyMs: 1000, estimatedCost: 0.5, mutation: true },
      ],
      riskCategory: 'banking-or-payment',
      mutationRequested: true,
      postureSource: { getPosture: () => 'blocked' },
    });
    expect(decision.selected).toBeNull();
    expect(decision.policy.blocked).toBe(true);
    expect(decision.candidates.every((candidate) => !candidate.eligible)).toBe(true);
  });

  it('reports approval without blocking the route when policy asks first', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'approved-api', kind: 'api', label: 'API', available: true, confidence: 0.9, estimatedLatencyMs: 10, estimatedCost: 0, mutation: true },
      ],
      riskCategory: 'banking-or-payment',
      mutationRequested: true,
      postureSource: { getPosture: () => 'approval' },
    });
    expect(decision.selected?.id).toBe('approved-api');
    expect(decision.policy.approvalRequired).toBe(true);
  });

  it('respects an explicit preferred route among eligible options', () => {
    const decision = routeEffort({
      candidates: [
        { id: 'api', kind: 'api', label: 'API', available: true, confidence: 1, estimatedLatencyMs: 10, estimatedCost: 0, mutation: false },
        { id: 'browser', kind: 'browser', label: 'Browser', available: true, confidence: 1, estimatedLatencyMs: 100, estimatedCost: 0.1, mutation: false },
      ],
      preferredKind: 'browser',
    });
    expect(decision.selected?.kind).toBe('browser');
  });
});

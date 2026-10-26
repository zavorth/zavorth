import {
  SESSION_EFFORT_ORDER,
  SessionEffortLadderService,
} from '../../../../src/domain/sessions/application/SessionEffortLadderService.js';
import { ZavorthEffortControlService } from '../../../../src/application/services/ZavorthEffortControlService.js';
import { buildOpenAiReasoningEffortBody } from '../../../../src/domain/providers/infrastructure/adapters/reasoningEffortPayload.js';

describe('SessionEffortLadderService', () => {
  it('defaults to null (standard) and steps through the ladder order', () => {
    const ladder = new SessionEffortLadderService();
    expect(ladder.getRequestedLevel('s1')).toBeNull();

    const up = ladder.step('s1', 'up');
    expect(up.requestedLevel).toBe('high');
    expect(ladder.getRequestedLevel('s1')).toBe('high');

    const upAgain = ladder.step('s1', 'up');
    expect(upAgain.requestedLevel).toBe('ultra-code');

    const down = ladder.step('s1', 'down');
    expect(down.requestedLevel).toBe('high');
  });

  it('clamps at both ends of the ladder', () => {
    const ladder = new SessionEffortLadderService();
    ladder.setRequestedLevel('s1', 'low');
    expect(ladder.step('s1', 'down').requestedLevel).toBe('low');
    ladder.setRequestedLevel('s1', 'ultra-code');
    expect(ladder.step('s1', 'up').requestedLevel).toBe('ultra-code');
  });

  it('keeps per-session overrides isolated and clear resets them', () => {
    const ladder = new SessionEffortLadderService();
    ladder.step('a', 'up');
    expect(ladder.getRequestedLevel('a')).toBe('high');
    expect(ladder.getRequestedLevel('b')).toBeNull();

    ladder.clear('a');
    expect(ladder.getRequestedLevel('a')).toBeNull();
  });

  it('climbs the full ladder with the provider vocabulary clamping xhigh to medium', () => {
    const ladder = new SessionEffortLadderService();
    ladder.setRequestedLevel('s1', 'low');

    const first = ladder.step('s1', 'up', { reasoningVocabulary: ['low', 'medium'] });
    expect(first.requestedLevel).toBe('standard');
    expect(first.providerReasoningEffort).toBe('medium');
    expect(first.clampedProviderEffort).toBe('medium');
    expect(first.clampedByCapabilities).toBe(false);

    ladder.step('s1', 'up', { reasoningVocabulary: ['low', 'medium'] });
    const top = ladder.step('s1', 'up', { reasoningVocabulary: ['low', 'medium'] });
    expect(top.requestedLevel).toBe('ultra-code');
    expect(top.providerReasoningEffort).toBe('xhigh');
    expect(top.clampedProviderEffort).toBe('medium');
    expect(top.clampedByCapabilities).toBe(true);

    expect(buildOpenAiReasoningEffortBody({ reasoningEffort: top.clampedProviderEffort ?? undefined }))
      .toEqual({ reasoning_effort: 'medium' });
  });

  it('reports no clamping when no vocabulary is supplied', () => {
    const ladder = new SessionEffortLadderService();
    const step = ladder.step('s1', 'up');
    expect(step.clampedProviderEffort).toBeNull();
    expect(step.clampedByCapabilities).toBe(false);
    expect(step.providerReasoningEffort).toBe('high');
  });

  it('effort control snapshots echo the session override context', () => {
    const service = new ZavorthEffortControlService();
    const ladder = new SessionEffortLadderService();
    ladder.setRequestedLevel('cli-main', 'high');
    const level = ladder.getRequestedLevel('cli-main');

    const snapshot = service.buildSnapshot({ sessionId: 'cli-main', level });
    expect(snapshot.session).toEqual({
      sessionId: 'cli-main',
      requestedLevel: 'high',
      source: 'session-override',
    });

    const plain = service.buildSnapshot({ level: 'low' });
    expect(plain.session).toBeNull();
  });

  it('exposes the canonical session effort order', () => {
    expect(SESSION_EFFORT_ORDER).toEqual(['low', 'standard', 'high', 'ultra-code']);
  });
});

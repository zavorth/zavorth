import {
  buildOpenAiReasoningEffortBody,
  buildAnthropicThinkingHint,
  normalizeEffort,
} from '../../src/domain/providers/infrastructure/adapters/reasoningEffortPayload.js';

describe('reasoningEffortPayload', () => {
  it('normalizes aliases including composer EffortPopover values', () => {
    expect(normalizeEffort('ultra')).toBe('xhigh');
    expect(normalizeEffort('Max')).toBe('xhigh');
    expect(normalizeEffort('standard')).toBe('medium');
    expect(normalizeEffort('High')).toBe('high');
    expect(normalizeEffort('Low')).toBe('low');
    expect(normalizeEffort('Off')).toBe('none');
    expect(normalizeEffort('Adaptive')).toBeNull();
    expect(normalizeEffort('default')).toBeNull();
  });

  it('builds openai body for non-none effort', () => {
    expect(buildOpenAiReasoningEffortBody({ reasoningEffort: 'high' })).toEqual({
      reasoning_effort: 'high',
    });
    expect(buildOpenAiReasoningEffortBody({ reasoningEffort: 'none' })).toEqual({});
    expect(buildOpenAiReasoningEffortBody({})).toEqual({});
  });

  it('builds anthropic thinking budget for deep efforts', () => {
    expect(buildAnthropicThinkingHint({ reasoningEffort: 'low' })).toBeNull();
    expect(buildAnthropicThinkingHint({ reasoningEffort: 'xhigh' })?.budget_tokens).toBe(16_000);
  });
});

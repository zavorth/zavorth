import { isPrefixStable, planCacheBreakpoints } from '../../../src/domain/providers/infrastructure/adapters/cache/PromptCachePlanner.js';
import {
  toAnthropicSystemBlocks,
  withAnthropicToolCacheBreakpoint,
} from '../../../src/domain/providers/infrastructure/utils/anthropicConversion.js';
import type { ChatMessage } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

function systemMessage(content: string, cacheBreakpoint?: boolean): ChatMessage {
  return { role: 'system', content, ...(cacheBreakpoint === true ? { cacheBreakpoint: true } : {}) };
}

describe('planCacheBreakpoints', () => {
  it('uses explicit markers when present', () => {
    const plan = planCacheBreakpoints([
      systemMessage('static head', true),
      { role: 'user', content: 'hi' },
    ]);
    expect(plan.marked).toEqual([0]);
    expect(plan.effective).toEqual([0]);
    expect(plan.prefixHash).toHaveLength(64);
  });

  it('defaults to the first system message', () => {
    const plan = planCacheBreakpoints([
      systemMessage('static head'),
      { role: 'user', content: 'hi' },
    ]);
    expect(plan.effective).toEqual([0]);
  });

  it('detects prefix stability across turns', () => {
    const first = planCacheBreakpoints([systemMessage('same head'), { role: 'user', content: 'one' }]);
    const second = planCacheBreakpoints([systemMessage('same head'), { role: 'user', content: 'two' }]);
    const changed = planCacheBreakpoints([systemMessage('other head'), { role: 'user', content: 'two' }]);
    expect(isPrefixStable(first, second)).toBe(true);
    expect(isPrefixStable(first, changed)).toBe(false);
    expect(isPrefixStable(null, second)).toBe(false);
  });
});

describe('toAnthropicSystemBlocks', () => {
  it('emits cache_control blocks when enabled', () => {
    const blocks = toAnthropicSystemBlocks([systemMessage('static head', true)], true);
    expect(blocks).toEqual([{ type: 'text', text: 'static head', cache_control: { type: 'ephemeral' } }]);
  });

  it('falls back to the legacy string when disabled', () => {
    expect(toAnthropicSystemBlocks([systemMessage('static head', true)], false)).toBe('static head');
  });

  it('returns empty string without system content', () => {
    expect(toAnthropicSystemBlocks([{ role: 'user', content: 'hi' }], true)).toBe('');
  });
});

describe('withAnthropicToolCacheBreakpoint', () => {
  it('pins only the last tool', () => {
    const pinned = withAnthropicToolCacheBreakpoint([{ name: 'a' }, { name: 'b' }]);
    expect(pinned[0]).toEqual({ name: 'a' });
    expect(pinned[1]).toEqual({ name: 'b', cache_control: { type: 'ephemeral' } });
  });

  it('leaves empty tool lists untouched', () => {
    expect(withAnthropicToolCacheBreakpoint([])).toEqual([]);
  });
});



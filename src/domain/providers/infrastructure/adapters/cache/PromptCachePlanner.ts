import crypto from 'node:crypto';
import type { ChatMessage } from '../../../domain/ports/ILanguageModelProvider.js';

export interface CacheBreakpointPlan {
  /** Message indices carrying an explicit cacheBreakpoint marker. */
  readonly marked: readonly number[];
  /** Effective breakpoint indices (marked, or first system message by default). */
  readonly effective: readonly number[];
  /** sha256 of the stable prefix (system content up to first breakpoint). */
  readonly prefixHash: string;
}

/**
 * PromptCachePlanner — provider-agnostic cache breakpoint planning.
 *
 * Stable-prefix strategy: never reorder or mutate the stable prefix; breakpoints
 * pin the immutable head (system instruction + tool catalog) so Anthropic,
 * DeepSeek and OpenAI can serve it from cache. This planner only observes:
 * it plans breakpoint positions and hashes the stable prefix so callers can
 * log stability turn-over-turn. Transports own the wire format.
 */
export function planCacheBreakpoints(messages: readonly ChatMessage[]): CacheBreakpointPlan {
  const marked: number[] = [];
  messages.forEach((message, index) => {
    if (message.cacheBreakpoint === true) marked.push(index);
  });
  let effective = [...marked];
  if (effective.length === 0) {
    const firstSystem = messages.findIndex((message) => message.role === 'system');
    if (firstSystem >= 0) effective = [firstSystem];
  }
  const head = effective.length > 0 ? Math.min(...effective) : -1;
  const prefixText =
    head >= 0
      ? messages
        .slice(0, head + 1)
        .filter((message) => message.role === 'system')
        .map((message) => String(message.content || ''))
        .join('\n')
      : '';
  return {
    marked,
    effective,
    prefixHash: crypto.createHash('sha256').update(prefixText, 'utf8').digest('hex'),
  };
}

export function isPrefixStable(previous: CacheBreakpointPlan | null, next: CacheBreakpointPlan): boolean {
  if (!previous) return false;
  return previous.prefixHash === next.prefixHash;
}

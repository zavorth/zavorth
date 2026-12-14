/**
 * Predictive completion engine.
 *
 * Local-first and off by default: the engine only reads a learned LRU of
 * completions the person already accepted plus the prompts this session
 * already holds. It makes no network or model calls, so enabling it cannot
 * leak a draft or spend tokens.
 */

export interface PredictiveCompletion {
  readonly suggestion: string;
  readonly source: 'memory' | 'history';
  readonly confidence: number;
}

export interface PredictiveInput {
  readonly prefix: string;
  readonly corpus?: readonly string[];
  readonly enabled?: boolean;
}

const STORAGE_KEY = 'zavorth.composer.predictive.enabled';
const LEARNED_LIMIT = 200;
const MIN_PREFIX_CHARS = 3;
const MAX_SUGGESTION_CHARS = 240;

const learned = new Map<string, string>();

function normalizePrefix(prefix: string): string {
  return prefix.replace(/\s+/g, ' ').trimStart().toLowerCase();
}

export function resetPredictiveLearning(): void {
  learned.clear();
}

export function learnedCompletionCount(): number {
  return learned.size;
}

export function isPredictiveCompletionEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPredictiveCompletionEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    // A locked storage profile keeps the feature off, never breaks typing.
    return;
  }
}

/**
 * Remember the continuation a person accepted. The prefix key is normalized
 * so casing and repeated spaces do not split the same habit in two.
 */
export function learnCompletion(prefix: string, accepted: string): void {
  const key = normalizePrefix(prefix);
  if (key.length < MIN_PREFIX_CHARS) return;
  const continuation = accepted.startsWith(prefix)
    ? accepted.slice(prefix.length)
    : accepted;
  if (!continuation.trim()) return;

  if (learned.has(key)) learned.delete(key);
  learned.set(key, continuation.slice(0, MAX_SUGGESTION_CHARS));
  while (learned.size > LEARNED_LIMIT) {
    const oldest = learned.keys().next().value;
    if (oldest === undefined) break;
    learned.delete(oldest);
  }
}

export function completeFromMemory(prefix: string): PredictiveCompletion | null {
  const key = normalizePrefix(prefix);
  if (key.length < MIN_PREFIX_CHARS) return null;
  const continuation = learned.get(key);
  if (!continuation) return null;
  return {
    suggestion: `${prefix}${continuation}`,
    source: 'memory',
    confidence: 0.9,
  };
}

export function completeFromHistory(
  prefix: string,
  corpus: readonly string[],
): PredictiveCompletion | null {
  const normalized = normalizePrefix(prefix);
  if (normalized.length < MIN_PREFIX_CHARS) return null;

  let best: string | null = null;
  for (let index = corpus.length - 1; index >= 0; index -= 1) {
    const candidate = corpus[index]?.trim();
    if (!candidate) continue;
    if (!normalizePrefix(candidate).startsWith(normalized)) continue;
    if (candidate.length <= prefix.length) continue;
    best = candidate;
    break;
  }

  if (!best) return null;
  return { suggestion: best, source: 'history', confidence: 0.55 };
}

/**
 * One resolver for both sources: memory wins because it encodes an explicit
 * acceptance, history is the fallback that costs nothing to compute.
 */
export function predictCompletion(input: PredictiveInput): PredictiveCompletion | null {
  if (!(input.enabled ?? isPredictiveCompletionEnabled())) return null;
  const prefix = input.prefix;
  if (prefix.trim().length < MIN_PREFIX_CHARS) return null;
  if (prefix.startsWith('/') || /(?:^|\s)@[\w./-]*$/.test(prefix)) return null;

  return completeFromMemory(prefix) ?? completeFromHistory(prefix, input.corpus ?? []);
}

/**
 * Typing cadence to debounce suggestions: fast typists get a longer quiet
 * window so the pill never chases a half-written word.
 */
export function predictiveDebounceMs(charsPerSecond: number): number {
  if (!Number.isFinite(charsPerSecond) || charsPerSecond <= 0) return 350;
  if (charsPerSecond >= 8) return 600;
  if (charsPerSecond >= 4) return 450;
  return 300;
}

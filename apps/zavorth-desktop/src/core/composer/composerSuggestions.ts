import { atom } from 'nanostores';

/**
 * Composer suggestion pills.
 *
 * Suggestions are scoped to the session they were offered for and never
 * survive an accepted pick. Two pills at most: the composer is a writing
 * surface, not a menu.
 */

export type ComposerSuggestionKind = 'completion' | 'prompt';

export interface ComposerSuggestion {
  readonly id: string;
  readonly provider: string;
  readonly text: string;
  readonly label?: string;
  readonly kind?: ComposerSuggestionKind;
}

export const MAX_COMPOSER_SUGGESTIONS = 2;

export const $composerSuggestionsBySession = atom<Readonly<Record<string, readonly ComposerSuggestion[]>>>({});

export function composerSuggestionKey(suggestion: Pick<ComposerSuggestion, 'id' | 'provider'>): string {
  return `${suggestion.provider}:${suggestion.id}`;
}

export function suggestionsForSession(
  sessionId: string | null | undefined,
): readonly ComposerSuggestion[] {
  if (!sessionId) return [];
  return $composerSuggestionsBySession.get()[sessionId] ?? [];
}

export function offerComposerSuggestions(
  sessionId: string | null | undefined,
  suggestions: readonly ComposerSuggestion[],
): void {
  if (!sessionId) return;
  const seen = new Set<string>();
  const accepted: ComposerSuggestion[] = [];
  for (const suggestion of suggestions) {
    const text = suggestion.text.trim();
    if (!text) continue;
    const key = composerSuggestionKey(suggestion);
    if (seen.has(key)) continue;
    seen.add(key);
    accepted.push({ ...suggestion, text });
    if (accepted.length >= MAX_COMPOSER_SUGGESTIONS) break;
  }

  const current = $composerSuggestionsBySession.get();
  if (accepted.length === 0) {
    if (!(sessionId in current)) return;
    const next = { ...current };
    delete next[sessionId];
    $composerSuggestionsBySession.set(next);
    return;
  }
  $composerSuggestionsBySession.set({ ...current, [sessionId]: accepted });
}

export function dismissComposerSuggestion(
  sessionId: string | null | undefined,
  suggestionKey: string,
): void {
  if (!sessionId) return;
  const current = $composerSuggestionsBySession.get()[sessionId];
  if (!current) return;
  const next = current.filter((item) => composerSuggestionKey(item) !== suggestionKey);
  offerComposerSuggestions(sessionId, next);
}

export function clearComposerSuggestions(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  const current = $composerSuggestionsBySession.get();
  if (!(sessionId in current)) return;
  const next = { ...current };
  delete next[sessionId];
  $composerSuggestionsBySession.set(next);
}

export function clearAllComposerSuggestions(): void {
  if (Object.keys($composerSuggestionsBySession.get()).length === 0) return;
  $composerSuggestionsBySession.set({});
}

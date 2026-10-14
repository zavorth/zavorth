/**
 * CanvasPreviewRegistry — resolution table mapping preview artifacts to
 * the first registered adapter that explicitly accepts their language
 * token (registration order = priority), with an optional fallback used
 * when no registered adapter matches. Language acceptance is
 * configuration declared by each adapter via its token set and matched
 * exactly — never via substring or pattern rules.
 */

import type { CanvasPreviewArtifact, ICanvasPreviewAdapter } from './ICanvasPreviewAdapter.js';

/** Normalizes a language token for exact matching (trim + lowercase). */
export function normalizePreviewLanguageToken(token: string): string {
  return token.trim().toLowerCase();
}

/** Exact-token membership test — deliberately NOT a substring or regex match. */
export function matchesPreviewLanguageToken(tokens: readonly string[], candidate: string): boolean {
  const normalizedCandidate = normalizePreviewLanguageToken(candidate);
  return tokens.some((token) => normalizePreviewLanguageToken(token) === normalizedCandidate);
}

export class CanvasPreviewRegistry {
  private readonly adapters: ICanvasPreviewAdapter[] = [];
  private fallback: ICanvasPreviewAdapter | null = null;

  /** Appends an adapter to the resolution chain (registration order = priority). */
  register(adapter: ICanvasPreviewAdapter): void {
    if (!this.adapters.includes(adapter)) {
      this.adapters.push(adapter);
    }
  }

  /** Registers the adapter used when no registered adapter resolves. */
  registerFallback(adapter: ICanvasPreviewAdapter): void {
    this.fallback = adapter;
  }

  /** First registered adapter accepting the artifact; the fallback; or null. Never throws. */
  resolve(artifact: CanvasPreviewArtifact): ICanvasPreviewAdapter | null {
    for (const adapter of this.adapters) {
      if (this.accepts(adapter, artifact)) {
        return adapter;
      }
    }
    if (this.fallback && this.accepts(this.fallback, artifact)) {
      return this.fallback;
    }
    return null;
  }

  /** Guards canRender behind try/catch — a hostile adapter cannot break resolution. */
  private accepts(adapter: ICanvasPreviewAdapter, artifact: CanvasPreviewArtifact): boolean {
    try {
      return adapter.canRender(artifact) === true;
    } catch {
      return false;
    }
  }
}

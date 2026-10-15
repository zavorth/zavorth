export type SemanticCapabilityDescriptor = {
  id: string;
  label: string;
  description: string;
  toolIds: readonly string[];
};

export type SemanticDescriptorMatch = {
  descriptor: SemanticCapabilityDescriptor;
  score: number;
};

/** Synchronous embedding function (offline hash backends qualify). */
export type SemanticEmbedder = (text: string) => number[] | null;

export type SemanticMatchOptions = {
  /** Minimum cosine similarity in [0,1] for a descriptor to match. */
  readonly threshold?: number;
  /** Maximum matches returned, by descending score. */
  readonly maxMatches?: number;
  /**
   * Minimum distinct shared tokens between request and descriptor. Guards
   * against single stopword collisions in short cross-language texts.
   */
  readonly minSharedTokens?: number;
};

function tokenizeLower(value: string): string[] {
  const normalized = String(value ?? '').toLowerCase();
  const tokens: string[] = [];
  let current = '';
  const flush = (): void => {
    if (current.length >= 2) tokens.push(current);
    current = '';
  };
  for (let index = 0; index < normalized.length; index += 1) {
    const code = normalized.charCodeAt(index);
    const isTokenChar = (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 95;
    if (isTokenChar) {
      current += normalized[index];
      if (current.length > 64) flush();
    } else {
      flush();
    }
  }
  flush();
  return tokens.slice(0, 512);
}

function countSharedTokens(queryTokens: ReadonlySet<string>, text: string): number {
  let shared = 0;
  const seen = new Set<string>();
  for (const token of tokenizeLower(text)) {
    if (!seen.has(token) && queryTokens.has(token)) {
      seen.add(token);
      shared += 1;
    }
  }
  return shared;
}

/**
 * Canonical cosine similarity over embedding vectors, shared by every
 * semantic ranking/matching surface (capability discovery, tool catalog).
 * Exported so downstream rankers reuse the exact same math as
 * `matchSemanticDescriptors`.
 */
export function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  const length = Math.min(left.length, right.length);
  if (length === 0) return 0;
  let dot = 0;
  let normLeft = 0;
  let normRight = 0;
  for (let index = 0; index < length; index += 1) {
    const a = left[index];
    const b = right[index];
    dot += a * b;
    normLeft += a * a;
    normRight += b * b;
  }
  if (normLeft === 0 || normRight === 0) return 0;
  return dot / (Math.sqrt(normLeft) * Math.sqrt(normRight));
}

/**
 * Matches capability descriptors against request text by embedding cosine
 * similarity — no keywords, no per-tool rules. New catalog entries and tools
 * are covered automatically through their label and description.
 */
export function matchSemanticDescriptors(
  text: string,
  descriptors: readonly SemanticCapabilityDescriptor[],
  embed: SemanticEmbedder,
  options: SemanticMatchOptions = {},
): SemanticDescriptorMatch[] {
  const trimmed = String(text ?? '').trim();
  if (!trimmed || descriptors.length === 0) return [];
  const threshold = options.threshold ?? 0.04;
  const maxMatches = options.maxMatches ?? 6;
  const minSharedTokens = options.minSharedTokens ?? 2;
  const queryTokens = new Set(tokenizeLower(trimmed));
  let queryVector: number[] | null = null;
  try {
    queryVector = embed(trimmed);
  } catch {
    return [];
  }
  if (!queryVector || queryVector.length === 0) return [];
  const matches: SemanticDescriptorMatch[] = [];
  for (const descriptor of descriptors) {
    if (descriptor.toolIds.length === 0) continue;
    const descriptorText = `${descriptor.label}. ${descriptor.description}`;
    if (countSharedTokens(queryTokens, descriptorText) < minSharedTokens) continue;
    let descriptorVector: number[] | null = null;
    try {
      descriptorVector = embed(descriptorText);
    } catch {
      continue;
    }
    if (!descriptorVector || descriptorVector.length === 0) continue;
    const score = cosineSimilarity(queryVector, descriptorVector);
    if (score >= threshold) {
      matches.push({ descriptor, score });
    }
  }
  matches.sort((left, right) => right.score - left.score);
  return matches.slice(0, Math.max(1, maxMatches));
}

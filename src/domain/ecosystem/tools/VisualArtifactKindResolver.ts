import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  classifyVisualArtifactKind,
  hasAmbiguousStructure,
  type VisualArtifactKind,
  type VisualArtifactKindInput,
} from './VisualArtifactKindJudge.js';
import { logger } from '../../../logger.js';

/**
 * VisualArtifactKindResolver — tier-2 kind escalation for payloads the
 * structural judge cannot classify (verdict `document` with ambiguous
 * structure). The LLM acts strictly as a PROPOSER: its proposal is only
 * accepted when it survives schema validation and the confidence gate, and
 * it can never override structural evidence (a `chart`/`table`/... verdict
 * from tier 1 is returned as-is). Every failure mode degrades to
 * `document`, which renders any payload safely.
 *
 * Guarantees:
 * - the returned value is always a valid governed kind (Zod boundary check);
 * - the same input yields the same verdict within a process (content-hash
 *   verdict cache), keeping the runtime deterministic;
 * - an absent or failing client simply skips the tier (no throw).
 */

export interface VisualArtifactKindClient {
  chat(messages: ReadonlyArray<{ role: 'system' | 'user'; content: string }>): Promise<{ content: string }>;
}

export interface VisualArtifactKindResolverOptions {
  client?: VisualArtifactKindClient | null;
  confidenceThreshold?: number;
}

const PROPOSAL_SCHEMA = z.object({
  kind: z.enum(['chart', 'table', 'form_approval', 'code_preview', 'document']),
  confidence: z.number().min(0).max(1),
});

const DEFAULT_CONFIDENCE_THRESHOLD = 0.7;

const SYSTEM_PROMPT = [
  'You are a strict classifier for visual artifact presentation kinds.',
  'Choose exactly one kind that best matches the payload:',
  '"chart" (numeric series or trends), "table" (tabular records),',
  '"form_approval" (review or sign-off workflow), "code_preview" (source code),',
  '"document" (plain prose). Respond with STRICT JSON only:',
  '{"kind": "<one of the five>", "confidence": <number between 0 and 1>}.',
  'No prose, no markdown fences, no explanations.',
].join(' ');

/** Tolerant JSON extraction: direct parse first, then the widest `{...}` slice. */
function extractJsonObject(content: string): unknown {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch (error) { logger.debug('fall through to the tolerant slice', error); }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch (error) { logger.debug('no parseable JSON object in the completion', error); }
  }
  return null;
}

export class VisualArtifactKindResolver {
  private readonly client: VisualArtifactKindClient | null;
  private readonly confidenceThreshold: number;
  private readonly cache = new Map<string, VisualArtifactKind>();

  public constructor(options: VisualArtifactKindResolverOptions = {}) {
    this.client = options.client ?? null;
    this.confidenceThreshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
  }

  public async resolveKind(input: VisualArtifactKindInput): Promise<VisualArtifactKind> {
    const structural = classifyVisualArtifactKind(input);
    if (structural !== 'document') {
      return structural;
    }
    if (!this.client || !hasAmbiguousStructure(input.nodes)) {
      return 'document';
    }

    const cacheKey = createHash('sha256')
      .update(`${input.title}\u0000${JSON.stringify(input.nodes)}`)
      .digest('hex');
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const verdict = await this.proposeWithClient(input);
    this.cache.set(cacheKey, verdict);
    return verdict;
  }

  private async proposeWithClient(input: VisualArtifactKindInput): Promise<VisualArtifactKind> {
    try {
      const completion = await this.client?.chat([
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify({ title: input.title, nodes: input.nodes }) },
      ]);
      if (!completion?.content) {
        return 'document';
      }
      const parsed = PROPOSAL_SCHEMA.safeParse(extractJsonObject(completion.content));
      if (!parsed.success || parsed.data.confidence < this.confidenceThreshold) {
        return 'document';
      }
      return parsed.data.kind;
    } catch (error) {
      logger.error('[VisualArtifactKindResolver] tier-2 proposal failed; keeping document:', error);
      return 'document';
    }
  }
}

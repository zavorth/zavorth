import { z } from 'zod';

/**
 * Universal separator normalizer regex for persona pipeline chains.
 * Matches ASCII arrows (->), Unicode arrows (→), em-dashes (—), and en-dashes (–)
 * surrounded by optional whitespace.
 */
export const PIPELINE_SEPARATOR_NORMALIZER_REGEX = /\s*(?:->|→|—|–)\s*/g;

/**
 * Normalizes any supported pipeline arrow or dash separator to the canonical ' -> '.
 */
export function normalizePipelineSeparators(input: string): string {
  return input.replace(PIPELINE_SEPARATOR_NORMALIZER_REGEX, ' -> ');
}

/**
 * Schema enforcing at least two non-empty stage tokens in a pipeline chain.
 */
export const PipelineGrammarSchema = z.object({
  chain: z.array(z.string().min(1)).min(2),
});

export type PipelineGrammar = z.infer<typeof PipelineGrammarSchema>;

/**
 * Parses a pipeline command string into an ordered array of persona IDs.
 *
 * Normalizes arrows and dashes, strips leading '@' from stage tokens,
 * and validates the syntax against PipelineGrammarSchema.
 *
 * CRUCIAL CAVEAT: When `validPersonaIds` is provided, every segment must
 * exist in `validPersonaIds`. If any segment does not match a known persona,
 * returns null. This prevents conversational sentences containing em-dashes
 * or en-dashes from falsely triggering agent execution pipelines.
 */
export function parsePipelineCommand(
  input: string,
  validPersonaIds?: Set<string>,
): string[] | null {
  const normalized = normalizePipelineSeparators(input);
  const parts = normalized
    .split(' -> ')
    .map((p) => p.trim().replace(/^@+/, ''))
    .filter(Boolean);

  const parsed = PipelineGrammarSchema.safeParse({ chain: parts });
  if (!parsed.success) {
    return null;
  }

  if (validPersonaIds && !parsed.data.chain.every((id) => validPersonaIds.has(id))) {
    return null;
  }

  return parsed.data.chain;
}

export interface ParsedPipelineStage {
  personaId: string;
  stagePrompt: string;
}

/**
 * Parses a pipeline string into structured stages with persona IDs and stage prompts.
 * Example: "@researcher find auth bugs -> @executor fix them"
 * Returns null if syntax is invalid or if validPersonaIds is provided and any segment ID is unknown.
 */
export function parsePipelineChainWithPrompts(
  input: string,
  validPersonaIds?: Set<string>,
): ParsedPipelineStage[] | null {
  const normalized = normalizePipelineSeparators(input);
  const parts = normalized.split(' -> ').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) {
    return null;
  }

  const stages: ParsedPipelineStage[] = [];
  for (const part of parts) {
    const match = part.match(/^@?([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
    if (!match || !match[1]) {
      return null;
    }
    const personaId = match[1].toLowerCase();
    const stagePrompt = match[2]?.trim() || '';

    if (validPersonaIds && !validPersonaIds.has(personaId)) {
      return null;
    }

    stages.push({ personaId, stagePrompt });
  }

  return stages;
}

/**
 * Extracts unique persona @mentions from a text message and returns them
 * alongside the stripped text content.
 */
export function extractPersonaMentions(text: string): {
  mentions: string[];
  strippedText: string;
} {
  const MENTION_REGEX = /(?:^|\s)@([a-zA-Z0-9_-]+)/g;
  const mentionsSet = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = MENTION_REGEX.exec(text)) !== null) {
    if (match[1]) {
      mentionsSet.add(match[1]);
    }
  }

  const strippedText = text
    .replace(MENTION_REGEX, ' ')
    .trim()
    .replace(/\s{2,}/g, ' ');

  return {
    mentions: Array.from(mentionsSet),
    strippedText,
  };
}

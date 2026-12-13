import type { RecalledMemoryRef, ToolCallExecution } from './types';

const MEMORY_TOOL_PATTERN = /memory|recall|mnemos|knowledge_graph|decision/i;
const MAX_TURN_MEMORIES = 12;

export interface MemoryInspectableMessage {
  readonly recalledMemories?: readonly RecalledMemoryRef[] | undefined;
  readonly toolCalls?: readonly ToolCallExecution[] | undefined;
}

/**
 * Extracts visible memory references used in an assistant turn from explicit
 * `recalledMemories` metadata and any memory-recall tool executions.
 */
export function extractTurnMemories(
  message: MemoryInspectableMessage,
): readonly RecalledMemoryRef[] {
  const results: RecalledMemoryRef[] = [];
  const seen = new Set<string>();

  for (const ref of message.recalledMemories ?? []) {
    const summary = ref.summary.trim();
    if (!summary) continue;
    const key = ref.id || summary.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ ...ref, summary });
    if (results.length >= MAX_TURN_MEMORIES) return results;
  }

  for (const tc of message.toolCalls ?? []) {
    if (results.length >= MAX_TURN_MEMORIES) break;
    if (!MEMORY_TOOL_PATTERN.test(tc.toolName)) continue;
    const rawQuery = tc.args?.query ?? tc.args?.topic ?? tc.args?.key;
    const summary =
      typeof rawQuery === 'string' && rawQuery.trim().length > 0
        ? rawQuery.trim()
        : tc.result && tc.result.trim().length > 0
          ? tc.result.trim().slice(0, 120)
          : tc.toolName;
    const key = tc.id || summary.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: tc.id,
      summary,
      source: tc.toolName,
    });
  }

  return results;
}

/**
 * Applies the canonical `/deepresearch` command prefix when Deep Research mode
 * is active and the user has not already typed an explicit slash command.
 */
export function applyDeepResearchPrefix(prompt: string, isDeepResearchActive: boolean): string {
  const trimmed = prompt.trim();
  if (!isDeepResearchActive || trimmed.length === 0) return prompt;
  if (trimmed.startsWith('/')) return prompt;
  return `/deepresearch ${trimmed}`;
}

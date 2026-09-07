/**
 * Tool outcome derived from result text.
 *
 * Tool messages carry no status field, so success is the default and only an
 * explicit failure signal flips the outcome. Shared by the thread renderer
 * and analytics so both surfaces agree on what "failed" means.
 */

export type ToolOutcome = 'success' | 'error';

const TOOL_FAILURE_PATTERN = /\b(error|failed|failure)\b/i;

export function resolveToolStatus(content: string | undefined | null): ToolOutcome {
  return TOOL_FAILURE_PATTERN.test(content || '') ? 'error' : 'success';
}

/**
 * Domain model and stacking rules for the Composer Status Stack (§7.1).
 *
 * Preserved legacy invariants:
 * 1. Groups start collapsed except `todos`.
 * 2. Error banner touches the top border of the stack with no blank gap.
 * 3. File/preview links stay at the bottom of the stack, below queue and all status groups.
 * 4. Nested scroll uses `overscroll-behavior-y: contain` on outer edge and `auto` on nested lists.
 * 5. Nesting indentation step is `0.25rem` per depth level.
 */

export type StatusGroupKind = 'error' | 'todos' | 'subagents' | 'queue' | 'files';

export interface StatusStackItem {
  readonly id: string;
  readonly label: string;
  readonly status?: 'pending' | 'running' | 'done' | 'error' | 'cancelled';
  readonly depth?: number;
  readonly href?: string;
}

export interface StatusStackGroup {
  readonly kind: StatusGroupKind;
  readonly title: string;
  readonly items: readonly StatusStackItem[];
  readonly collapsed?: boolean;
  /**
   * Header counter override. Todos use "done/total" so the group answers
   * progress at a glance instead of repeating the item count.
   */
  readonly summary?: string;
}

export const STATUS_STACK_NESTING_STEP_REM = 0.25;

const GROUP_PRIORITY: Record<StatusGroupKind, number> = {
  error: 0,
  todos: 1,
  subagents: 2,
  queue: 3,
  files: 4,
};

/**
 * Rule 1: All status stack groups start collapsed except `todos`.
 */
export function defaultCollapsedForKind(kind: StatusGroupKind): boolean {
  return kind !== 'todos';
}

/**
 * Rules 2 & 3: Errors sit flush at the top (priority 0); file/preview links sit
 * at the bottom below `queue` and all other status groups (priority 4).
 */
export function orderStatusStackGroups(
  groups: readonly StatusStackGroup[],
): readonly StatusStackGroup[] {
  return [...groups]
    .filter((group) => Array.isArray(group.items) && group.items.length > 0)
    .sort((a, b) => GROUP_PRIORITY[a.kind] - GROUP_PRIORITY[b.kind])
    .map((group) => ({
      ...group,
      collapsed: group.collapsed ?? defaultCollapsedForKind(group.kind),
    }));
}

/**
 * Rule 5: Each nesting level indents by `0.25rem`.
 */
export function computeNestingIndentRem(depth: number): number {
  if (!Number.isFinite(depth) || depth <= 0) return 0;
  return depth * STATUS_STACK_NESTING_STEP_REM;
}

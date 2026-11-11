/** How much freedom a subagent scope grants to a delegated agent. */
export type SkillScopeMode = 'blocked' | 'read_only' | 'tool_limited' | 'workspace_patch';

/** The capability scope handed to a delegated agent. */
export interface SkillScope {
  readonly mode: SkillScopeMode;
  readonly allowedTools: readonly string[];
  readonly allowedPaths: readonly string[];
  readonly deniedPaths: readonly string[];
}

/** The fields a caller supplies to build a scoped agent. */
export interface SkillScopeInput {
  readonly mode: Exclude<SkillScopeMode, 'blocked'>;
  readonly allowedTools?: readonly string[] | undefined;
  readonly allowedPaths?: readonly string[] | undefined;
  readonly deniedPaths?: readonly string[] | undefined;
}

/** A tool call that a scope is asked to judge. */
export interface SkillToolCall {
  readonly toolId: string;
  readonly writes: boolean;
  readonly targetPath?: string | undefined;
}

/** The verdict of a scope on a tool call. */
export type SkillScopeOutcome =
  | 'permitted'
  | 'scope-blocked'
  | 'read-only-scope'
  | 'tool-not-allowed'
  | 'path-denied'
  | 'write-outside-allowed-paths'
  | 'write-without-target';

/** The decision of a scope on a tool call. */
export interface SkillScopeDecision {
  readonly permitted: boolean;
  readonly outcome: SkillScopeOutcome;
}

/**
 * Builds the scope of an agent that may not do anything at all.
 *
 * @returns A blocked scope with no tools and no paths.
 */
export function createBlockedSkillScope(): SkillScope {
  return { mode: 'blocked', allowedTools: [], allowedPaths: [], deniedPaths: [] };
}

/**
 * Builds a scoped agent definition.
 *
 * @param input - The mode and the allowances of the scope.
 * @returns A complete skill scope.
 */
export function createScopedSkillScope(input: SkillScopeInput): SkillScope {
  return {
    mode: input.mode,
    allowedTools: input.allowedTools ?? [],
    allowedPaths: input.allowedPaths ?? [],
    deniedPaths: input.deniedPaths ?? [],
  };
}

/**
 * Normalises a path so that scopes compare paths the same way.
 *
 * @param path - The path to normalise.
 * @returns The normalised path, without a trailing separator.
 */
function normalizeScopePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

/**
 * Tells whether a path sits inside a root path.
 *
 * @param path - The path being judged.
 * @param root - The root the path must sit in.
 * @returns `true` when the path is the root itself or lives below it.
 */
function isWithinScopePath(path: string, root: string): boolean {
  const normalizedPath = normalizeScopePath(path);
  const normalizedRoot = normalizeScopePath(root);
  if (normalizedRoot === '') {
    return false;
  }
  return normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`);
}

/**
 * Decides whether a scope permits a tool call.
 *
 * The rules follow the mode:
 * - `blocked` denies everything;
 * - `read_only` denies every tool;
 * - `tool_limited` denies a tool that is not on the allow list;
 * - `workspace_patch` denies a write that lands outside the allowed paths,
 *   and denies a write that does not name a target at all.
 *
 * A denied path is refused in every mode, whatever the tool is.
 *
 * @param scope - The scope that judges the call.
 * @param call - The tool call being judged.
 * @returns The decision and the outcome that produced it.
 */
export function evaluateSkillScope(scope: SkillScope, call: SkillToolCall): SkillScopeDecision {
  if (scope.mode === 'blocked') {
    return { permitted: false, outcome: 'scope-blocked' };
  }

  if (scope.mode === 'read_only') {
    return { permitted: false, outcome: 'read-only-scope' };
  }

  const targetPath = call.targetPath;
  if (targetPath !== undefined) {
    const denied = scope.deniedPaths.some((deniedPath) =>
      isWithinScopePath(targetPath, deniedPath),
    );
    if (denied) {
      return { permitted: false, outcome: 'path-denied' };
    }
  }

  if (scope.mode === 'tool_limited') {
    if (!scope.allowedTools.includes(call.toolId)) {
      return { permitted: false, outcome: 'tool-not-allowed' };
    }
    return { permitted: true, outcome: 'permitted' };
  }

  if (scope.allowedTools.length > 0 && !scope.allowedTools.includes(call.toolId)) {
    return { permitted: false, outcome: 'tool-not-allowed' };
  }

  if (call.writes) {
    if (targetPath === undefined) {
      return { permitted: false, outcome: 'write-without-target' };
    }
    const allowed = scope.allowedPaths.some((allowedPath) =>
      isWithinScopePath(targetPath, allowedPath),
    );
    if (!allowed) {
      return { permitted: false, outcome: 'write-outside-allowed-paths' };
    }
  }

  return { permitted: true, outcome: 'permitted' };
}

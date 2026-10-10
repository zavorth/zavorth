export const DEFAULT_MAX_SUBAGENT_DEPTH = 3;

export type SubagentDepthGateStatus = 'allowed' | 'depth_exceeded';

export interface SubagentDepthDecision {
  allowed: boolean;
  status: SubagentDepthGateStatus;
  currentDepth: number;
  maxDepth: number;
  remainingDepth: number;
  path: string[];
  reason: string;
}

export interface SubagentDepthGateInput {
  maxDepth?: number | null;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

export class SubagentDepthGate {
  private readonly maxDepth: number;

  constructor(input: SubagentDepthGateInput = {}) {
    this.maxDepth = nonNegativeInteger(input.maxDepth, DEFAULT_MAX_SUBAGENT_DEPTH);
  }

  public getMaxDepth(): number {
    return this.maxDepth;
  }

  public evaluate(currentDepth: number, currentPath: readonly string[] = []): SubagentDepthDecision {
    const normalizedDepth = nonNegativeInteger(currentDepth, 0);
    const path = currentPath.map((entry) => normalizeText(entry)).filter(Boolean);
    const nextDepth = normalizedDepth + 1;
    const remainingDepth = Math.max(0, this.maxDepth - nextDepth);

    if (nextDepth > this.maxDepth) {
      return {
        allowed: false,
        status: 'depth_exceeded',
        currentDepth: normalizedDepth,
        maxDepth: this.maxDepth,
        remainingDepth: 0,
        path,
        reason: `Subagent delegation depth ${nextDepth} exceeds maximum allowed depth of ${this.maxDepth}.`,
      };
    }

    return {
      allowed: true,
      status: 'allowed',
      currentDepth: nextDepth,
      maxDepth: this.maxDepth,
      remainingDepth,
      path,
      reason: `Delegation permitted at depth ${nextDepth} of ${this.maxDepth}.`,
    };
  }

  public createChildInvocation(
    parentId: string,
    parentDepth: number,
    roleId: string,
    parentPath: readonly string[] = [],
  ): {
    decision: SubagentDepthDecision;
    childDepth: number;
    childPath: string[];
  } {
    const cleanParentId = normalizeText(parentId) || 'root';
    const cleanRoleId = normalizeText(roleId) || 'subagent';
    const baseCleanPath = parentPath.map((entry) => normalizeText(entry)).filter(Boolean);
    const pathWithParent = baseCleanPath.includes(cleanParentId)
      ? baseCleanPath
      : [...baseCleanPath, cleanParentId];

    const decision = this.evaluate(parentDepth, pathWithParent);
    const childPath = [...pathWithParent, cleanRoleId];

    return {
      decision,
      childDepth: decision.currentDepth,
      childPath,
    };
  }
}

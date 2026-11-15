import { createHash } from 'node:crypto';
import {
  createSubagentApprovalBoundary,
  type SubagentApprovalBoundary,
  type SubagentApprovalBoundaryInput,
} from '../../infrastructure/agent/subagents/SubagentApprovalBoundary.js';
import { SubagentDepthGate } from '../../infrastructure/agent/subagents/SubagentDepthGate.js';
import {
  createSubagentBudget,
  type SubagentBudget,
  type SubagentBudgetInput,
} from '../../infrastructure/agent/subagents/SubagentBudget.js';
import {
  createSubagentCapabilityScope,
  type SubagentCapabilityScope,
} from '../../infrastructure/agent/subagents/SubagentCapabilityScope.js';
import {
  createSubagentResultReceipt,
  type SubagentResultReceipt,
} from '../../infrastructure/agent/subagents/SubagentResultReceipt.js';

export type NestedSubagentStatus =
  | 'spawning'
  | 'running'
  | 'paused'
  | 'merging'
  | 'completed'
  | 'cancelled'
  | 'failed';

export type NestedSubagentBudgetInput = SubagentBudgetInput & {
  readonly maxTurns?: number;
  readonly maxTokens?: number;
};

function createNestedSubagentBudget(input: NestedSubagentBudgetInput): SubagentBudget {
  const { maxTurns, maxTokens, ...canonicalBudget } = input;
  return createSubagentBudget({
    ...canonicalBudget,
    metadata: {
      ...(canonicalBudget.metadata ?? {}),
      ...(maxTurns === undefined ? {} : { requestedMaxTurns: maxTurns }),
      ...(maxTokens === undefined ? {} : { requestedMaxTokens: maxTokens }),
    },
  });
}

export interface NestedSubagentSpec {
  readonly roleId: string;
  readonly goal: string;
  readonly allowedTools?: readonly string[];
  readonly maxDepth?: number;
  readonly budget?: NestedSubagentBudgetInput;
  readonly boundary?: Partial<SubagentApprovalBoundaryInput>;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface NestedSubagentNode {
  readonly id: string;
  readonly sessionId: string;
  readonly parentId: string | null;
  readonly depth: number;
  readonly roleId: string;
  readonly goal: string;
  status: NestedSubagentStatus;
  readonly boundary: SubagentApprovalBoundary;
  readonly budget: SubagentBudget;
  readonly scope: SubagentCapabilityScope;
  readonly children: NestedSubagentNode[];
  readonly startTime: number;
  endTime?: number;
  output?: unknown;
  receipt?: SubagentResultReceipt;
  pauseReason?: string;
  cancelReason?: string;
}

export type NestedSubagentTreeListener = (
  event: 'spawned' | 'status_changed' | 'merged' | 'cancelled',
  node: NestedSubagentNode,
) => void;

export class NestedSubagentSessionTreeService {
  private readonly depthGate: SubagentDepthGate;
  private readonly nodes: Map<string, NestedSubagentNode> = new Map();
  private readonly rootSessions: Map<string, string[]> = new Map(); // rootSessionId -> root node IDs
  private readonly listeners: Set<NestedSubagentTreeListener> = new Set();

  public constructor(maxDepth = 3) {
    this.depthGate = new SubagentDepthGate({ maxDepth });
  }

  public spawnRootSubagent(
    rootSessionId: string,
    spec: NestedSubagentSpec,
  ): NestedSubagentNode {
    return this.spawnChildInternal(rootSessionId, null, 0, spec);
  }

  public spawnChildSubagent(
    parentId: string,
    spec: NestedSubagentSpec,
  ): NestedSubagentNode {
    const parentNode = this.nodes.get(parentId);
    if (!parentNode) {
      throw new Error(`Parent subagent '${parentId}' does not exist.`);
    }

    if (parentNode.status === 'cancelled' || parentNode.status === 'failed') {
      throw new Error(`Cannot spawn child under parent '${parentId}' with status '${parentNode.status}'.`);
    }

    const nextDepth = parentNode.depth + 1;
    const parentPath = this.getNodeAncestry(parentId).map((n) => n.id);
    const depthDecision = this.depthGate.evaluate(parentNode.depth, parentPath);

    if (!depthDecision.allowed) {
      throw new Error(depthDecision.reason);
    }

    const childNode = this.spawnChildInternal(
      parentNode.sessionId,
      parentId,
      nextDepth,
      spec,
    );
    parentNode.children.push(childNode);
    return childNode;
  }

  private spawnChildInternal(
    parentSessionId: string,
    parentId: string | null,
    depth: number,
    spec: NestedSubagentSpec,
  ): NestedSubagentNode {
    const id = `subagent_${createHash('sha256')
      .update(`${parentSessionId}:${spec.roleId}:${Date.now()}:${Math.random()}`)
      .digest('hex')
      .slice(0, 12)}`;
    const sessionId = `session_${id}`;

    const scope = createSubagentCapabilityScope({
      roleId: spec.roleId,
      allowedTools: spec.allowedTools ?? [],
      mode: (spec.allowedTools?.length ?? 0) > 0 ? 'supervised' : 'read_only',
    });

    const budget = createNestedSubagentBudget(spec.budget ?? { maxTurns: 10, maxTokens: 50_000 });

    const boundary = createSubagentApprovalBoundary({
      scope,
      budget,
      requiresApproval: spec.boundary?.requiresApproval ?? false,
      approvalReason: spec.boundary?.approvalReason ?? `Execution boundary for ${spec.roleId}`,
      risk: spec.boundary?.risk ?? 'safe',
    });

    const node: NestedSubagentNode = {
      id,
      sessionId,
      parentId,
      depth,
      roleId: spec.roleId,
      goal: spec.goal,
      status: 'running',
      boundary,
      budget,
      scope,
      children: [],
      startTime: Date.now(),
    };

    this.nodes.set(id, node);

    if (!parentId) {
      const existing = this.rootSessions.get(parentSessionId) ?? [];
      existing.push(id);
      this.rootSessions.set(parentSessionId, existing);
    }

    this.notify('spawned', node);
    return node;
  }

  public getNode(id: string): NestedSubagentNode | undefined {
    return this.nodes.get(id);
  }

  public pauseSubagent(id: string, reason = 'Operator paused subagent'): boolean {
    const node = this.nodes.get(id);
    if (!node || node.status !== 'running') {
      return false;
    }
    node.status = 'paused';
    node.pauseReason = reason;
    this.notify('status_changed', node);
    return true;
  }

  public resumeSubagent(id: string): boolean {
    const node = this.nodes.get(id);
    if (!node || node.status !== 'paused') {
      return false;
    }
    node.status = 'running';
    node.pauseReason = undefined;
    this.notify('status_changed', node);
    return true;
  }

  public cancelSubagent(id: string, reason = 'Operator cancelled subagent'): boolean {
    const node = this.nodes.get(id);
    if (!node) {
      return false;
    }

    const cancelRecursive = (target: NestedSubagentNode): void => {
      if (target.status !== 'completed' && target.status !== 'cancelled') {
        target.status = 'cancelled';
        target.cancelReason = reason;
        target.endTime = Date.now();
        this.notify('cancelled', target);
      }
      for (const child of target.children) {
        cancelRecursive(child);
      }
    };

    cancelRecursive(node);
    return true;
  }

  public mergeSubagent(
    id: string,
    output?: unknown,
    artifacts: string[] = [],
  ): SubagentResultReceipt {
    const node = this.nodes.get(id);
    if (!node) {
      throw new Error(`Subagent '${id}' not found.`);
    }

    if (node.status === 'cancelled') {
      throw new Error(`Cannot merge cancelled subagent '${id}'.`);
    }

    // Cancel any still-running children before final merge
    for (const child of node.children) {
      if (child.status === 'running' || child.status === 'paused') {
        this.cancelSubagent(child.id, 'Parent merged before child finished');
      }
    }

    node.status = 'completed';
    node.endTime = Date.now();
    node.output = output;

    const receipt = createSubagentResultReceipt({
      id: `receipt_${node.id}`,
      roleId: node.roleId,
      status: 'completed',
      summary: `Subagent ${node.roleId} successfully achieved goal: ${node.goal}`,
      scope: node.scope,
      budget: node.budget,
      approvalBoundary: node.boundary,
      artifacts,
    });

    node.receipt = receipt;
    this.notify('merged', node);
    return receipt;
  }

  public getTreeForSession(rootSessionId: string): readonly NestedSubagentNode[] {
    const rootIds = this.rootSessions.get(rootSessionId) ?? [];
    return rootIds
      .map((id) => this.nodes.get(id))
      .filter((n): n is NestedSubagentNode => n !== undefined);
  }

  public renderAsciiTree(rootSessionId: string): string {
    const roots = this.getTreeForSession(rootSessionId);
    if (roots.length === 0) {
      return 'No active subagents for session.';
    }

    const lines: string[] = [`Session: ${rootSessionId}`];

    const formatNode = (node: NestedSubagentNode, prefix: string, isLast: boolean): void => {
      const branch = isLast ? '└── ' : '├── ';
      const statusIcon =
        node.status === 'completed' ? '✓'
        : node.status === 'running' ? '●'
        : node.status === 'paused' ? '❚❚'
        : node.status === 'cancelled' ? '✕'
        : '?';

      lines.push(`${prefix}${branch}[${statusIcon}] ${node.roleId} (${node.id.slice(0, 8)}) - ${node.goal} [${node.status}]`);
      const childPrefix = prefix + (isLast ? '    ' : '│   ');

      node.children.forEach((child, index) => {
        formatNode(child, childPrefix, index === node.children.length - 1);
      });
    };

    roots.forEach((root, index) => {
      formatNode(root, '', index === roots.length - 1);
    });

    return lines.join('\n');
  }

  public subscribe(listener: NestedSubagentTreeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(
    event: 'spawned' | 'status_changed' | 'merged' | 'cancelled',
    node: NestedSubagentNode,
  ): void {
    for (const listener of this.listeners) {
      try {
        listener(event, node);
      } catch (err) {
        console.error('Failed to notify subagent tree listener:', err);
      }
    }
  }

  private getNodeAncestry(id: string): NestedSubagentNode[] {
    const ancestry: NestedSubagentNode[] = [];
    let current = this.nodes.get(id);
    while (current) {
      ancestry.unshift(current);
      current = current.parentId ? this.nodes.get(current.parentId) : undefined;
    }
    return ancestry;
  }
}

let globalNestedTreeServiceInstance: NestedSubagentSessionTreeService | null = null;

export function getGlobalNestedSubagentSessionTreeService(): NestedSubagentSessionTreeService {
  if (!globalNestedTreeServiceInstance) {
    globalNestedTreeServiceInstance = new NestedSubagentSessionTreeService();
  }
  return globalNestedTreeServiceInstance;
}

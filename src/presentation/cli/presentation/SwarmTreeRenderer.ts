/**
 * Swarm Tree Renderer
 * 
 * Renders swarm execution plans as tree views for terminal output.
 * Minimal stub for deployments without full CLI visual system.
 */

export interface SwarmTreeNode {
  id: string;
  label: string;
  children?: SwarmTreeNode[];
  metadata?: Record<string, unknown>;
}

export interface SwarmTreeRenderOptions {
  showCosts?: boolean;
  showTokens?: boolean;
  compact?: boolean;
}

export class SwarmTreeRenderer {
  private options: Required<SwarmTreeRenderOptions>;

  constructor(options: SwarmTreeRenderOptions = {}) {
    this.options = {
      showCosts: options.showCosts ?? true,
      showTokens: options.showTokens ?? true,
      compact: options.compact ?? false,
    };
  }

  /**
   * Renders a swarm execution plan as a tree view
   */
  render(plan: {
    planId: string;
    taskDescription: string;
    specialists: Array<{
      id: string;
      name: string;
      role: string;
      estimatedTokens: number;
      estimatedCostUsd: number;
    }>;
    estimatedTokens: number;
    estimatedCostUsd: number;
  }): string {
    const lines: string[] = [];
    
    lines.push(`Swarm Plan: ${plan.planId}`);
    lines.push(`Task: ${plan.taskDescription}`);
    lines.push('');
    lines.push(`Specialists (${plan.specialists.length}):`);
    
    for (const specialist of plan.specialists) {
      const costStr = this.options.showCosts ? ` | $${specialist.estimatedCostUsd.toFixed(4)}` : '';
      const tokenStr = this.options.showTokens ? ` | ${specialist.estimatedTokens} tokens` : '';
      lines.push(`  ├─ ${specialist.name} (${specialist.role})${tokenStr}${costStr}`);
    }
    
    lines.push('');
    lines.push(`Total Est. Tokens: ${plan.estimatedTokens.toLocaleString()}`);
    lines.push(`Total Est. Cost: $${plan.estimatedCostUsd.toFixed(4)}`);
    
    return lines.join('\n');
  }

  /**
   * Renders a simple tree from nodes
   */
  renderTree(nodes: SwarmTreeNode[], prefix = ''): string {
    const lines: string[] = [];
    
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const isLast = i === nodes.length - 1;
      const connector = isLast ? '└─ ' : '├─ ';
      const childPrefix = prefix + (isLast ? '    ' : '│   ');
      
      lines.push(`${prefix}${connector}${node.label}`);
      
      if (node.children && node.children.length > 0) {
        lines.push(...this.renderTree(node.children, childPrefix));
      }
    }
    
    return lines.join('\n');
  }
}

export function createSwarmTreeRenderer(options?: SwarmTreeRenderOptions): SwarmTreeRenderer {
  return new SwarmTreeRenderer(options);
}
import {
  ANSI,
  paint,
  resolveTerminalCapabilities,
  truncateVisible,
  type TerminalCapabilityContext,
} from './TerminalCapabilities.js';

export type CliAgentNodeStatus = 'pending' | 'running' | 'success' | 'error';

export interface CliToolStepNode {
  readonly name: string;
  readonly summary?: string | undefined;
  readonly durationMs?: number | undefined;
  readonly status: CliAgentNodeStatus;
}

export interface CliAgentTreeNode {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly status: CliAgentNodeStatus;
  readonly durationMs?: number | undefined;
  readonly tools?: readonly CliToolStepNode[] | undefined;
  readonly children?: readonly CliAgentTreeNode[] | undefined;
}

const MAX_TREE_DEPTH = 6;
const ROLE_PALETTE = [ANSI.brand, ANSI.accent, ANSI.violet, ANSI.cyan, ANSI.warning] as const;

function hashRoleColor(role: string): string {
  let hash = 0;
  for (let i = 0; i < role.length; i += 1) {
    hash = (hash * 31 + role.charCodeAt(i)) >>> 0;
  }
  return ROLE_PALETTE[hash % ROLE_PALETTE.length] ?? ANSI.brand;
}

function formatDuration(durationMs: number | undefined): string {
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }
  if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
  return `${(durationMs / 1000).toFixed(1)}s`;
}

function statusGlyph(status: CliAgentNodeStatus, ctx: TerminalCapabilityContext): string {
  if (ctx.unicodeEnabled) {
    switch (status) {
      case 'success':
        return paint('✓', ANSI.success, ctx);
      case 'error':
        return paint('✗', ANSI.error, ctx);
      case 'running':
        return paint('●', ANSI.brand, ctx);
      case 'pending':
        return paint('○', ANSI.muted, ctx);
    }
  }
  switch (status) {
    case 'success':
      return paint('[ok]', ANSI.success, ctx);
    case 'error':
      return paint('[err]', ANSI.error, ctx);
    case 'running':
      return paint('[..]', ANSI.brand, ctx);
    case 'pending':
      return paint('[ ]', ANSI.muted, ctx);
  }
}

function renderNodeLines(
  node: CliAgentTreeNode,
  prefix: string,
  isLast: boolean,
  depth: number,
  ctx: TerminalCapabilityContext,
  out: string[],
): void {
  const branch = ctx.unicodeEnabled ? (isLast ? '╰─ ' : '├─ ') : isLast ? '`- ' : '|- ';
  const childIndent = ctx.unicodeEnabled ? (isLast ? '   ' : '│  ') : isLast ? '   ' : '|  ';

  const roleColor = hashRoleColor(node.role);
  const glyph = statusGlyph(node.status, ctx);
  const nameLabel = paint(node.name, `${ANSI.bold}${roleColor}`, ctx);
  const roleLabel = paint(node.role, ANSI.muted, ctx);
  const duration = formatDuration(node.durationMs);
  const timingLabel = duration ? ` ${paint(duration, ANSI.dim, ctx)}` : '';

  out.push(`${paint(`${prefix}${branch}`, ANSI.muted, ctx)}${glyph} ${nameLabel} ${roleLabel}${timingLabel}`);

  if (depth >= MAX_TREE_DEPTH) {
    out.push(`${paint(`${prefix}${childIndent}`, ANSI.muted, ctx)}${paint('… max depth reached', ANSI.dim, ctx)}`);
    return;
  }

  const tools = node.tools ?? [];
  const children = node.children ?? [];
  const totalSubItems = tools.length + children.length;

  tools.forEach((tool, idx) => {
    const isFinalItem = idx === totalSubItems - 1;
    const toolBranch = ctx.unicodeEnabled ? (isFinalItem ? '╰─ ' : '├─ ') : isFinalItem ? '`- ' : '|- ';
    const toolGlyph = statusGlyph(tool.status, ctx);
    const maxSummary = Math.max(16, ctx.width - prefix.length - tool.name.length - 22);
    const summaryText = tool.summary
      ? ` ${paint(truncateVisible(tool.summary, maxSummary, ctx.unicodeEnabled), ANSI.dim, ctx)}`
      : '';
    const toolTiming = formatDuration(tool.durationMs);
    const toolTimingText = toolTiming ? ` ${paint(toolTiming, ANSI.muted, ctx)}` : '';
    out.push(
      `${paint(`${prefix}${childIndent}${toolBranch}`, ANSI.muted, ctx)}${toolGlyph} ${paint(tool.name, ANSI.cyan, ctx)}${summaryText}${toolTimingText}`,
    );
  });

  children.forEach((child, idx) => {
    const isFinalChild = tools.length + idx === totalSubItems - 1;
    renderNodeLines(child, `${prefix}${childIndent}`, isFinalChild, depth + 1, ctx, out);
  });
}

/** Renders the live Coordinator + parallel subagents + tools tree for Zavorth CLI v2. */
export function renderSubagentTree(
  roots: readonly CliAgentTreeNode[],
  overrides: Partial<TerminalCapabilityContext> = {},
): string {
  if (roots.length === 0) return '';
  const ctx = resolveTerminalCapabilities(overrides);
  const lines: string[] = [];
  roots.forEach((root, idx) => {
    renderNodeLines(root, '', idx === roots.length - 1, 0, ctx, lines);
  });
  return lines.join('\n');
}

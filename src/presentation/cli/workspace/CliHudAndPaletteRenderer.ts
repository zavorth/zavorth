import {
  ANSI,
  paint,
  resolveTerminalCapabilities,
  truncateVisible,
  visibleLength,
  type TerminalCapabilityContext,
} from './TerminalCapabilities.js';

export interface CliHudSnapshot {
  readonly model: string;
  readonly provider?: string | undefined;
  readonly branch?: string | undefined;
  readonly mode?: string | undefined;
  readonly contextUsagePercent: number;
  readonly activeAgents?: number | undefined;
  readonly sessionCostUsd?: number | undefined;
}

function renderContextMeter(percent: number, ctx: TerminalCapabilityContext): string {
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
  const slots = 8;
  const filled = Math.round((clamped / 100) * slots);
  const fillChar = ctx.unicodeEnabled ? '█' : '#';
  const emptyChar = ctx.unicodeEnabled ? '░' : '-';
  const bar = `${fillChar.repeat(filled)}${emptyChar.repeat(slots - filled)}`;
  const tone = clamped >= 90 ? ANSI.error : clamped >= 75 ? ANSI.warning : ANSI.brand;
  return `${paint(bar, tone, ctx)} ${paint(`${clamped}%`, ANSI.muted, ctx)}`;
}

/** Renders the workspace CLI status HUD with context-window meter and width-safe truncation. */
export function renderCliHudBar(
  snapshot: CliHudSnapshot,
  overrides: Partial<TerminalCapabilityContext> = {},
): string {
  const ctx = resolveTerminalCapabilities(overrides);
  const sep = paint(ctx.unicodeEnabled ? ' │ ' : ' | ', ANSI.dim, ctx);

  const primarySegments: string[] = [
    `${paint('zavorth', `${ANSI.bold}${ANSI.brand}`, ctx)} ${paint(truncateVisible(snapshot.model, 28, ctx.unicodeEnabled), ANSI.bold, ctx)}`,
    `ctx ${renderContextMeter(snapshot.contextUsagePercent, ctx)}`,
  ];

  const optionalSegments: string[] = [];
  if (snapshot.branch) {
    optionalSegments.push(paint(`git:${truncateVisible(snapshot.branch, 20, ctx.unicodeEnabled)}`, ANSI.cyan, ctx));
  }
  if (snapshot.mode) {
    optionalSegments.push(paint(snapshot.mode, ANSI.violet, ctx));
  }
  if (snapshot.activeAgents && snapshot.activeAgents > 0) {
    optionalSegments.push(paint(`${snapshot.activeAgents} active`, ANSI.success, ctx));
  }
  if (snapshot.sessionCostUsd !== undefined && Number.isFinite(snapshot.sessionCostUsd)) {
    optionalSegments.push(paint(`$${snapshot.sessionCostUsd.toFixed(4)}`, ANSI.muted, ctx));
  }

  const chosen = [...primarySegments];
  for (const segment of optionalSegments) {
    const candidate = [...chosen, segment].join(sep);
    if (visibleLength(candidate) <= ctx.width - 2) {
      chosen.push(segment);
    }
  }

  return ` ${chosen.join(sep)} `;
}

export interface CliPaletteCommand {
  readonly command: string;
  readonly category: 'session' | 'workspace' | 'agent' | 'system';
  readonly description: string;
  readonly shortcut?: string | undefined;
}

export const WORKSPACE_CLI_COMMANDS: readonly CliPaletteCommand[] = [
  { command: '/model', category: 'agent', description: 'Switch active model or provider', shortcut: 'Ctrl+M' },
  { command: '/agents', category: 'agent', description: 'Inspect live Coordinator and subagent tree' },
  { command: '/forge', category: 'agent', description: 'Invoke Zavorth Forge to author skills or plugins' },
  { command: '/diff', category: 'workspace', description: 'Show inline colored workspace diff' },
  { command: '/worktree', category: 'workspace', description: 'List, create, or remove isolated git worktrees' },
  { command: '/search', category: 'session', description: 'Search past sessions using local SQLite FTS5' },
  { command: '/compact', category: 'session', description: 'Compact conversation context window' },
  { command: '/export', category: 'session', description: 'Export session transcript to Markdown or JSON' },
  { command: '/clear', category: 'session', description: 'Clear active terminal transcript', shortcut: 'Ctrl+L' },
  { command: '/theme', category: 'system', description: 'Switch CLI color theme', shortcut: 'Ctrl+T' },
  { command: '/status', category: 'system', description: 'Show gateway, runtime, and token telemetry' },
  { command: '/help', category: 'system', description: 'List interactive workspace CLI commands', shortcut: 'Ctrl+K' },
] as const;

/** Filters the workspace CLI command palette by prefix or substring match. */
export function searchCliCommandPalette(
  query: string,
  commands: readonly CliPaletteCommand[] = WORKSPACE_CLI_COMMANDS,
): readonly CliPaletteCommand[] {
  const normalized = query.trim().toLowerCase().replace(/^\/+/, '');
  if (!normalized) return commands;

  return commands
    .filter(
      (item) =>
        item.command.toLowerCase().includes(normalized) ||
        item.description.toLowerCase().includes(normalized) ||
        item.category.toLowerCase().includes(normalized),
    )
    .sort((a, b) => {
      const aPrefix = a.command.slice(1).startsWith(normalized) ? 0 : 1;
      const bPrefix = b.command.slice(1).startsWith(normalized) ? 0 : 1;
      return aPrefix - bPrefix || a.command.localeCompare(b.command);
    });
}

/** Renders the workspace CLI command palette cleanly for terminal output. */
export function renderCliCommandPalette(
  query = '',
  overrides: Partial<TerminalCapabilityContext> = {},
): string {
  const ctx = resolveTerminalCapabilities(overrides);
  const matches = searchCliCommandPalette(query);
  if (matches.length === 0) {
    return paint(`No commands matching "${query.trim()}". Type /help to list all commands.`, ANSI.muted, ctx);
  }

  const lines = matches.map((item) => {
    const cmd = paint(item.command.padEnd(11), `${ANSI.bold}${ANSI.brand}`, ctx);
    const desc = truncateVisible(item.description, Math.max(20, ctx.width - 28), ctx.unicodeEnabled);
    const key = item.shortcut ? `  ${paint(item.shortcut, ANSI.dim, ctx)}` : '';
    return `  ${cmd} ${desc}${key}`;
  });
  return [paint('Commands', ANSI.bold, ctx), ...lines].join('\n');
}

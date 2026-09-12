/**
 * Data-driven Telegram command bindings.
 *
 * Every Telegram-scoped slash command is declared once here (kind + executor +
 * description) instead of being scattered through switch statements. The same
 * catalog feeds:
 *   - TelegramCommandRoutingService (dispatch),
 *   - the shared surface command contract (global discovery, /commands, CLI),
 *   - tests that assert catalog completeness and the absence of duplicates.
 *
 * Commands already owned by the shared surface contract (handler 'shared-service'
 * or 'dispatcher') are intentionally ABSENT from this file: the shared pipeline
 * handles them for every surface, including Telegram.
 */
import type { Context } from 'grammy';
import type { TelegramCommandRoutingServiceDeps } from '../TelegramCommandRoutingService.js';
import { replyWithTelegramSurfaceResponse } from '../TelegramSurfaceResponseSender.js';
import { createSurfaceResponse } from '../../../../domain/surface/application/surface-response/index.js';
import type { SurfaceResponse } from '../../../../domain/surface/application/surface-response/index.js';

/** Renders a structured response through the channel affordance pipeline:
 * native buttons/voice when the profile allows, clean text fallback otherwise. */
async function replyWithSurfaceResponse(ctx: Context, response: Omit<SurfaceResponse, 'version'>): Promise<void> {
  await replyWithTelegramSurfaceResponse(ctx, createSurfaceResponse(response));
}

export type TelegramCommandKind = 'fun' | 'group-admin' | 'safe-group' | 'private-only';

export type TelegramCommandBinding = {
  command: string;
  kinds: TelegramCommandKind[];
  description: string;
  execute: (
    deps: TelegramCommandRoutingServiceDeps,
    ctx: Context,
    args: string,
    userId: string,
  ) => Promise<boolean>;
};

export const TELEGRAM_FUN_COMMANDS: ReadonlySet<string> = new Set([
  '/roll',
  '/coinflip',
  '/8ball',
  '/joke',
  '/roulette',
]);

const requireOpsHandler = async (
  handler: ((ctx: Context, args: string) => Promise<void>) | undefined,
  ctx: Context,
  args: string,
): Promise<boolean> => {
  if (!handler) {
    return false;
  }
  await handler(ctx, args);
  return true;
};

/** Telegram-only private commands (rich Telegram UX, desktop bridge, local tooling).
 *
 * Commands that exist in the shared surface contract (/help, /skills, /access,
 * /bootstrap, ...) are intentionally ABSENT here: the shared pipeline owns them
 * and executes them through the surface command service â€” one dispatch path for
 * every channel, matching the Hermes model. Telegram renders their responses
 * through the shared presentation packs via the EchoOutputStage sink. */
export const TELEGRAM_PRIVATE_BINDINGS: TelegramCommandBinding[] = [
  { command: '/start', kinds: ['private-only', 'safe-group'], description: 'Welcome and onboarding', execute: async (d, ctx, args) => { await d.hubController.handleStartCommand(ctx, args); return true; } },
  { command: '/settings', kinds: ['private-only', 'safe-group'], description: 'Open settings', execute: async (d, ctx) => { await d.hubController.handleSettingsCommand(ctx); return true; } },
  { command: '/menu', kinds: ['private-only', 'safe-group'], description: 'Open the main menu', execute: async (d, ctx) => { await d.hubController.handleMenuCommand(ctx); return true; } },
  { command: '/zavorth', kinds: ['private-only', 'safe-group'], description: 'Open the main menu', execute: async (d, ctx) => { await d.hubController.handleMenuCommand(ctx); return true; } },
  { command: '/readiness', kinds: ['private-only', 'safe-group'], description: 'Show readiness status', execute: async (d, ctx) => { await d.opsController.handleReadiness(ctx); return true; } },
  { command: '/ready', kinds: ['private-only', 'safe-group'], description: 'Ready-to-go checklist', execute: async (d, ctx) => { await d.opsController.handleReadyToGo(ctx); return true; } },
  { command: '/stayonline', kinds: ['private-only', 'safe-group'], description: 'Keep the runtime online', execute: async (d, ctx) => { await d.opsController.handleStayOnline(ctx); return true; } },
  { command: '/fixes', kinds: ['private-only', 'safe-group'], description: 'Guided readiness fixes', execute: async (d, ctx) => { await d.opsController.handleReadinessFixes(ctx); return true; } },
  { command: '/zavorthControl', kinds: ['private-only', 'safe-group'], description: 'Open the control surface', execute: async (d, ctx) => { await d.opsController.handleZavorthControl(ctx); return true; } },
  { command: '/dashboard', kinds: ['private-only', 'safe-group'], description: 'Open the dashboard', execute: async (d, ctx) => { await d.opsController.handleDashboard(ctx); return true; } },
  { command: '/wsl', kinds: ['private-only'], description: 'WSL control', execute: async (d, ctx, args) => { await d.opsController.handleWslCommand(ctx, args); return true; } },
  { command: '/dailyreport', kinds: ['private-only'], description: 'Daily report', execute: async (d, ctx, args) => { await d.opsController.handleDailyReport(ctx, args); return true; } },
  { command: '/profile', kinds: ['private-only'], description: 'Profile management', execute: async (d, ctx, args) => { await d.opsController.handleProfile(ctx, args); return true; } },
  { command: '/operator', kinds: ['private-only'], description: 'Operator mode', execute: async (d, ctx, args) => { await d.opsController.handleOperatorMode(ctx, args); return true; } },
  { command: '/presentation', kinds: ['private-only'], description: 'Presentation mode', execute: async (d, ctx, args) => { await d.opsController.handlePresentationMode(ctx, args); return true; } },
  { command: '/audit', kinds: ['private-only'], description: 'Audit trail', execute: async (d, ctx, args) => { await d.opsController.handleAudit(ctx, args); return true; } },
  { command: '/demo', kinds: ['private-only', 'safe-group'], description: 'Run the product demo', execute: async (d, ctx, args) => { await d.opsController.handleDemo(ctx, args); return true; } },
  { command: '/cleanup', kinds: ['private-only'], description: 'Cleanup workspace files', execute: async (d, ctx) => { await d.securityController.handleCleanup(ctx); return true; } },
  { command: '/clear', kinds: ['private-only'], description: 'Clear session security state', execute: async (d, ctx) => { await d.securityController.handleClear(ctx); return true; } },
  { command: '/lock', kinds: ['private-only'], description: 'Lock the runtime', execute: async (d, ctx, args) => { await d.securityController.handleLock(ctx, args); return true; } },
  { command: '/unlock', kinds: ['private-only'], description: 'Unlock the runtime', execute: async (d, ctx, args) => { await d.securityController.handleUnlock(ctx, args); return true; } },
  { command: '/hostauth', kinds: ['private-only'], description: 'Host authentication', execute: async (d, ctx, args) => { await d.securityController.handleHostAuth(ctx, args); return true; } },
  { command: '/research', kinds: ['private-only'], description: 'Start a research run', execute: async (d, ctx, args) => { await d.researchController.handleResearch(ctx, args); return true; } },
  { command: '/deepresearch', kinds: ['private-only'], description: 'Deep research run', execute: async (d, ctx, args) => { await d.researchController.handleDeepResearch(ctx, args); return true; } },
  { command: '/undo', kinds: ['private-only'], description: 'Undo last execution', execute: async (d, ctx, args) => { await d.executionController.handleUndo(ctx, args); return true; } },
  { command: '/selfmod', kinds: ['private-only'], description: 'Self-modification flow', execute: async (d, ctx, args) => { await d.selfModificationController.handleCommand(ctx, args); return true; } },
  { command: '/agentonboarding', kinds: ['private-only', 'safe-group'], description: 'External agent onboarding', execute: async (d, ctx, args) => requireOpsHandler(d.opsController.handleExternalAgentOnboarding, ctx, args) },
  { command: '/agentimport', kinds: ['private-only', 'safe-group'], description: 'Import an agent migration pack', execute: async (d, ctx, args) => requireOpsHandler(d.opsController.handleExternalAgentMigrationPack, ctx, args) },
  { command: '/agentmigration', kinds: ['private-only', 'safe-group'], description: 'Create an agent migration pack', execute: async (d, ctx, args) => requireOpsHandler(d.opsController.handleExternalAgentMigrationPack, ctx, args) },
  { command: '/externalagent', kinds: ['private-only', 'safe-group'], description: 'External agent gateway controls', execute: async (d, ctx, args) => requireOpsHandler(d.opsController.handleExternalAgentGateway, ctx, args) },
  { command: '/mnemos', kinds: ['private-only'], description: 'Mnemos memory UX', execute: async (d, ctx, args, userId) => { if (!d.mnemosMemoryUxController) return false; await d.mnemosMemoryUxController.handleMnemos(ctx, args, userId); return true; } },
  { command: '/swarm', kinds: ['private-only'], description: 'Swarm orchestration', execute: async (d, ctx, args) => { if (!d.swarmController) return false; await d.swarmController.handleSwarm(ctx, args); return true; } },

  // Zavorth desktop bridge (window control)
  { command: '/agfocus', kinds: ['private-only'], description: 'Focus the desktop window', execute: async (d, ctx) => { await d.zavorthBridgeController.handleWindowAction(ctx, 'focus'); return true; } },
  { command: '/agaccept', kinds: ['private-only'], description: 'Approve the visible step', execute: async (d, ctx) => { await d.zavorthBridgeController.handleWindowAction(ctx, 'approve-visible-step'); return true; } },
  { command: '/agnudge', kinds: ['private-only'], description: 'Paste and submit a nudge', execute: async (d, ctx, args) => { await d.zavorthBridgeController.handleWindowAction(ctx, 'paste-and-submit', args || 'Continue the current Zavorth task and complete the response.'); return true; } },
  { command: '/agbridge', kinds: ['private-only'], description: 'Bridge status', execute: async (d, ctx) => { await d.zavorthBridgeController.handleBridgeStatus(ctx); return true; } },
  { command: '/agclean', kinds: ['private-only'], description: 'Clean bridge session', execute: async (d, ctx) => { await d.zavorthBridgeController.handleSessionAction(ctx, 'clean'); return true; } },
  { command: '/agreset', kinds: ['private-only'], description: 'Reset bridge session', execute: async (d, ctx) => { await d.zavorthBridgeController.handleSessionAction(ctx, 'reset'); return true; } },
  { command: '/agmodel', kinds: ['private-only'], description: 'Bridge model selection', execute: async (d, ctx, args) => { await d.zavorthBridgeController.handleModelCommand(ctx, args); return true; } },

  // Echo (voice) mode and kanban: executors below render through the surface
  // response pipeline; bindings keep them in the shared command catalog.
  { command: '/echo', kinds: ['private-only', 'safe-group'], description: 'Toggle echo voice mode', execute: async (d, ctx, args) => executeEchoCommand(d, ctx, args) },
  { command: '/board', kinds: ['private-only'], description: 'Show the kanban board', execute: async (_d, ctx, args) => executeKanbanCommand('/board', args, ctx) },
  { command: '/triage', kinds: ['private-only'], description: 'Add a kanban card to triage', execute: async (_d, ctx, args) => executeKanbanCommand('/triage', args, ctx) },
  { command: '/move', kinds: ['private-only'], description: 'Move a kanban card between columns', execute: async (_d, ctx, args) => executeKanbanCommand('/move', args, ctx) },
];

/** Echo (voice) mode control â€” rendered via the surface response pipeline; the
 * voice sink itself stays governed by the channel's voice_reply affordance. */
export async function executeEchoCommand(
  deps: Pick<TelegramCommandRoutingServiceDeps, 'echoPreferenceStore'>,
  ctx: Context,
  args: string,
): Promise<boolean> {
  const store = deps.echoPreferenceStore;
  if (!store) {
    await replyWithSurfaceResponse(ctx, {
      id: 'telegram-echo-unavailable',
      intent: 'generic',
      title: 'Echo mode',
      tone: 'warning',
      blocks: [{ kind: 'text', text: 'Echo mode is not available in this runtime.' }],
    });
    return true;
  }

  const subcommand = String(args || '').trim().toLowerCase();
  const operatorUserId = ctx.from?.id?.toString() || null;

  if (subcommand === 'on') {
    await store.setEchoMode(true, operatorUserId);
    await replyWithSurfaceResponse(ctx, {
      id: 'telegram-echo-on',
      intent: 'generic',
      title: 'Echo mode activated',
      tone: 'success',
      summary: 'I will respond with audio in addition to text. Use /echo off to deactivate.',
      blocks: [
        { kind: 'text', text: '\u{1F399}\uFE0F Echo mode is now ON - replies include audio.' },
        { kind: 'actions', title: 'Echo', actions: [{ id: 'echo-off', label: 'Turn off', kind: 'command', command: '/echo off', style: 'secondary' }] },
      ],
    });
    return true;
  }

  if (subcommand === 'off') {
    await store.setEchoMode(false, operatorUserId);
    await replyWithSurfaceResponse(ctx, {
      id: 'telegram-echo-off',
      intent: 'generic',
      title: 'Echo mode deactivated',
      tone: 'success',
      blocks: [{ kind: 'text', text: '\u{1F507} Echo mode is off. Back to default text mode.' }],
    });
    return true;
  }

  const isActive = await store.isEchoModeActive(operatorUserId);
  await replyWithSurfaceResponse(ctx, {
    id: 'telegram-echo-status',
    intent: 'status',
    title: `Echo Mode: ${isActive ? 'ACTIVE' : 'INACTIVE'}`,
    tone: isActive ? 'info' : 'neutral',
    blocks: [
      { kind: 'text', text: isActive ? '\u{1F399}\uFE0F Voice replies are enabled for this chat.' : '\u{1F507} Voice replies are disabled.' },
      { kind: 'actions', title: 'Echo', actions: isActive
        ? [{ id: 'echo-off', label: 'Turn off', kind: 'command', command: '/echo off', style: 'secondary' }]
        : [{ id: 'echo-on', label: 'Turn on', kind: 'command', command: '/echo on', style: 'primary' }] },
    ],
  });
  return true;
}

/** Kanban board commands - rendered through the surface response pipeline so
 * inline buttons follow the channel affordance profile (native buttons on
 * Telegram, clean text fallback elsewhere). */
export async function executeKanbanCommand(
  command: string,
  args: string,
  ctx: Context,
): Promise<boolean> {
  if (command === '/board') {
    const { KanbanSQLiteDispatcherService } = await import('../../../../services/plugins/KanbanSQLiteDispatcherService.js');
    const kanban = new KanbanSQLiteDispatcherService();
    try {
      kanban.createBoard('Default Board');
      const boardStr = kanban.getBoard('default_board');
      await replyWithSurfaceResponse(ctx, {
        id: 'telegram-kanban-board',
        intent: 'generic',
        title: 'Kanban Board',
        tone: 'info',
        blocks: [{ kind: 'text', text: boardStr }],
        actions: [
          { id: 'kanban-add', label: '\u{1F4DD} Add Task', kind: 'callback', callbackData: 'kanban:add_prompt' },
          { id: 'kanban-close', label: '\u{1F5D1}\uFE0F Close', kind: 'callback', callbackData: 'action:delete', style: 'danger' },
        ],
      });
    } finally {
      kanban.close();
    }
    return true;
  }

  if (command === '/triage') {
    if (!args.trim()) {
      await ctx.reply('Usage: /triage <task title>');
      return true;
    }
    const { KanbanSQLiteDispatcherService } = await import('../../../../services/plugins/KanbanSQLiteDispatcherService.js');
    const kanban = new KanbanSQLiteDispatcherService();
    try {
      kanban.createBoard('Default Board');
      const result = kanban.addCard('default_board', args, { column: 'todo' });
      await replyWithSurfaceResponse(ctx, {
        id: 'telegram-kanban-triage',
        intent: 'generic',
        title: 'Card added to triage',
        tone: 'success',
        blocks: [{ kind: 'text', text: result }],
      });
    } finally {
      kanban.close();
    }
    return true;
  }

  if (command === '/move') {
    const parts = args.trim().split(/\s+/);
    const cardId = parts[0];
    const destCol = parts[1];
    if (!cardId || !destCol) {
      await ctx.reply('Usage: /move <card_id> <destination_column>\nExample: /move card_123 in_progress');
      return true;
    }
    const { KanbanSQLiteDispatcherService } = await import('../../../../services/plugins/KanbanSQLiteDispatcherService.js');
    const kanban = new KanbanSQLiteDispatcherService();
    try {
      const result = kanban.moveCard('default_board', cardId, destCol, 'Moved via Telegram Command');
      await replyWithSurfaceResponse(ctx, {
        id: 'telegram-kanban-move',
        intent: 'generic',
        title: 'Card moved',
        tone: 'success',
        blocks: [{ kind: 'text', text: result }],
      });
    } finally {
      kanban.close();
    }
    return true;
  }

  return false;
}

/** Group administration commands (moderator-facing, group-scoped). */
export const TELEGRAM_GROUP_ADMIN_BINDINGS: TelegramCommandBinding[] = [
  { command: '/ban', kinds: ['group-admin'], description: 'Ban a member', execute: async (d, ctx, args) => { await d.groupAdminController.handleBan(ctx, args); return true; } },
  { command: '/kick', kinds: ['group-admin'], description: 'Kick a member', execute: async (d, ctx, args) => { await d.groupAdminController.handleKick(ctx, args); return true; } },
  { command: '/mute', kinds: ['group-admin'], description: 'Mute a member', execute: async (d, ctx, args) => { await d.groupAdminController.handleMute(ctx, args); return true; } },
  { command: '/unmute', kinds: ['group-admin'], description: 'Unmute a member', execute: async (d, ctx, args) => { await d.groupAdminController.handleUnmute(ctx, args); return true; } },
  { command: '/warn', kinds: ['group-admin'], description: 'Warn a member', execute: async (d, ctx, args) => { await d.groupAdminController.handleWarn(ctx, args); return true; } },
  { command: '/warns', kinds: ['group-admin'], description: 'List warnings', execute: async (d, ctx, args) => { await d.groupAdminController.handleWarns(ctx, args); return true; } },
  { command: '/clearwarns', kinds: ['group-admin'], description: 'Clear warnings', execute: async (d, ctx, args) => { await d.groupAdminController.handleClearWarns(ctx, args); return true; } },
  { command: '/rules', kinds: ['group-admin'], description: 'Show group rules', execute: async (d, ctx, args) => { await d.groupAdminController.handleRules(ctx, args); return true; } },
  { command: '/stats', kinds: ['group-admin'], description: 'Group statistics', execute: async (d, ctx) => { await d.groupAdminController.handleStats(ctx); return true; } },
  { command: '/setwelcome', kinds: ['group-admin'], description: 'Set the welcome message', execute: async (d, ctx, args) => { await d.groupAdminController.handleSetWelcome(ctx, args); return true; } },
  { command: '/setbye', kinds: ['group-admin'], description: 'Set the goodbye message', execute: async (d, ctx, args) => { await d.groupAdminController.handleSetBye(ctx, args); return true; } },
  { command: '/antispam', kinds: ['group-admin'], description: 'Anti-spam controls', execute: async (d, ctx, args) => { await d.groupAdminController.handleAntiSpam(ctx, args); return true; } },
  { command: '/filter', kinds: ['group-admin'], description: 'Message filters', execute: async (d, ctx, args) => { await d.groupAdminController.handleFilter(ctx, args); return true; } },
];

/** Every Telegram-scoped command (bindings + fun), for catalog and test assertions. */
export function listTelegramScopedCommands(): string[] {
  return [
    ...TELEGRAM_PRIVATE_BINDINGS.map((binding) => binding.command),
    ...Array.from(TELEGRAM_FUN_COMMANDS),
    ...TELEGRAM_GROUP_ADMIN_BINDINGS.map((binding) => binding.command),
  ];
}

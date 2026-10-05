import { Context } from 'grammy';
import { config } from '@zavorth/config/index.js';
import { t } from '../../../../../../gateways/channels/telegram/i18n.js';
import { Task } from '@zavorth/contracts/TaskContract.js';
import { TaskManager } from '../../../../../../orchestrator/TaskManager.js';
import { ExecutionGateway } from '../../../../../../execution/ExecutionGateway.js';
import { AuditLogger } from '../../../../../../monitoring/AuditLogger.js';
import {
  SelfModificationCommandService,
} from '@zavorth/services/SelfModificationCommandService.js';
import type { SelfmodPathCheckContext } from '@zavorth/services/selfmod-command/SelfModificationPathPolicyService.js';
import { TelegramSelfModificationExecutionService } from '../../../../../../gateways/channels/telegram/controllers/TelegramSelfModificationExecutionService.js';

type PersistTaskFn = (task: Task) => void;

type SelfModParsedCommand =
  | { mode: 'preview'; filePath: string; instruction: string }
  | { mode: 'goal'; goal: string }
  | { mode: 'apply'; previewId: string }
  | { mode: 'rollback'; changeId: string };

type TelegramSelfModificationControllerDeps = {
  taskManager: TaskManager;
  executionGateway: ExecutionGateway;
  auditLogger: AuditLogger;
  persistTask: PersistTaskFn;
  selfModificationService: SelfModificationCommandService;
};

export class TelegramSelfModificationController {
  private readonly executionService: TelegramSelfModificationExecutionService;

  constructor(private deps: TelegramSelfModificationControllerDeps) {
    this.executionService = new TelegramSelfModificationExecutionService({
      taskManager: this.deps.taskManager,
      executionGateway: this.deps.executionGateway,
      auditLogger: this.deps.auditLogger,
      persistTask: this.deps.persistTask,
      selfModificationService: this.deps.selfModificationService,
    });
  }

  public async handleCommand(ctx: Context, rawArgs: string): Promise<void> {
    const parsed = this.parseArgs(rawArgs);
    if (!parsed) {
      await ctx.reply(this.getUsageText());
      return;
    }

    if (ctx.chat?.type !== 'private') {
      await ctx.reply(t('selfmod.private_only'));
      return;
    }

    const modeManager = this.deps.executionGateway.getModeManager();
    if (!modeManager.isSufficientFor('exec')) {
      await ctx.reply(t('selfmod.build_mode_required', { mode: modeManager.getMode() }));
      return;
    }

    const chatId = ctx.chat?.id?.toString() || '';
    const userId = ctx.from?.id?.toString() || '';
    const canApplyChanges = this.canApplySelfModification(userId);
    if ((parsed.mode === 'apply' || parsed.mode === 'rollback') && !canApplyChanges) {
      await ctx.reply(t('selfmod.owner_required'));
      return;
    }
    const rawMessage = `/selfmod ${rawArgs}`.trim();
    const task = this.deps.taskManager.createPendingTask(
      chatId,
      userId,
      rawMessage,
      rawMessage.toLowerCase(),
      '/selfmod',
    );

    task.intent = 'self_modification';
    task.workspace = config.defaultWorkspace;
    task.executor_used = 'selfmod';
    task.requires_planning = false;
    task.requires_approval = false;
    task.risk_level = parsed.mode === 'preview' ? 1 : 2;
    task.metadata = {
      ...(task.metadata || {}),
      selfmod_mode: parsed.mode,
      ...(parsed.mode === 'preview'
        ? { target_file: parsed.filePath }
        : parsed.mode === 'goal'
          ? { selfmod_goal: parsed.goal }
          : parsed.mode === 'rollback'
            ? { change_id: parsed.changeId }
            : { preview_id: parsed.previewId }),
    };
    this.deps.persistTask(task);
    this.deps.taskManager.advanceState(task, 'parsed');

    if (parsed.mode === 'preview') {
      await this.executionService.runPreview(ctx, task, parsed.filePath, parsed.instruction, userId, this.buildPolicyContext(modeManager, canApplyChanges));
      return;
    }

    if (parsed.mode === 'goal') {
      await this.executionService.runGoalPreview(ctx, task, parsed.goal, userId, this.buildPolicyContext(modeManager, canApplyChanges));
      return;
    }

    if (parsed.mode === 'rollback') {
      await this.executionService.runRollback(ctx, task, parsed.changeId, userId);
      return;
    }

    await this.executionService.runApply(ctx, task, parsed.previewId, userId);
  }

  public parseArgs(rawArgs: string): SelfModParsedCommand | null {
    const trimmed = String(rawArgs || '').trim();
    if (!trimmed) {
      return null;
    }

    const applyMatch = trimmed.match(/^apply\s+([a-z0-9_-]{6,})$/i);
    if (applyMatch) {
      return {
        mode: 'apply',
        previewId: applyMatch[1].trim(),
      };
    }

    const rollbackMatch = trimmed.match(/^rollback\s+([a-z0-9_-]{6,})$/i);
    if (rollbackMatch) {
      return {
        mode: 'rollback',
        changeId: rollbackMatch[1].trim(),
      };
    }

    const goalMatch = trimmed.match(/^goal\s+--\s+([\s\S]+)$/i);
    if (goalMatch) {
      return {
        mode: 'goal',
        goal: goalMatch[1].trim(),
      };
    }

    const previewInput = trimmed.replace(/^preview\s+/i, '').trim();
    const separatorIndex = previewInput.indexOf('--');
    if (separatorIndex === -1) {
      return null;
    }

    const filePath = previewInput.slice(0, separatorIndex).trim();
    const instruction = previewInput.slice(separatorIndex + 2).trim();

    if (!filePath || !instruction) {
      return null;
    }

    return {
      mode: 'preview',
      filePath,
      instruction,
    };
  }

  public getUsageText(): string {
    return [
      'Usage:',
      '/selfmod <relative_file> -- <instruction>',
      '/selfmod preview <relative_file> -- <instruction>',
      '/selfmod goal -- <objective>',
      '/selfmod apply <preview_id> - resolve the pending approval for a preview',
      '/selfmod rollback <change_id>',
      '',
      'Approve via the card buttons or /approve <permission_id>.',
      '',
      'Examples:',
      '/selfmod src/telegram/AuthGuard.ts -- also block /selfmod for vice-owner',
      '/selfmod goal -- create a new capability for on-demand media',
    ].join('\n');
  }

  private buildPolicyContext(
    modeManager: { isSufficientFor(level: string): boolean },
    ownerOrTrusted: boolean,
  ): SelfmodPathCheckContext {
    return {
      buildMode: modeManager.isSufficientFor('exec'),
      ownerOrTrusted,
    };
  }

  private canApplySelfModification(userId: string): boolean {
    const roles = (config.telegramUserRoles[userId] || [])
      .map((role) => String(role || '').trim().toLowerCase())
      .filter(Boolean);
    return roles.some((role) => ['owner', 'trusted'].includes(role));
  }
}

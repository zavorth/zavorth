import { Context } from 'grammy';
import { OperatorModeService } from '../../../../../../application/services/OperatorModeService.js';

type ModeAction = 'activate' | 'deactivate' | 'status';

const MODE_ALIASES: Record<string, ModeAction> = {
  on: 'activate',
  off: 'deactivate',
  status: 'status',
};

export type TelegramOpsSurfaceModeCommandServiceDeps = {
  operatorModeService: OperatorModeService;
};

export class TelegramOpsSurfaceModeCommandService {
  constructor(private readonly deps: TelegramOpsSurfaceModeCommandServiceDeps) {}

  public async handleOperatorMode(ctx: Context, args: string): Promise<void> {
    const normalized = String(args || '').trim().toLowerCase();

    if (!normalized || normalized === 'status') {
      const status = this.deps.operatorModeService.getStatus();
      await ctx.reply(this.formatOperatorModeReply(status, 'status'));
      return;
    }

    const userId = ctx.from?.id?.toString() || 'unknown';
    const action = MODE_ALIASES[normalized];
    if (action === 'activate') {
      const status = this.deps.operatorModeService.enable(userId, 'Activated via Telegram.');
      await ctx.reply(this.formatOperatorModeReply(status, 'activate'));
      return;
    }

    if (action === 'deactivate') {
      const status = this.deps.operatorModeService.disable(userId, 'Deactivated via Telegram.');
      await ctx.reply(this.formatOperatorModeReply(status, 'deactivate'));
      return;
    }

    await ctx.reply('Use /operator [on|off|status].');
  }

  public formatOperatorModeReply(
    status: {
      enabled: boolean;
      updatedAt: string | null;
      updatedBy: string | null;
      note: string | null;
    },
    mode: 'status' | 'activate' | 'deactivate',
  ): string {
    const lines: string[] = [];

    if (mode === 'activate') {
      lines.push(
        'Operator mode activated.',
        'Now I will prepare the task and stop before acting, awaiting your approval via /approve.',
      );
    } else if (mode === 'deactivate') {
      lines.push(
        'Operator mode deactivated.',
        'Now Zavorth resumes immediate execution when policy and risk allow.',
      );
    } else {
      lines.push(status.enabled ? 'Operator mode is active.' : 'Operator mode is inactive.');
    }

    if (status.updatedAt) {
      lines.push(`Last change: ${status.updatedAt}`);
    }

    if (status.updatedBy) {
      lines.push(`Changed by: ${status.updatedBy}`);
    }

    if (status.note) {
      lines.push(`Note: ${status.note}`);
    }

    if (status.enabled) {
      lines.push('While active, executable tasks will stop at waiting_approval before running.');
    }

    return lines.join('\n');
  }
}

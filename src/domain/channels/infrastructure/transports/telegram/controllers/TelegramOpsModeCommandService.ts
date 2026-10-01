import { Context } from 'grammy';
import { DailyReportService } from '../../../../../../services/DailyReportService.js';
import { OperatorModeService } from '../../../../../../services/OperatorModeService.js';
import { TelegramOpsDailyReportCommandService } from '../../../../../../gateways/channels/telegram/controllers/TelegramOpsDailyReportCommandService.js';
import { TelegramOpsSurfaceModeCommandService } from '../../../../../../gateways/channels/telegram/controllers/TelegramOpsSurfaceModeCommandService.js';

export type TelegramOpsModeCommandServiceDeps = {
  dailyReportService: DailyReportService;
  operatorModeService: OperatorModeService;
};

export class TelegramOpsModeCommandService {
  private readonly dailyReportCommands: TelegramOpsDailyReportCommandService;
  private readonly surfaceModeCommands: TelegramOpsSurfaceModeCommandService;

  constructor(private readonly deps: TelegramOpsModeCommandServiceDeps) {
    this.dailyReportCommands = new TelegramOpsDailyReportCommandService({
      dailyReportService: this.deps.dailyReportService,
    });
    this.surfaceModeCommands = new TelegramOpsSurfaceModeCommandService({
      operatorModeService: this.deps.operatorModeService,
    });
  }

  public async handleOperatorMode(ctx: Context, args: string): Promise<void> {
    await this.surfaceModeCommands.handleOperatorMode(ctx, args);
  }

  public async handleDailyReport(ctx: Context, args: string): Promise<void> {
    await this.dailyReportCommands.handleDailyReport(ctx, args);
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
    return this.surfaceModeCommands.formatOperatorModeReply(status, mode);
  }

  public formatDailyReportStatusReply(
    status: {
      enabled: boolean;
      lastSentAt: string | null;
      updatedAt: string | null;
      updatedBy: string | null;
      note: string | null;
      nextPlannedAt: string | null;
    },
    mode: 'status' | 'activate' | 'deactivate' = 'status',
  ): string {
    return this.dailyReportCommands.formatDailyReportStatusReply(status, mode);
  }
}

import { DiscordGatewayRepairFlowService, type DiscordGatewayRepairFlowReport } from '../../channels/infrastructure/plugins/discord/DiscordGatewayRepairFlowService.js';
import { GatewayHealthRenewalService, type GatewayHealthRenewalReport } from '../../channels/infrastructure/runtime-access/GatewayHealthRenewalService.js';
import type { RuntimeAccessReadinessReport } from '../../channels/infrastructure/runtime-access/RuntimeAccessReadinessService.js';
import { config } from '../../../shared/config/index.js';

export type RuntimeRecoveryAssessment = {
  readyForUse: boolean;
  blockingReasons: string[];
  warnings: string[];
  healthRenewal: GatewayHealthRenewalReport;
  discordRepair: DiscordGatewayRepairFlowReport;
  summary: string;
};

export class RuntimeRecoveryService {
  private readonly healthRenewalService: GatewayHealthRenewalService;
  private readonly discordRepairFlowService: DiscordGatewayRepairFlowService;

  constructor(options: {
    healthRenewalService?: GatewayHealthRenewalService;
    discordRepairFlowService?: DiscordGatewayRepairFlowService;
  } = {}) {
    this.healthRenewalService = options.healthRenewalService || new GatewayHealthRenewalService();
    this.discordRepairFlowService = options.discordRepairFlowService || new DiscordGatewayRepairFlowService({
      capabilityLifecycleStateFile: config.capabilityLifecycleStateFile,
      discordRequiredOnBoot: config.discordRequiredOnBoot,
    });
  }

  public assess(readiness: RuntimeAccessReadinessReport, requireMutableAccess: boolean): RuntimeRecoveryAssessment {
    const healthRenewal = this.healthRenewalService.inspect(readiness);
    const discordRepair = this.discordRepairFlowService.inspect(readiness.runtime.discordBridge);
    const blockingReasons: string[] = [];
    const warnings: string[] = [];

    const readonlyReady =
      readiness.runtime.telegramWorker.alive
      && readiness.runtime.hostSupervisor.alive
      && (
        readiness.runtime.zavorthControl?.active === true
        || (readiness.runtime as { dashboard?: { active?: boolean } }).dashboard?.active === true
      );

    const readyForUse = readiness.local.ready || (!requireMutableAccess && readonlyReady);

    if (!readyForUse) {
      blockingReasons.push(...readiness.local.issues.slice(0, 4));
    }

    if (discordRepair.status === 'attention') {
      warnings.push(discordRepair.summary);
    }
    if (healthRenewal.status === 'renewal_recommended') {
      warnings.push(healthRenewal.summary);
    }

    const summary = readyForUse
      ? warnings.length > 0
        ? `${readiness.summary} Warnings: ${warnings.join(' | ')}`
        : readiness.summary
      : blockingReasons[0] || readiness.summary;

    return {
      readyForUse,
      blockingReasons,
      warnings,
      healthRenewal,
      discordRepair,
      summary,
    };
  }
}


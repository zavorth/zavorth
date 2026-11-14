import { getChannelPluginRegistry } from '../../channels/infrastructure/gateway/ChannelPluginRegistry.js';
import type { ChannelRepairPolicy } from '../../channels/application/plugins/ChannelPluginContract.js';
import { GatewayHealthRenewalService, type GatewayHealthRenewalReport } from '../../channels/infrastructure/runtime-access/GatewayHealthRenewalService.js';
import type { RuntimeAccessReadinessReport } from '../../channels/infrastructure/runtime-access/RuntimeAccessReadinessService.js';
import { config } from '../../../shared/config/index.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type RuntimeRecoveryAssessment = {
  readyForUse: boolean;
  blockingReasons: string[];
  warnings: string[];
  healthRenewal: GatewayHealthRenewalReport;
  discordRepair: import('../../channels/application/plugins/ChannelPluginContract.js').ChannelRepairReport;
  summary: string;
};

export class RuntimeRecoveryService {
  private readonly healthRenewalService: GatewayHealthRenewalService;
  private readonly discordRepairPolicy: ChannelRepairPolicy | null;

  constructor(options: {
    healthRenewalService?: GatewayHealthRenewalService;
    discordRepairPolicy?: ChannelRepairPolicy | null;
  } = {}) {
    this.healthRenewalService = options.healthRenewalService || new GatewayHealthRenewalService();
    this.discordRepairPolicy = options.discordRepairPolicy !== undefined
      ? options.discordRepairPolicy
      : getChannelPluginRegistry().resolveChannelRepairPolicy(CHANNEL_IDS.discord) ?? null;
  }

  public assess(readiness: RuntimeAccessReadinessReport, requireMutableAccess: boolean): RuntimeRecoveryAssessment {
    const healthRenewal = this.healthRenewalService.inspect(readiness);
    const discordRepair = this.discordRepairPolicy?.inspect(readiness.runtime.discordBridge) ?? {
      status: 'not_applicable' as const,
      summary: 'Discord is not loaded in this runtime.',
      recommendedActions: [],
      nextStep: null,
    };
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


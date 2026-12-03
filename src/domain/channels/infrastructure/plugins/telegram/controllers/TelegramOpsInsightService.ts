import { Context } from 'grammy';
import { config, findModelForProvider } from '../../../../../../shared/config/index.js';
import { ZavorthBridgePreferenceStore } from '../../../../../../domain/execution/agents/ZavorthBridgePreferenceStore.js';
import { IntegrationHubService } from '../../../../../ecosystem/application/IntegrationHubService.js';
import { OperatorModeService } from '../../../../../../application/services/OperatorModeService.js';
import { RuntimeDiagnosticsService } from '@zavorth/domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import { CapabilityLifecycleService } from '../../../../../ecosystem/application/CapabilityLifecycleService.js';
import {
  ProductObservabilityService,
  type ProductObservabilitySnapshot,
} from '../../../../../observability/application/ProductObservabilityService.js';
import {
  TelegramOpsInsightPresentationService,
  type TelegramOpsSystemStatusSnapshot,
} from './TelegramOpsInsightPresentationService.js';
import { replyWithTelegramSurfaceResponse } from '../TelegramSurfaceResponseSender.js';


export type TelegramOpsInsightServiceDeps = {
  zavorthBridgePreferenceStore: ZavorthBridgePreferenceStore;
  integrationHubService: IntegrationHubService;
  operatorModeService: OperatorModeService;
  productObservabilityService: ProductObservabilityService;
  runtimeDiagnostics: RuntimeDiagnosticsService;
  capabilityLifecycleService: CapabilityLifecycleService;
};

export class TelegramOpsInsightService {
  private readonly presentationService = new TelegramOpsInsightPresentationService();

  constructor(private readonly deps: TelegramOpsInsightServiceDeps) {}

  public async handleStatus(ctx: Context): Promise<void> {
    const snapshot = this.deps.runtimeDiagnostics.writeSnapshot();
    const productObservability = await this.deps.productObservabilityService
      .buildSnapshot()
      .catch(() => null);
    await replyWithTelegramSurfaceResponse(
      ctx,
      this.presentationService.buildSystemStatusSurfaceResponse(
        snapshot,
        {
          operatorEnabled: this.deps.operatorModeService.isEnabled(),
        },
        productObservability,
      ),
    );
  }

  public async handleCapabilities(ctx: Context, args = ''): Promise<void> {
    const capabilityId = String(args || '').trim().toLowerCase();
    if (capabilityId) {
      const snapshot = this.deps.capabilityLifecycleService.describeCapability(capabilityId);
      const manifest = this.deps.capabilityLifecycleService.getManifest(capabilityId);
      if (!snapshot || !manifest) {
        await ctx.reply(`I did not recognize capability "${capabilityId}". See /capabilities.`);
        return;
      }
      await ctx.reply(this.presentationService.formatCapabilityDetailReply(manifest, snapshot));
      return;
    }

    await ctx.reply(this.formatCapabilitiesReply());
  }

  public async handleProfile(ctx: Context, args: string): Promise<void> {
    const requestedProfile = String(args || '').trim();
    if (!requestedProfile) {
      await ctx.reply(this.presentationService.formatProfileReply(this.deps.capabilityLifecycleService.buildSnapshot()));
      return;
    }

    const nextProfile = this.deps.capabilityLifecycleService.setProfile(
      requestedProfile,
      ctx.from?.id?.toString() || 'unknown',
    );
    await ctx.reply(
      this.presentationService.formatProfileReply(
        this.deps.capabilityLifecycleService.buildSnapshot(),
        `Profile changed to ${nextProfile}. Restart optional sidecars if you want to warm the new track.`,
      ),
    );
  }

  public async handleEnable(ctx: Context, args: string): Promise<void> {
    const tokens = String(args || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const capabilityId = tokens[0] || '';
    const requestedScope = tokens[1] || 'once';
    const scope = requestedScope === 'once' || requestedScope === 'session' || requestedScope === 'host'
      ? requestedScope
      : 'once';
    if (!capabilityId) {
      await ctx.reply('Use /enable <capability> [once|session|host]. See IDs in /capabilities.');
      return;
    }

    const updated = this.deps.capabilityLifecycleService.enableCapability(
      capabilityId,
      ctx.from?.id?.toString() || 'unknown',
      scope,
    );
    if (!updated) {
      await ctx.reply(`I did not recognize capability "${capabilityId}". See /capabilities.`);
      return;
    }

    const approval = updated.approvalRequired
      ? this.deps.capabilityLifecycleService.buildApprovalRequest(
          capabilityId,
          ctx.from?.id?.toString() || 'unknown',
          `Manual enable through /enable ${capabilityId}.`,
        )
      : null;

    await ctx.reply(this.presentationService.formatCapabilityToggleReply('enable', updated, approval));
  }

  public async handleDisable(ctx: Context, args: string): Promise<void> {
    const capabilityId = String(args || '').trim().toLowerCase();
    if (!capabilityId) {
      await ctx.reply('Use /disable <capability>. See IDs in /capabilities.');
      return;
    }

    const updated = this.deps.capabilityLifecycleService.disableCapability(
      capabilityId,
      ctx.from?.id?.toString() || 'unknown',
    );
    if (!updated) {
      await ctx.reply(`I did not recognize capability "${capabilityId}". See /capabilities.`);
      return;
    }

    await ctx.reply(this.presentationService.formatCapabilityToggleReply('disable', updated, null));
  }

  public async handleIntegrations(ctx: Context, args: string): Promise<void> {
    const requestedId = String(args || '').trim();
    await ctx.reply(
      requestedId
        ? this.deps.integrationHubService.renderManifestReport(requestedId)
        : this.deps.integrationHubService.renderCatalogReport(),
    );
  }

  public async handleConnect(ctx: Context, args: string): Promise<void> {
    const rawArgs = String(args || '').trim();
    if (!rawArgs) {
      await ctx.reply('Use /connect <integration>. Examples: /connect openrouter, /connect zerocloud.');
      return;
    }

    const tokens = rawArgs.split(/\s+/).filter(Boolean);
    const requestedId = tokens[0] || '';
    const explicitMode = tokens
      .slice(1)
      .find((entry) => ['api', 'cli', 'docker', 'browser', 'mcp'].includes(entry.toLowerCase()));
    const userId = ctx.from?.id?.toString() || 'unknown';

    await ctx.reply(
      this.deps.integrationHubService.renderConnectReport({
        requestedId,
        requestedBy: userId,
        selectedMode: explicitMode || null,
        persist: true,
      }),
    );
  }

  public async buildModelsReply(): Promise<string> {
    const currentModel = findModelForProvider(config.llmProvider || 'runtime') || 'provider-default';
    const preferredZavorthBridgeModel = await this.deps.zavorthBridgePreferenceStore.getPreferredModel();
    return this.formatModelsReply(currentModel, preferredZavorthBridgeModel);
  }

  public async handleModels(ctx: Context): Promise<void> {
    const currentModel = findModelForProvider(config.llmProvider || 'runtime') || 'provider-default';
    const preferredZavorthBridgeModel = await this.deps.zavorthBridgePreferenceStore.getPreferredModel();
    await replyWithTelegramSurfaceResponse(
      ctx,
      this.presentationService.buildModelsSurfaceResponse(currentModel, preferredZavorthBridgeModel),
    );
  }

  public formatSystemStatusReply(
    snapshot: TelegramOpsSystemStatusSnapshot,
    productObservability: ProductObservabilitySnapshot | null = null,
  ): string {
    return this.presentationService.formatSystemStatusReply(
      snapshot,
      {
        operatorEnabled: this.deps.operatorModeService.isEnabled(),
      },
      productObservability,
    );
  }

  public formatModelsReply(currentModel: string, preferredZavorthBridgeModel: string | null): string {
    return this.presentationService.formatModelsReply(currentModel, preferredZavorthBridgeModel);
  }

  public formatCapabilitiesReply(): string {
    return this.presentationService.formatCapabilitiesReply(this.deps.capabilityLifecycleService.buildSnapshot());
  }
}

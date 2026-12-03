import type { IMessageContext } from '../../../contracts/core/IMessageBroker.js';
import {
  ZavorthChannelActionService,
  type BroadcastCapableGateway,
} from '../../channels/application/services/ZavorthChannelActionService.js';
import type { ParsedCommand } from '../../channels/application/commands/ChannelCommandParser.js';
import { isSharedSurfaceServiceCommandType } from '../../channels/domain/contracts/SharedSurfaceCommandContract.js';
import {
  dispatchSharedSurfaceBuiltinCommand,
  dispatchSharedSurfaceCommandPacks,
  preDispatchSharedSurfaceCommand,
} from '../../surface/presentation/shared-surface/SharedSurfaceCommandDispatch.js';
import {
  buildSharedSurfaceCommandServiceComposition,
  type SharedSurfaceCommandServiceComposition,
  type SharedSurfaceCommandServiceDeps,
} from '../../surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.js';
import { ZavorthSmartCommandSurfaceService } from '../../surface/application/ZavorthSmartCommandSurfaceService.js';
import { SharedSurfaceSlashEnhancementCommandPack } from '../../surface/presentation/shared-surface/SharedSurfaceSlashEnhancementCommandPack.js';
import { ZavorthUserLocalePreferenceService } from '../../../i18n/localization/ZavorthUserLocalePreferenceService.js';

export class SharedSurfaceCommandService {
  private readonly parser!: SharedSurfaceCommandServiceComposition['parser'];
  private channelActionService!: SharedSurfaceCommandServiceComposition['channelActionService'];
  private readonly channelMeshService!: SharedSurfaceCommandServiceComposition['channelMeshService'];
  private readonly discordSurfacePolicyService!: SharedSurfaceCommandServiceComposition['discordSurfacePolicyService'];
  private readonly accessCommandPack!: SharedSurfaceCommandServiceComposition['accessCommandPack'];
  private readonly zavorthBridgeMobileCommandPack!: SharedSurfaceCommandServiceComposition['zavorthBridgeMobileCommandPack'];
  private readonly capabilityCommandPack!: SharedSurfaceCommandServiceComposition['capabilityCommandPack'];
  private readonly codexRemoteCommandPack!: SharedSurfaceCommandServiceComposition['codexRemoteCommandPack'];
  private readonly tenantGovernanceCommandPack!: SharedSurfaceCommandServiceComposition['tenantGovernanceCommandPack'];
  private readonly controlPlaneCommandPack!: SharedSurfaceCommandServiceComposition['controlPlaneCommandPack'];
  private readonly desktopCommandPack!: SharedSurfaceCommandServiceComposition['desktopCommandPack'];
  private readonly ecosystemCommandPack!: SharedSurfaceCommandServiceComposition['ecosystemCommandPack'];
  private readonly gatewayToolingCommandPack!: SharedSurfaceCommandServiceComposition['gatewayToolingCommandPack'];
  private readonly integrationHubCommandPack!: SharedSurfaceCommandServiceComposition['integrationHubCommandPack'];
  private readonly integrationCommandPack!: SharedSurfaceCommandServiceComposition['integrationCommandPack'];
  private readonly learningCommandPack!: SharedSurfaceCommandServiceComposition['learningCommandPack'];
  private readonly memoryCommandPack!: SharedSurfaceCommandServiceComposition['memoryCommandPack'];
  private readonly operationsCommandPack!: SharedSurfaceCommandServiceComposition['operationsCommandPack'];
  private readonly opsCommandPack!: SharedSurfaceCommandServiceComposition['opsCommandPack'];
  private readonly decisionCommandPack!: SharedSurfaceCommandServiceComposition['decisionCommandPack'];
  private readonly runtimeMaintenanceCommandPack!: SharedSurfaceCommandServiceComposition['runtimeMaintenanceCommandPack'];
  private readonly watchModeCommandPack!: SharedSurfaceCommandServiceComposition['watchModeCommandPack'];
  private readonly sessionNodeCommandPack!: SharedSurfaceCommandServiceComposition['sessionNodeCommandPack'];
  private readonly taskControlCommandPack!: SharedSurfaceCommandServiceComposition['taskControlCommandPack'];
  private readonly workflowGovernanceCommandPack!: SharedSurfaceCommandServiceComposition['workflowGovernanceCommandPack'];
  private readonly presentationCommandPack!: SharedSurfaceCommandServiceComposition['presentationCommandPack'];
  private readonly connectCommandPack!: SharedSurfaceCommandServiceComposition['connectCommandPack'];
  private readonly botCommandPack!: SharedSurfaceCommandServiceComposition['botCommandPack'];
  private readonly orgCommandPack!: SharedSurfaceCommandServiceComposition['orgCommandPack'];
  private readonly smartCommandSurface = new ZavorthSmartCommandSurfaceService();
  private readonly slashEnhancementCommandPack = new SharedSurfaceSlashEnhancementCommandPack();
  private readonly localePreferenceService = new ZavorthUserLocalePreferenceService();

  private compositionPromise: Promise<SharedSurfaceCommandServiceComposition> | null = null;
  private initialized = false;
  private pendingBroadcastGateways: Partial<Record<string, BroadcastCapableGateway | null | undefined>> | null = null;

  constructor(private readonly deps: SharedSurfaceCommandServiceDeps) {
    // Sync constructor for tests - lazy initialization
    this.compositionPromise = buildSharedSurfaceCommandServiceComposition(deps);
  }

  public async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    const composition = await this.compositionPromise;
    Object.assign(this, composition);
    this.initialized = true;
    if (this.pendingBroadcastGateways) {
      const pending = this.pendingBroadcastGateways;
      this.pendingBroadcastGateways = null;
      this.attachChannelBroadcastGateways(pending);
    }
  }

  static async create(deps: SharedSurfaceCommandServiceDeps): Promise<SharedSurfaceCommandService> {
    const instance = new SharedSurfaceCommandService(deps);
    await instance.ensureInitialized();
    return instance;
  }

  public attachChannelBroadcastGateways(
    gateways: Partial<Record<string, BroadcastCapableGateway | null | undefined>>,
  ): void {
    if (!this.initialized) {
      this.pendingBroadcastGateways = gateways;
      return;
    }
    this.channelActionService = new ZavorthChannelActionService({
      channelMeshService: this.channelMeshService,
      broadcastGateways: gateways,
    });
    this.integrationCommandPack.setChannelActionService(this.channelActionService);
  }

  public parse(rawText: string): ParsedCommand {
    if (!this.initialized || !this.parser) {
      // Sync fallback for tests - parser should be available immediately
      // This will throw in production if not initialized, which is correct
      throw new Error('SharedSurfaceCommandService not initialized. Call ensureInitialized() or use static create().');
    }
    return this.parser.parse(rawText);
  }

  public isSupportedCommand(commandType: string): boolean {
    const normalized = String(commandType || '').trim().toLowerCase();
    return normalized === '/ping' || isSharedSurfaceServiceCommandType(normalized);
  }

  public async maybeHandle(ctx: IMessageContext, parsed?: ParsedCommand | null): Promise<boolean> {
    await this.ensureInitialized();
    const rawText = String(ctx.rawText || '').trim();
    if (!rawText) {
      return false;
    }

    await this.enrichContextLocale(ctx);

    if (rawText.startsWith('/') && this.smartCommandSurface.canHandle(rawText)) {
      const snapshot = await this.smartCommandSurface.buildSnapshot({
        rawText,
        channel: ctx.platform,
        sessionId: ctx.chatId,
        apply: hasSharedSurfaceFlag(rawText, 'apply'),
        approvalId: extractSharedSurfaceInlineValue(rawText, 'approval-id'),
      });
      await ctx.reply(this.smartCommandSurface.renderText(snapshot));
      return true;
    }

    const preDispatch = await preDispatchSharedSurfaceCommand({
      ctx,
      rawText,
      parsed,
      parse: (value) => this.parse(value),
      discordSurfacePolicyService: this.discordSurfacePolicyService,
    });
    if (preDispatch.kind === 'handled') {
      return true;
    }

    // Agent-first: free text falls through to Telegram agent gateway.
    if (preDispatch.kind === 'pass_to_agent') {
      return false;
    }

    if (await dispatchSharedSurfaceCommandPacks({
      ctx,
      command: preDispatch.command,
      controlPlaneCommandPack: this.controlPlaneCommandPack,
      accessCommandPack: this.accessCommandPack,
      ecosystemCommandPack: this.ecosystemCommandPack,
      integrationHubCommandPack: this.integrationHubCommandPack,
      integrationCommandPack: this.integrationCommandPack,
      learningCommandPack: this.learningCommandPack,
      memoryCommandPack: this.memoryCommandPack,
      operationsCommandPack: this.operationsCommandPack,
      runtimeMaintenanceCommandPack: this.runtimeMaintenanceCommandPack,
      watchModeCommandPack: this.watchModeCommandPack,
      sessionNodeCommandPack: this.sessionNodeCommandPack,
      workflowGovernanceCommandPack: this.workflowGovernanceCommandPack,
      slashEnhancementCommandPack: this.slashEnhancementCommandPack,
      connectCommandPack: this.connectCommandPack,
      botCommandPack: this.botCommandPack,
      orgCommandPack: this.orgCommandPack,
    })) {
      return true;
    }

    if (await dispatchSharedSurfaceBuiltinCommand({
      ctx,
      command: preDispatch.command,
      runtimeDiagnostics: this.deps.runtimeDiagnostics,
      presentationCommandPack: this.presentationCommandPack,
      desktopCommandPack: this.desktopCommandPack,
      gatewayToolingCommandPack: this.gatewayToolingCommandPack,
      codexRemoteCommandPack: this.codexRemoteCommandPack,
      zavorthBridgeMobileCommandPack: this.zavorthBridgeMobileCommandPack,
      tenantGovernanceCommandPack: this.tenantGovernanceCommandPack,
      capabilityCommandPack: this.capabilityCommandPack,
      taskControlCommandPack: this.taskControlCommandPack,
    })) {
      return true;
    }

    if (await this.decisionCommandPack.handle({
      context: ctx,
      parsedCommand: preDispatch.command,
    })) {
      return true;
    }

    return this.opsCommandPack.handle({
      context: ctx,
      parsedCommand: preDispatch.command,
    });
  }

  /**
   * Resolves the effective locale for the user and enriches the message context
   * before any pack runs. Surface-agnostic: works for every channel and surface
   * now and in the future through the canonical user locale preference service.
   */
  private async enrichContextLocale(ctx: IMessageContext): Promise<void> {
    const userId = String(ctx.userId || '').trim();
    if (!userId) {
      return;
    }

    const resolved = await this.localePreferenceService.resolveUserLocale(userId, ctx.locale);
    ctx.locale = resolved;
  }
}

function hasSharedSurfaceFlag(rawText: string, name: string): boolean {
  const escaped = name.replace(/[.*+...^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)--${escaped}(?:\\s|$)`, 'i').test(String(rawText || ''));
}

function extractSharedSurfaceInlineValue(rawText: string, name: string): string | null {
  const escaped = name.replace(/[.*+...^${}()|[\]\\]/g, '\\$&');
  const match = String(rawText || '').match(new RegExp(`(?:^|\\s)--${escaped}\\s+([^\\s]+)`, 'i'));
  return match?.[1]?.trim() || null;
}

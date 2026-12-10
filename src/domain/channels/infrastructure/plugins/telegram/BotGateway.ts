import type { Bot, Context, InlineKeyboard } from 'grammy';
import type { TaskManager } from '../../../../../domain/execution/orchestrator/TaskManager.js';
import type { LogRepository } from '../../../../../shared/infrastructure/storage/LogRepository.js';
import type { ExecutionGateway } from '../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import type { PermissionService } from '../../../../../../src/domain/security/application/services/PermissionService.js';
import type { PermissionRequest } from '../../../../../contracts/core/PermissionRequest.js';
import type { IMessageContext, SurfacePolicyContext } from '../../../../../contracts/core/IMessageBroker.js';
import type { LiveChannelBroadcastGatewayContract } from '../../../../../contracts/core/PlatformContract.js';
import type { ChannelIngressGateways } from '../../../../../application/services/ZavorthControlService.js';
import type { RuntimeCompositionService } from '../../../../infrastructure/application/RuntimeCompositionService.js';
import type { BroadcastCapableGateway } from '../../../../../domain/channels/application/services/ZavorthChannelActionService.js';
import type { TelegramPermissionController } from './controllers/TelegramPermissionController.js';
import type { TelegramEchoApprovalController } from './controllers/TelegramToolRuntimeApprovalController.js';
import type { TelegramOpsController } from './controllers/TelegramOpsController.js';
import type { TelegramExecutionController } from './controllers/TelegramExecutionController.js';
import type { TelegramPipelineController } from './controllers/TelegramPipelineController.js';
import type { SurfaceTaskDispatchService } from '../../../../../domain/execution/orchestrator/SurfaceTaskDispatchService.js';
import type { SurfaceDecisionSpine } from '../../../../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';
import type { ChannelCommandParser } from '../../../../../domain/channels/application/commands/ChannelCommandParser.js';
import type { TelegramTaskOrchestrationController } from './controllers/TelegramTaskOrchestrationController.js';
import type { HostIdentityService } from '../../../../../application/services/HostIdentityService.js';
import type { SurfaceCommandBoundary } from '../../../../../api/internal/InternalSurfaceApiCompat.js';
import type { BotGatewaySupport } from './bot-gateway/BotGatewaySupport.js';
import type { OutputStageService } from '../../../../surface/application/OutputStageService.js';
import { BotGatewayState } from './bot-gateway/BotGatewayState.js';
import { initializeBotGateway, type BotGatewayRuntimeOptions } from './bot-gateway/BotGatewayBootstrap.js';
import type { NaturalConversationIngressMetadata } from './bot-gateway/support/BotGatewayMessageProcessing.js';
import type { CentralChannelRuntimeContract } from '../../channel-core/CentralChannelRuntimeContract.js';
import {
  getOrCreateBotGatewaySupport,
  type BotGatewaySupportHost,
} from './bot-gateway/BotGatewaySupportComposition.js';
import { buildTelegramPolicyContext } from './bot-gateway/support/TelegramPolicyContext.js';


import type { IBotGateway } from '../../../../channels/domain/contracts/IBotGateway.js';
import { logger } from '../../../../../logger.js';

export class BotGateway extends BotGatewayState implements LiveChannelBroadcastGatewayContract, IBotGateway {
  constructor(
    token: string,
    private taskManager: TaskManager,
    private logRepo: LogRepository,
    runtimeComposition?: RuntimeCompositionService,
    runtimeOptions?: BotGatewayRuntimeOptions,
  ) {
    super();
    initializeBotGateway(this, token, taskManager, logRepo, runtimeComposition, runtimeOptions);
  }

  public getHelpText(): string {
    return this.menuController.getHelpText();
  }

  private getBotGatewaySupportInstance(): BotGatewaySupport {
    return getOrCreateBotGatewaySupport(this as unknown as BotGatewaySupportHost);
  }

  /** The shared CoreOrchestrator handles natural-language routing when attached. */
  private coreOrchestrator: { processMessage(ctx: IMessageContext): Promise<void> } | null = null;

  public attachCoreOrchestrator(orchestrator: { processMessage(ctx: IMessageContext): Promise<void> }): void {
    this.coreOrchestrator = orchestrator;
  }

  public getCoreOrchestrator(): { processMessage(ctx: IMessageContext): Promise<void> } | null {
    return this.coreOrchestrator;
  }

  private centralChannelRuntime: CentralChannelRuntimeContract | null = null;

  public attachCentralChannelRuntime(runtime: CentralChannelRuntimeContract): void {
    this.centralChannelRuntime = runtime;
  }

  public getCentralChannelRuntime(): CentralChannelRuntimeContract | null {
    return this.centralChannelRuntime;
  }

  public registerOutgoingTracker(): void {
    this.getBotGatewaySupportInstance().registerOutgoingTracker();
  }

  public registerMiddlewares(): void {
    this.getBotGatewaySupportInstance().registerMiddlewares();
  }

  public registerHandlers(): void {
    this.getBotGatewaySupportInstance().registerHandlers();
  }

  private async processTextMessage(
    ctx: Context,
    text: string,
    inlineData?: Array<{ mimeType: string; data: string }>,
    ingressMetadata?: NaturalConversationIngressMetadata,
  ): Promise<void> {
    await this.getBotGatewaySupportInstance().processTextMessage(ctx, text, inlineData, ingressMetadata);
  }

  private async processGroupCommand(ctx: Context, text: string): Promise<void> {
    await this.getBotGatewaySupportInstance().processGroupCommand(ctx, text);
  }

  private async canUseInteractiveGroupAi(ctx: Context): Promise<boolean> {
    return this.getBotGatewaySupportInstance().canUseInteractiveGroupAi(ctx);
  }

  public async recordIncomingMessageTelemetry(
    chatId: string,
    userId: string,
    text: string,
    chatType: string,
  ): Promise<void> {
    await this.getBotGatewaySupportInstance().recordIncomingMessageTelemetry(chatId, userId, text, chatType);
  }

  public buildSharedSurfaceTelegramContext(
    ctx: Context,
    rawText: string,
    chatId: string,
    userId: string,
  ) {
    return this.getBotGatewaySupportInstance().buildSharedSurfaceTelegramContext(ctx, rawText, chatId, userId);
  }

  public async resolveWorkspaceCommandInput(
    rawText: string,
    parsed: Parameters<BotGatewaySupport['resolveWorkspaceCommandInput']>[1],
  ): Promise<ReturnType<BotGatewaySupport['resolveWorkspaceCommandInput']>> {
    return this.getBotGatewaySupportInstance().resolveWorkspaceCommandInput(rawText, parsed);
  }

  public resolveRuntimeAdapterRole(task: unknown): string {
    return this.getBotGatewaySupportInstance().resolveRuntimeAdapterRole(task);
  }

  public resolveApprovedExternalAccessPath(result: unknown): string {
    return this.getBotGatewaySupportInstance().resolveApprovedExternalAccessPath(result);
  }

  public toWslPath(targetPath: string): string {
    return this.getBotGatewaySupportInstance().toWslPath(targetPath);
  }

  public buildPermissionKeyboard(permission: PermissionRequest): InlineKeyboard {
    return this.permissionController.buildPermissionKeyboard(permission);
  }
  public resolveBroadcastRecipients(roles: string[] = ['admin']): string[] {
    return this.getBotGatewaySupportInstance().resolveBroadcastRecipients(roles);
  }
  public async broadcast(message: string, roles: string[] = ['admin']): Promise<void> {
    await this.getBotGatewaySupportInstance().broadcast(message, roles);
  }
  public async sendToChat(chatId: string, message: string): Promise<void> {
    await this.getBotGatewaySupportInstance().sendToChat(chatId, message);
  }

  public async start(): Promise<void> {
    await this.getBotGatewaySupportInstance().start();
  }

  public async startZavorthControlSurface(): Promise<void> {
    await this.getBotGatewaySupportInstance().startZavorthControlSurface();
  }

  public getExecutionGateway(): ExecutionGateway {
    return this.executionGateway;
  }

  /**
   * Telegram authority context for governed command planes: execute-tier
   * allowance from the gateway-owned tier guard plus the owner/trusted role
   * table from config.
   */
  public readonly policyContextProvider = (userId: string | null): SurfacePolicyContext =>
    buildTelegramPolicyContext({
      tierGuard: this.executionGateway?.getActiveGuard() ?? null,
      userId,
    });

  public getExecutionController(): TelegramExecutionController {
    return this.executionController;
  }

  public getPermissionService(): PermissionService {
    return this.permissionService;
  }

  public getPermissionController(): TelegramPermissionController {
    return this.permissionController;
  }

  public getEchoApprovalController(): TelegramEchoApprovalController {
    return this.echoApprovalController;
  }

  public getOpsController(): TelegramOpsController {
    return this.opsController;
  }

  public getSurfaceDecisionSpine(): SurfaceDecisionSpine {
    return this.permissionController.getDecisionSpine();
  }

  public getBotApi(): Bot['api'] {
    return this.bot.api;
  }

  public isStarted(): boolean {
    return this.getBotGatewaySupportInstance().isStarted();
  }

  public getIdentityHints(): { linkedBy: string; verificationMethod: string } {
    return {
      linkedBy: 'telegram-bot-gateway',
      verificationMethod: 'telegram-bot-token',
    };
  }

  public getSurfaceTaskDispatcher(): SurfaceTaskDispatchService {
    return this.surfaceTaskDispatcher;
  }

  public getParser(): ChannelCommandParser {
    return this.parser;
  }

  public getTaskOrchestrationController(): TelegramTaskOrchestrationController {
    return this.taskOrchestrationController;
  }

  public getHostIdentityService(): HostIdentityService {
    return this.hostIdentityService;
  }

  public getEchoOutputStage(): OutputStageService {
    return this.outputStage;
  }

  public getWorkflowController(): TelegramPipelineController {
    return this.pipelineController;
  }

  public attachChannelBroadcastGateways(
    gateways: Partial<Record<string, BroadcastCapableGateway | null | undefined>>,
  ): void {
    this.zavorthControlService.attachChannelBroadcastGateways(gateways);
  }

  public getSharedSurfaceCommandService(): SurfaceCommandBoundary | null {
    return this.sharedSurfaceCommandService;
  }

  public attachSharedSurfaceCommandService(service: SurfaceCommandBoundary): void {
    this.sharedSurfaceCommandService = service;
    try {
      this.getBotGatewaySupportInstance().attachSharedSurfaceCommandService(service);
    } catch (error) { logger.debug('Support may not be initialized yet; field is still set for later reads.', error); }
  }

  public attachChannelIngressGateways(gateways: ChannelIngressGateways): void {
    this.zavorthControlService.attachChannelIngressGateways(gateways);
  }

  public formatPermissionCreatedMessage(permission: PermissionRequest): string {
    return this.permissionController.formatPermissionCreatedMessage(permission);
  }
}





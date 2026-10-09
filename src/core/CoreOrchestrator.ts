import { IMessageBroker, IMessageContext } from '../contracts/IMessageBroker.js';
import { PlatformGatewayContract, PlatformKey, TaskSource } from '../contracts/PlatformContract.js';
import { LogRepository } from '../storage/LogRepository.js';
import type { SurfaceTaskDispatcherLike, SurfaceControllerContext } from '../orchestrator/SurfaceRuntime.js';
import type { EchoOutputStageService } from '../services/EchoOutputStageService.js';
import { ChannelCommandParser } from '../channels/commands/ChannelCommandParser.js';
import {
  createInternalSurfaceCommandApi,
  type SurfaceCommandBoundary,
} from '../api/internal/InternalSurfaceApiCompat.js';
import { DiscordSurfacePolicyService } from '../services/DiscordSurfacePolicyService.js';
import { ParticipantIdentityService } from '../channels/identity/ParticipantIdentityService.js';
import type { CanonicalChannelPlatform } from '../channels/contracts/ChannelMessageContract.js';
import { SurfaceOperationalIntentService } from '../services/SurfaceOperationalIntentService.js';
import { randomUUID } from 'crypto';

import {
  formatSharedSurfaceUnavailableReply,
  isSharedSurfaceCommandType,
} from '../services/SharedSurfaceCommandContract.js';

import type { ZavorthResponseDecision } from '../contracts/ZavorthResponseDecisionContract.js';
import { ContextEngine } from '../context-engine/ContextEngine.js';
import type { LegacyUnifiedGatewayAdapter } from '../context-engine/LegacyUnifiedGatewayAdapter.js';
import { NaturalLanguageRouter } from '../cognitive-firewall/NaturalLanguageRouter.js';
import type {
  SurfaceApprovalDecisionAction,
  SurfaceApprovalDecisionOutcome,
  SurfaceApprovalDecisionRequest,
  SurfaceApprovalDecisionScope,
} from '../contracts/core/SurfaceApprovalDecisionContract.js';
import type {
  UniversalAgentChannel,
  UniversalAgentExecutor,
  UniversalAgentRunResult,
  UniversalReplyPort,
  ZavorthAgentGateway,
} from '../runtime/agent/index.js';
import { UNIVERSAL_AGENT_CHANNELS } from '../runtime/agent/UniversalAgentRuntimeTypes.js';
import { normalizeChannelId } from '../channels/normalizeChannelId.js';
import { canActorWriteLearning } from '../services/ZavorthLearningWriteAuth.js';
import { resolveSurfaceProfileForChannel } from '../domain/surface/application/surface-affordance/SurfaceProfileRegistry.js';
import { supportsUnifiedGatewayIngress } from '../domain/surface/application/surface-affordance/SurfaceCapabilityPredicates.js';

const UNIVERSAL_AGENT_CHANNEL_SET = new Set<string>(UNIVERSAL_AGENT_CHANNELS);
import { asErrorLike, errorMessage } from '../utils/errorLike.js';
type ParsedCoreCommand = ReturnType<ChannelCommandParser['parse']>;

type CoreOrchestratorPipelineState = {
  ctx: IMessageContext;
  rawText: string;
  parsed: ParsedCoreCommand | null;
  shouldUseLegacyUnifiedGatewayIngress: boolean;
};

type CoreOrchestratorPipelineHandler = {
  id: string;
  priority: number;
  handle: (state: CoreOrchestratorPipelineState) => Promise<boolean>;
};

/**
 * CoreOrchestrator
 * Central message broker that processes clean text from every channel surface.
 * Gateways only forward the message and provide the reply callback.
 */
export class CoreOrchestrator implements IMessageBroker {
  private gateways: Map<PlatformKey, PlatformGatewayContract> = new Map();
  private surfaceTaskDispatcher: SurfaceTaskDispatcherLike | null = null;
  private readonly commandParser = new ChannelCommandParser();
  private sharedSurfaceCommandService: SurfaceCommandBoundary | null = null;
  private readonly discordSurfacePolicyService: DiscordSurfacePolicyService;
  private contextEngine: ContextEngine | null = null;
  private legacyUnifiedGateway: Pick<LegacyUnifiedGatewayAdapter, 'recordEvent' | 'handleEvent'> | null = null;
  private agentGateway: Pick<ZavorthAgentGateway, 'handle'> | null = null;
  private echoOutputStage: Pick<EchoOutputStageService, 'deliver'> | null = null;
  private readonly naturalRouter = new NaturalLanguageRouter();
  private participantIdentity = new ParticipantIdentityService();
  private readonly surfaceOperationalIntentService: Pick<SurfaceOperationalIntentService, 'decideResponse'>;
  private readonly replyObservers: Array<(reply: { platform: string; chatId: string | null; userId: string | null; text: string }) => void> = [];

  constructor(
    private logRepo: LogRepository,
    discordSurfacePolicyService: DiscordSurfacePolicyService = new DiscordSurfacePolicyService(),
    surfaceOperationalIntentService: Pick<
      SurfaceOperationalIntentService,
      'decideResponse'
    > = new SurfaceOperationalIntentService(),
  ) {
    this.discordSurfacePolicyService = discordSurfacePolicyService;
    this.surfaceOperationalIntentService = surfaceOperationalIntentService;
  }

  public registerGateway(platform: PlatformKey, gateway: PlatformGatewayContract): void {
    this.gateways.set(platform, gateway);
    this.logRepo.log('info', 'CoreOrchestrator', `Gateway registered: ${platform}`);
  }

  public attachSurfaceTaskDispatcher(dispatcher: SurfaceTaskDispatcherLike): void {
    this.surfaceTaskDispatcher = dispatcher;
  }

  public attachSharedSurfaceCommandService(service: SurfaceCommandBoundary): void {
    this.sharedSurfaceCommandService = service;
  }

  /**
   * Connects ContextEngine to the orchestrator during bootstrap.
   */
  public attachContextEngine(engine: ContextEngine): void {
    this.contextEngine = engine;
    this.logRepo.log('info', 'CoreOrchestrator', 'ContextEngine connected to CoreOrchestrator.');
  }

  public attachLegacyUnifiedGatewayAdapter(
    gateway: Pick<LegacyUnifiedGatewayAdapter, 'recordEvent' | 'handleEvent'>,
  ): void {
    this.legacyUnifiedGateway = gateway;
    this.logRepo.log('info', 'CoreOrchestrator', 'LegacyUnifiedGatewayAdapter connected as ingress fallback.');
  }

  public attachAgentGateway(gateway: Pick<ZavorthAgentGateway, 'handle'> | null): void {
    this.agentGateway = gateway;
    this.logRepo.log('info', 'CoreOrchestrator', 'ZavorthAgentGateway connected as canonical natural ingress.');
  }

  public attachEchoOutputStage(stage: Pick<EchoOutputStageService, 'deliver'> | null): void {
    this.echoOutputStage = stage;
    this.logRepo.log('info', 'CoreOrchestrator', 'EchoOutputStage connected to the output bus.');
  }

  /** Shared participant identity store (multi-speaker attribution across surfaces). */
  public attachParticipantIdentityService(service: ParticipantIdentityService): void {
    this.participantIdentity = service;
    this.logRepo.log('info', 'CoreOrchestrator', 'ParticipantIdentityService connected to natural ingress.');
  }

  /** Canonical participant platform for an agent channel, or null when outside the vocabulary. */
  private resolveParticipantPlatform(channel: string): CanonicalChannelPlatform | null {
    const CANONICAL = ['web', 'telegram', 'discord', 'slack', 'whatsapp', 'signal', 'imessage', 'teams', 'email', 'api'] as const;
    return (CANONICAL as readonly string[]).includes(channel)
      ? channel as CanonicalChannelPlatform
      : null;
  }

  /**
   * Registers the sender and returns text attributed with the speaker tag for
   * group conversations. Direct messages keep the raw text verbatim.
   */
  private attributeGroupTurn(
    ctx: IMessageContext,
    platform: CanonicalChannelPlatform,
    text: string,
  ): { attributedText: string; roster: string | null } {
    try {
      const attribution = this.participantIdentity.attributeTurn({
        platform,
        chatId: ctx.chatId,
        userId: ctx.userId,
        ...(ctx.senderDisplayName ? { displayName: ctx.senderDisplayName } : {}),
        isGroup: ctx.isGroup,
        rawText: text,
      });
      return {
        attributedText: attribution.attributedText,
        roster: attribution.isGroup
          ? this.participantIdentity.formatGroupRoster(platform, ctx.chatId) || null
          : null,
      };
    } catch (error: unknown) {
      this.logRepo.log('warn', 'CoreOrchestrator', `Participant attribution failed: ${errorMessage(error)}`);
      return { attributedText: text, roster: null };
    }
  }

  /**
   * Registers an observer for every reply the orchestrator delivers, on any
   * surface. Surfaces that cannot show replies themselves (offline mock
   * gateways, test harnesses, observability sinks) get a channel-agnostic
   * capture path instead of hooking gateway internals.
   */
  public onReply(observer: (reply: { platform: string; chatId: string | null; userId: string | null; text: string }) => void): void {
    this.replyObservers.push(observer);
  }

  private notifyReplyObservers(ctx: IMessageContext, text: string): void {
    for (const observer of this.replyObservers) {
      try {
        observer({
          platform: String(ctx.platform || 'unknown'),
          chatId: ctx.chatId ?? null,
          userId: ctx.userId ?? null,
          text,
        });
      } catch (error: unknown) {
        this.logRepo.log('warn', 'CoreOrchestrator', `Reply observer failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  public async processMessage(ctx: IMessageContext): Promise<void> {
    const rawText = String(ctx.rawText || '').trim();
    const parsed = rawText ? this.commandParser.parse(rawText) : null;
    const preflightState: CoreOrchestratorPipelineState = {
      ctx,
      rawText,
      parsed,
      shouldUseLegacyUnifiedGatewayIngress: this.shouldUseLegacyUnifiedGatewayIngress(ctx, rawText),
    };
    for (const handler of this.buildPreflightPipeline()) {
      if (await handler.handle(preflightState)) {
        return;
      }
    }

    this.logRepo.log(
      'info',
      'CoreOrchestrator',
      `Processing message from ${ctx.platform} (User: ${ctx.userId}): ${ctx.rawText.substring(0, 50)}`,
    );
    if (await this.tryHandleNaturalMessageThroughAgentGateway(ctx, rawText)) {
      return;
    }

    const shouldUseLegacyUnifiedGatewayIngress = this.shouldUseLegacyUnifiedGatewayIngress(ctx, rawText);

    if ((this.legacyUnifiedGateway || this.contextEngine) && rawText && !shouldUseLegacyUnifiedGatewayIngress) {
      const event = {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        surface: ctx.platform,
        chatId: ctx.chatId,
        userId: ctx.userId,
        role: 'user',
        content: rawText,
        inlineData: ctx.inlineData,
      } as const;
      if (this.legacyUnifiedGateway) {
        this.legacyUnifiedGateway.recordEvent(event);
      } else {
        this.contextEngine?.pushEvent(event);
      }
    }

    if (rawText && !rawText.startsWith('/')) {
      const route = this.naturalRouter.route(rawText);
      this.logRepo.log(
        'info',
        'NaturalRouter',
        `[${ctx.platform}] Intent: ${route.intentCategory} | FastModel: ${route.useFastModel} | ${route.firewallStats}`,
      );

      // Enrich context with classification for downstream use
      ctx.__naturalRoute = route;
    }

    if (!String(ctx.rawText || '').trim()) {
      return;
    }

    if (shouldUseLegacyUnifiedGatewayIngress) {
      await this.legacyUnifiedGateway!.handleEvent({
        surface: ctx.platform,
        chatId: ctx.chatId,
        userId: ctx.userId,
        text: rawText,
        isGroup: ctx.isGroup,
        inlineData: ctx.inlineData,
        reply: async (text: string) => {
          await this.deliverOutput(ctx, text, rawText);
        },
        metadata: {
          stage: 'legacy-unified-conversation-fallback-v1',
          transport: ctx.transport || 'text',
          messageId: ctx.messageId || null,
          channelId: ctx.channelId || null,
          threadId: ctx.threadId || null,
          attachments: ctx.attachments || [],
          nativeCommand: ctx.nativeCommand || null,
          composerPayload: ctx.composerPayload || null,
        },
      });
      return;
    }

    if (!this.surfaceTaskDispatcher) {
      await this.deliverOutput(ctx, 'The multichannel runtime has not received a shared dispatcher yet.', rawText);
      return;
    }

    await this.surfaceTaskDispatcher.dispatchTaskMessage({
      ctx: ctx as unknown as SurfaceControllerContext,
      platform: ctx.platform,
      chatId: ctx.chatId,
      text: rawText || ctx.rawText,
      sourceUserId: ctx.userId,
      fallbackRuntimeUserId: ctx.userId,
      source: ctx.platform as TaskSource,
      composerPayload: ctx.composerPayload || null,
      inlineData: ctx.inlineData,
      identity: this.resolveSurfaceIdentityHints(ctx.platform),
      surfacePolicy: resolveSurfaceProfileForChannel(ctx.platform).isSharedPublicSpace
        ? {
            publicServerMode: this.discordSurfacePolicyService.isPublicServerMode(),
            forceApprovalForExecution: this.discordSurfacePolicyService.isPublicServerMode() && ctx.isGroup,
            transport: ctx.transport || null,
          }
        : null,
    });
  }

  /**
   * First-class typed ingress for surface approval decisions (Discord taps and
   * numbered/slash consumption). Runs the same broker-side gate sequence a
   * typed `/approve <ref> <scope>` / `/reject <ref>` message would experience —
   * shared-surface command boundary first, then public-server and unsupported
   * slash fallbacks — and delegates to the same approval spine, so receipts and
   * error semantics stay identical to the text path.
   */
  public async resolveSurfaceApprovalDecision(
    request: SurfaceApprovalDecisionRequest,
  ): Promise<SurfaceApprovalDecisionOutcome> {
    const action: SurfaceApprovalDecisionAction =
      request.action === 'deny' ? 'deny' : 'approve';
    const ref = String(request.ref || '').trim();
    const scope = resolveSurfaceApprovalDecisionScope(request.scope, action);
    const parsedCommand = this.commandParser.parse(buildSurfaceApprovalDecisionCommandText(action, ref, scope));
    const commandText = `${parsedCommand.command_type}${parsedCommand.command_args ? ` ${parsedCommand.command_args}` : ''}`;
    const context = this.buildSurfaceApprovalDecisionContext(request, commandText);

    const replies: string[] = [];
    const state: CoreOrchestratorPipelineState = {
      ctx: captureRepliesOnContext(context, replies),
      rawText: commandText,
      parsed: parsedCommand,
      shouldUseLegacyUnifiedGatewayIngress: false,
    };

    const handledBySharedBoundary = await this.handleSharedSurfaceCommandApi(state);
    if (handledBySharedBoundary) {
      return {
        status: 'executed',
        action,
        ref,
        scope,
        replies,
        reason: null,
      };
    }

    if (this.appliesSharedPublicSpaceGate(state)) {
      const profile = resolveSurfaceProfileForChannel(state.ctx.platform);
      const reason = `On public ${profile.label}, use Zavorth slash commands in allowed channels.`;
      await this.deliverOutput(state.ctx, reason, state.rawText);
      replies.push(reason);
      return { status: 'blocked', action, ref, scope, replies, reason };
    }

    const reason = formatSharedSurfaceUnavailableReply(context.platform);
    await this.deliverOutput(state.ctx, reason, String(state.rawText || ''));
    replies.push(reason);
    return { status: 'boundary-unavailable', action, ref, scope, replies, reason };
  }

  private appliesSharedPublicSpaceGate(state: CoreOrchestratorPipelineState): boolean {
    return (
      resolveSurfaceProfileForChannel(state.ctx.platform).isSharedPublicSpace === true &&
      Boolean(state.ctx.isGroup) &&
      state.ctx.transport === 'text' &&
      this.discordSurfacePolicyService.isPublicServerMode()
    );
  }

  private buildSurfaceApprovalDecisionContext(
    request: SurfaceApprovalDecisionRequest,
    commandText: string,
  ): IMessageContext {
    return {
      platform: request.platform,
      userId: String(request.userId || '').trim(),
      chatId: String(request.chatId || '').trim(),
      isGroup: Boolean(request.isGroup),
      rawText: commandText,
      messageId: request.messageId ?? null,
      channelId: request.channelId ?? null,
      threadId: request.threadId ?? null,
      transport: request.transport || 'interaction',
      attachments: [],
      composerPayload: null,
      nativeCommand: null,
      reply: async (text: string) => {
        await request.reply(text);
      },
      editMessage: async (messageId: string, text: string) => {
        if (request.editMessage) {
          await request.editMessage(messageId, text);
          return;
        }
        await request.reply(text);
      },
    };
  }

  public async broadcast(message: string, roles: string[] = ['admin']): Promise<void> {
    const normalizedRoles = Array.from(
      new Set(
        (roles || [])
          .map((role) =>
            String(role || '')
              .trim()
              .toLowerCase(),
          )
          .filter(Boolean),
      ),
    );

    for (const [platform, gateway] of this.gateways.entries()) {
      if (typeof gateway.broadcast === 'function') {
        const roleAware =
          gateway.supportsRoleAwareBroadcast === true || typeof gateway.resolveBroadcastRecipients === 'function';

        if (normalizedRoles.length > 0 && !roleAware) {
          this.logRepo.log(
            'warn',
            'CoreOrchestrator',
            `Gateway ${platform} ignored in role broadcast because it does not declare role routing support yet.`,
          );
          continue;
        }

        await gateway.broadcast(message, normalizedRoles);
      }
    }
  }

  public getRegisteredPlatforms(): PlatformKey[] {
    return Array.from(this.gateways.keys());
  }

  private buildPreflightPipeline(): CoreOrchestratorPipelineHandler[] {
    return [
      {
        id: 'shared-surface-command-api',
        priority: 10,
        handle: (state: CoreOrchestratorPipelineState) => this.handleSharedSurfaceCommandApi(state),
      },
      {
        id: 'discord-public-server-gate',
        priority: 20,
        handle: (state: CoreOrchestratorPipelineState) => this.handleSharedPublicSpaceGate(state),
      },
      {
        id: 'unsupported-slash-command-gate',
        priority: 30,
        handle: (state: CoreOrchestratorPipelineState) => this.handleUnsupportedSlashCommandGate(state),
      },
    ].sort((left, right) => left.priority - right.priority);
  }

  private async handleSharedSurfaceCommandApi(state: CoreOrchestratorPipelineState): Promise<boolean> {
    const { ctx, rawText, parsed } = state;
    if (!rawText || !parsed) {
      return false;
    }

    const sharedSurfaceApi = createInternalSurfaceCommandApi(this.sharedSurfaceCommandService);
    if (!sharedSurfaceApi) {
      return false;
    }

    const result = await sharedSurfaceApi.handleCommand({
      context: ctx,
      parsedCommand: parsed,
      request: {
        surface: String(ctx.platform || 'unknown'),
        requestedBy: ctx.userId,
        chatId: ctx.chatId,
        threadId: ctx.threadId || null,
        correlation: {
          sessionId: ctx.threadId || ctx.chatId || null,
        },
        metadata: {
          transport: ctx.transport || null,
        },
      },
    });
    if (result.status === 'not_handled') {
      return false;
    }

    if (!result.ok && result.messages.length === 0 && result.summary) {
      await this.deliverOutput(ctx, result.summary, rawText);
    }
    return true;
  }

  private async handleSharedPublicSpaceGate(state: CoreOrchestratorPipelineState): Promise<boolean> {
    const { ctx, rawText } = state;
    if (
      !rawText ||
      resolveSurfaceProfileForChannel(ctx.platform).isSharedPublicSpace !== true ||
      !ctx.isGroup ||
      ctx.transport !== 'text' ||
      !this.discordSurfacePolicyService.isPublicServerMode()
    ) {
      return false;
    }

    if (rawText.startsWith('/')) {
      const profileLabel = resolveSurfaceProfileForChannel(ctx.platform).label;
      await this.deliverOutput(ctx, `On public ${profileLabel}, use Zavorth slash commands in allowed channels.`, rawText);
    }
    return true;
  }

  private async handleUnsupportedSlashCommandGate(state: CoreOrchestratorPipelineState): Promise<boolean> {
    const { ctx, rawText, parsed } = state;
    if (!rawText.startsWith('/') || !parsed || this.isSharedSurfaceCommand(parsed.command_type)) {
      return false;
    }

    await this.deliverOutput(ctx, formatSharedSurfaceUnavailableReply(ctx.platform), rawText);
    return true;
  }

  private isSharedSurfaceCommand(commandType: string): boolean {
    return isSharedSurfaceCommandType(commandType, Boolean(this.sharedSurfaceCommandService));
  }

  private shouldUseLegacyUnifiedGatewayIngress(ctx: IMessageContext, rawText: string): boolean {
    if (!this.legacyUnifiedGateway || !rawText || rawText.startsWith('/')) {
      return false;
    }

    if (process.env.ZAVORTH_LEGACY_UNIFIED_GATEWAY_INGRESS === '0') {
      return false;
    }

    const platform = String(ctx.platform || '')
      .trim()
      .toLowerCase();
    // Channel-agnostic: the surface profile declares whether this transport
    // supports the unified gateway ingress. The orchestrator never names a channel.
    return supportsUnifiedGatewayIngress(resolveSurfaceProfileForChannel(platform));
  }

  private async tryHandleNaturalMessageThroughAgentGateway(ctx: IMessageContext, rawText: string): Promise<boolean> {
    const text = String(rawText || '').trim();
    if (!this.agentGateway || !text || text.startsWith('/')) {
      return false;
    }

    if (!ctx.__naturalRoute) {
      const route = this.naturalRouter.route(text);
      this.logRepo.log(
        'info',
        'NaturalRouter',
        `[${ctx.platform}] Intent: ${route.intentCategory} | FastModel: ${route.useFastModel} | ${route.firewallStats}`,
      );
      ctx.__naturalRoute = route;
    }

    const channel = this.resolveUniversalAgentChannel(ctx.platform);
    const sessionId = this.resolveAgentSessionId(ctx);
    // Speaker identity is registered on every natural turn; group text carries
    // the [Name]: tag so the model never confuses who said what.
    const participantPlatform = this.resolveParticipantPlatform(channel);
    const attribution = participantPlatform
      ? this.attributeGroupTurn(ctx, participantPlatform, text)
      : { attributedText: text, roster: null };
    const responseDecision = await this.surfaceOperationalIntentService.decideResponse({
      surface: String(ctx.platform || 'unknown'),
      text,
      hasAttachments: this.hasAttachmentPayload(ctx),
      explicitExecution: false,
      capabilityIds: this.resolveComposerCapabilityIds(ctx.composerPayload),
    });
    const shouldBridgeToSurfaceDispatcher = this.shouldBridgeAgentRunToSurfaceDispatcher(responseDecision.responsePath);
    const executor =
      shouldBridgeToSurfaceDispatcher && this.surfaceTaskDispatcher
        ? this.createSurfaceTaskDispatcherExecutor(ctx, text, responseDecision)
        : undefined;

    let result: UniversalAgentRunResult;
    try {
      result = await this.agentGateway.handle(
        {
          requestId: ctx.messageId || undefined,
          traceId: null,
          userId: ctx.userId,
          channel,
          sessionId,
          text: attribution.attributedText,
          workspace: null,
          replyPort: this.buildAgentReplyPort(ctx, channel),
          requestedTools: responseDecision.requestedTools,
          modelProfile: {
            routingPolicy: 'gateway',
            supportsTools: true,
          },
          metadata: {
            source: 'core-orchestrator',
            platform: ctx.platform,
            transport: ctx.transport || 'text',
            chatId: ctx.chatId,
            channelId: ctx.channelId || null,
            threadId: ctx.threadId || null,
            messageId: ctx.messageId || null,
            isGroup: ctx.isGroup,
            participantRoster: attribution.roster,
            attachments: ctx.attachments || [],
            inlineDataCount: ctx.inlineData?.length || 0,
            nativeCommand: ctx.nativeCommand || null,
            composerPayload: ctx.composerPayload || null,
            naturalRoute: ctx.__naturalRoute || null,
            responseDecision,
            artifactPolicy: responseDecision.artifactPolicy,
            legacyUnifiedGatewayAvailable: Boolean(this.legacyUnifiedGateway),
            legacyUnifiedGatewayBypassed: Boolean(this.legacyUnifiedGateway),
            surfaceTaskDispatcherAvailable: Boolean(this.surfaceTaskDispatcher),
            surfaceTaskDispatcherDeferred: shouldBridgeToSurfaceDispatcher,
            allowLearningWrite: canActorWriteLearning({
              surface: String(ctx.platform || channel || 'unknown'),
              userId: ctx.userId,
              chatId: ctx.chatId,
              // Fail-closed: only channel-attested owner/trusted standing proves a writable role.
              actorRole: ctx.policyContextProvider?.().ownerOrTrusted === true ? 'trusted' : null,
            }),
          },
        },
        executor ? { executor } : {},
      );
    } catch (error: unknown) {
      asErrorLike(error);
      this.logRepo.log(
        'warn',
        'CoreOrchestrator',
        `ZavorthAgentGateway failed on natural ingress; keeping the legacy fallback: ${errorMessage(error)}`,
      );
      return false;
    }

    await this.deliverAgentGatewayResult(ctx, result, text);
    return true;
  }

  private shouldBridgeAgentRunToSurfaceDispatcher(responsePath: string): boolean {
    return responsePath === 'agent-runtime' || responsePath === 'approval-gate' || responsePath === 'local-inspector';
  }

  private createSurfaceTaskDispatcherExecutor(
    ctx: IMessageContext,
    text: string,
    responseDecision: ZavorthResponseDecision,
  ): UniversalAgentExecutor {
    return async ({ run }) => {
      const dispatchResult = await this.surfaceTaskDispatcher!.dispatchTaskMessage({
        ctx: ctx as unknown as SurfaceControllerContext,
        platform: ctx.platform,
        chatId: ctx.chatId,
        text,
        sourceUserId: ctx.userId,
        fallbackRuntimeUserId: ctx.userId,
        source: ctx.platform as TaskSource,
        sessionId: this.resolveAgentSessionId(ctx),
        threadId: ctx.threadId || null,
        composerPayload: ctx.composerPayload || null,
        inlineData: ctx.inlineData,
        identity: this.resolveSurfaceIdentityHints(ctx.platform),
        surfacePolicy:
          resolveSurfaceProfileForChannel(ctx.platform).isSharedPublicSpace === true
            ? {
                publicServerMode: this.discordSurfacePolicyService.isPublicServerMode(),
                forceApprovalForExecution: this.discordSurfacePolicyService.isPublicServerMode() && ctx.isGroup,
                transport: ctx.transport || null,
              }
            : {
                transport: ctx.transport || null,
              },
      });
      const taskId = this.resolveDispatchedTaskId(dispatchResult.task);

      return {
        status: taskId ? 'running' : 'completed',
        summary: taskId ? 'Natural request wrapped by AgentGateway and forwarded to supervised execution.'
          : 'Natural request wrapped by AgentGateway and processed by the shared dispatcher.',
        replyText: taskId ? 'Received. I forwarded it to supervised execution and will keep tracking it here.'
          : 'Received. The universal runtime processed the request on this surface.',
        events: [
          {
            kind: 'tool',
            title: 'SurfaceTaskDispatchService',
            detail: taskId ? `Task ${taskId} created from run ${run.id}.`
              : `The dispatcher returned without a traceable task for run ${run.id}.`,
            status: 'done',
            metadata: {
              taskId,
              surface: ctx.platform,
              source: 'core-orchestrator-agent-gateway-executor',
            },
          },
        ],
        metadata: {
          taskId,
          responseDecision,
          surfaceTaskDispatch: {
            source: 'SurfaceTaskDispatchService',
            calledAfterAgentGateway: true,
            runtimeUserId: dispatchResult.runtimeUserId,
            sourceUserId: dispatchResult.sourceUserId,
            tenantId: dispatchResult.tenantId,
          },
        },
      };
    };
  }

  private async deliverAgentGatewayResult(
    ctx: IMessageContext,
    result: UniversalAgentRunResult,
    rawInput: string,
  ): Promise<void> {
    const primaryReply =
      String(result.replies[0]?.text || '').trim() ||
      String(result.run.summary || '').trim() ||
      'Request processed by the universal runtime.';
    await this.deliverOutput(ctx, primaryReply, rawInput);
  }

  private resolveUniversalAgentChannel(platform: PlatformKey | string): UniversalAgentChannel {
    const normalized = normalizeChannelId(platform);
    if (UNIVERSAL_AGENT_CHANNEL_SET.has(normalized)) {
      return normalized as UniversalAgentChannel;
    }
    return normalized ? 'api' : 'unknown';
  }

  private resolveAgentSessionId(ctx: IMessageContext): string {
    return String(ctx.threadId || ctx.chatId || `${ctx.platform}:${ctx.userId}` || 'unknown').trim();
  }

  private buildAgentReplyPort(ctx: IMessageContext, channel: UniversalAgentChannel): UniversalReplyPort {
    const platform = String(ctx.platform || channel || 'unknown').trim() || 'unknown';
    return {
      id: `${platform}:primary`,
      label: this.humanizeSurfaceLabel(platform),
      kind: channel,
      status: 'available',
      primary: true,
      description: 'Response port created by CoreOrchestrator for AgentGateway.',
    };
  }

  private humanizeSurfaceLabel(platform: string): string {
    const normalized = String(platform || '')
      .trim()
      .toLowerCase();
    switch (normalized) {
      case 'discord':
        return 'Discord';
      case 'telegram':
        return 'Telegram';
      case 'whatsapp':
        return 'WhatsApp';
      case 'slack':
        return 'Slack';
      case 'signal':
        return 'Signal';
      case 'imessage':
        return 'iMessage';
      case 'teams':
        return 'Teams';
      case 'email':
        return 'Email';
      case 'web':
        return 'ZavorthControl';
      case 'cli':
        return 'Terminal';
      default:
        return 'Origin channel';
    }
  }

  private hasAttachmentPayload(ctx: IMessageContext): boolean {
    return Boolean(
      (ctx.attachments?.length || 0) > 0 ||
        (ctx.inlineData?.length || 0) > 0 ||
        (Array.isArray(ctx.composerPayload?.attachments) && ctx.composerPayload.attachments.length > 0),
    );
  }

  private resolveComposerCapabilityIds(composerPayload?: Record<string, unknown> | null): string[] {
    const selectedSkills = Array.isArray(composerPayload?.selectedSkills) ? composerPayload!.selectedSkills : [];
    return selectedSkills.map((skill: unknown) => String((skill as unknown as Record<string, unknown>)?.id || (skill as unknown as Record<string, unknown>)?.capabilityId || '').trim()).filter(Boolean);
  }

  private resolveDispatchedTaskId(task: unknown): string | null {
    return String((task as unknown as Record<string, unknown>)?.task_id || (task as unknown as Record<string, unknown>)?.taskId || (task as unknown as Record<string, unknown>)?.id || '').trim() || null;
  }

  private resolveSurfaceIdentityHints(platform: PlatformKey | string): {
    linkedBy: string;
    verificationMethod: string;
  } {
    const normalizedPlatform = String(platform || '')
      .trim()
      .toLowerCase();
    const gateway = this.gateways.get(normalizedPlatform as PlatformKey);
    const gatewayHints = gateway?.getIdentityHints?.();
    if (gatewayHints?.linkedBy && gatewayHints?.verificationMethod) {
      return gatewayHints;
    }

    switch (normalizedPlatform) {
      case 'discord':
        return {
          linkedBy: 'discord-gateway',
          verificationMethod: 'discord-runtime',
        };
      case 'telegram':
        return {
          linkedBy: 'telegram-gateway',
          verificationMethod: 'telegram-auth-guard',
        };
      case 'web':
        return {
          linkedBy: 'web-session',
          verificationMethod: 'zavorthControl-auth',
        };
      case 'whatsapp':
        return {
          linkedBy: 'whatsapp-gateway',
          verificationMethod: 'whatsapp-session',
        };
      default:
        return {
          linkedBy: `${platform}-gateway`,
          verificationMethod: 'gateway-runtime',
        };
    }
  }

  private async deliverOutput(ctx: IMessageContext, text: string, rawInput: string): Promise<void> {
    this.notifyReplyObservers(ctx, text);
    if (!this.echoOutputStage) {
      await ctx.reply(text);
      return;
    }

    await this.echoOutputStage.deliver({
      surface: String(ctx.platform || 'unknown'),
      text,
      rawInput,
      requestedBy: ctx.userId,
      sessionId: ctx.threadId || ctx.chatId || '',
      sink: {
        sendText: async (nextText) => ctx.reply(nextText),
      },
    });
  }
}

function resolveSurfaceApprovalDecisionScope(
  scope: SurfaceApprovalDecisionScope | null | undefined,
  action: SurfaceApprovalDecisionAction,
): SurfaceApprovalDecisionScope | null {
  if (action === 'deny') {
    return null;
  }
  if (scope === 'session' || scope === 'always' || scope === 'once') {
    return scope;
  }
  return 'once';
}

function buildSurfaceApprovalDecisionCommandText(
  action: SurfaceApprovalDecisionAction,
  ref: string,
  scope: SurfaceApprovalDecisionScope | null,
): string {
  return action === 'deny' ? `/reject ${ref}` : `/approve ${ref} ${scope || 'once'}`;
}

function captureRepliesOnContext(
  context: IMessageContext,
  replies: string[],
): IMessageContext {
  return {
    ...context,
    reply: async (text: string, options?: Record<string, unknown>) => {
      replies.push(String(text || ''));
      await context.reply(text, options);
    },
  };
}

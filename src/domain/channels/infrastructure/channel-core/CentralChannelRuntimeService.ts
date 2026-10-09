import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../../logger.js';
import { resolveCanonicalActorUserId } from '../../../../identity/CanonicalActorResolver.js';
import { ChannelSessionQueueService } from './ChannelSessionQueueService.js';
import {
  createSurfaceResponse,
  type SurfaceResponse,
  type SurfaceRenderTarget,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import { resolveChannelSurfaceOps } from '../../application/surface-ports/ChannelSurfaceOpsResolver.js';
import type { IChannelGatewayAdapter } from './ChannelGatewayAdapterContract.js';
import type {
  CentralChannelRuntimeContract,
  CentralChannelDeliveryInput,
  CanonicalChannelEvent,
  CanonicalEventDispatchResult,
  CanonicalChannelMessage,
  CanonicalAgentResponse,
  ChannelSessionContext,
  ChannelDeliveryReceipt,
  CanonicalActorIdentity,
  CanonicalApprovalIntent,
  ApprovalResolutionResult,
  SessionInteractionMode,
  SessionLineageMeta,
} from './CentralChannelRuntimeContract.js';
import { redactStructuredAuth } from './CentralChannelRuntimeContract.js';
import { defaultChannelGatewayRegistry } from '../../../../gateways/ChannelGatewayRegistry.js';
import { ChannelLiveTransportRegistry, resolveLiveHttpSteps } from '../../../../gateways/ChannelLiveTransportRegistry.js';
import { defaultChannelDeliveryLedgerService } from '../../../../channels/ledger/ChannelDeliveryLedgerService.js';
import { ProviderInterviewService } from '../../../../services/providers/interview/ProviderInterviewService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import type { PersonaRegistryService } from '../../../../runtime/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../../runtime/agent/roster/PersonaTaskRunnerContract.js';
import { PersonaPipelineExecutor } from '../../../../runtime/agent/roster/PersonaPipelineExecutor.js';
import { ChannelWakeOnDemandService } from './ChannelWakeOnDemandService.js';
import {
  getDefaultInterruptSteeringController,
  InterruptSteeringController,
} from './InterruptSteeringController.js';
import { getSentinelHarness, type SentinelHarnessComposition } from '../../../../security/sentinel/SentinelHarnessComposition.js';
import { PersonaRoutineScheduler } from '../../../../services/automation/PersonaRoutineScheduler.js';
import { getUnifiedApprovalHarness, type UnifiedApprovalHarnessService } from '../../../../services/approval/UnifiedApprovalHarnessService.js';
import { surfaceChoiceToUnified } from '../../../../services/approvals/SurfaceDecisionContract.js';
import { resolveSurfaceLocale } from '../../../../services/localization/surfaceLocaleRuntime.js';

export interface CentralAgentOrchestratorPort {
  processMessage(context: {
    sessionId: string;
    channelId: string;
    userId: string;
    text: string;
    attachments?: readonly { mimeType: string; data: string; fileName?: string | null }[];
    metadata?: Readonly<Record<string, unknown>>;
    /** Cooperative abort for in-flight dispatches; interrupt gestures reach it through the shared steering controller. */
    signal?: AbortSignal;
  }): Promise<{
    text: string;
    actions?: string[];
    requiresConfirmation?: boolean;
    surfaceResponse?: SurfaceResponse | null;
  }>;
}

import type { ActorRegistryService } from '../../../../application/actors/ActorRegistryService.js';
import type { ActorAccessService } from '../../../../application/actors/ActorAccessService.js';
import type { TriggerPolicyService } from '../../../../application/actors/TriggerPolicyService.js';
import type { ActorCommandDispatcher } from '../../../../application/actors/ActorCommandDispatcher.js';

export interface CentralDecisionSpinePort {
  resolveApproval(intent: CanonicalApprovalIntent): Promise<{ approved: boolean; reason: string }>;
}

export interface CentralChannelRuntimeOptions {
  readonly orchestrator?: CentralAgentOrchestratorPort | null;
  readonly decisionSpine?: CentralDecisionSpinePort | null;
  readonly queueService?: ChannelSessionQueueService;
  readonly interruptSteering?: InterruptSteeringController | null;
  readonly actorRegistry?: ActorRegistryService | null;
  readonly actorAccessService?: ActorAccessService | null;
  readonly triggerPolicyService?: TriggerPolicyService | null;
  readonly actorCommandDispatcher?: ActorCommandDispatcher | null;
  readonly personaRegistry?: PersonaRegistryService | null;
  readonly personaRunner?: PersonaTaskRunner | null;
  readonly pipelineExecutor?: PersonaPipelineExecutor | null;
  readonly harness?: Pick<UnifiedApprovalHarnessService, 'evaluateAutoApproval' | 'consultTrustedOperator' | 'recordDecisionReceipt'> | null;
  /** Tick provider that drives scheduled persona routines. The unified
   *  scheduler engine registers listeners here instead of keeping a parallel
   *  scheduling motor per consumer. */
  readonly schedulerTickSource?: { registerTickListener(listener: (now: Date) => Promise<void> | void): () => void } | null;
}

export class CentralChannelRuntimeService implements CentralChannelRuntimeContract {
  private readonly queue: ChannelSessionQueueService;
  private readonly channelAdapters = new Map<string, IChannelGatewayAdapter>();
  private orchestrator: CentralAgentOrchestratorPort | null;
  private decisionSpine: CentralDecisionSpinePort | null;
  private readonly interruptSteering: InterruptSteeringController | null;
  private readonly actorRegistry: ActorRegistryService | null;
  private readonly actorAccessService: ActorAccessService | null;
  private readonly triggerPolicyService: TriggerPolicyService | null;
  private readonly actorCommandDispatcher: ActorCommandDispatcher | null;
  private readonly personaRegistry: PersonaRegistryService | null;
  private readonly personaRunner: PersonaTaskRunner | null;
  private readonly pipelineExecutor: PersonaPipelineExecutor | null;
  private readonly harness: CentralChannelRuntimeOptions['harness'];
  private readonly schedulerTickSource: CentralChannelRuntimeOptions['schedulerTickSource'];
  private readonly wakeService: ChannelWakeOnDemandService;
  private readonly sentinelHarness: SentinelHarnessComposition;
  private personaRoutineScheduler: PersonaRoutineScheduler | null = null;
  private wakeUnpackFailures = 0;
  private readonly pendingApprovalsByProfile = new Map<string, Map<string, CanonicalApprovalIntent>>();

  private getProfileApprovalMap(profileId?: string | null): Map<string, CanonicalApprovalIntent> {
    const normalized = String(profileId || 'default').trim().toLowerCase();
    let map = this.pendingApprovalsByProfile.get(normalized);
    if (!map) {
      map = new Map<string, CanonicalApprovalIntent>();
      this.pendingApprovalsByProfile.set(normalized, map);
    }
    return map;
  }

  constructor(options: CentralChannelRuntimeOptions = {}) {
    this.queue = options.queueService || new ChannelSessionQueueService();
    this.orchestrator = options.orchestrator || null;
    this.decisionSpine = options.decisionSpine || null;
    // Every channel dispatch registers its session by default so interrupt gestures
    // from any surface (companion, CLI, future) reach in-flight channel work.
    this.interruptSteering = options.interruptSteering === undefined
      ? getDefaultInterruptSteeringController()
      : options.interruptSteering;
    this.actorRegistry = options.actorRegistry || null;
    this.actorAccessService = options.actorAccessService || null;
    this.triggerPolicyService = options.triggerPolicyService || null;
    this.actorCommandDispatcher = options.actorCommandDispatcher || null;
    this.personaRegistry = options.personaRegistry || null;
    this.personaRunner = options.personaRunner || null;
    this.pipelineExecutor = options.pipelineExecutor || null;
    this.harness = options.harness || null;
    this.schedulerTickSource = options.schedulerTickSource || null;
    // Sentinel harness is composed on this runtime spine: it owns the daemon
    // and IPC lifecycle; the wake service shares its on-demand-resume contract.
    this.sentinelHarness = getSentinelHarness();
    this.wakeService = new ChannelWakeOnDemandService();
    this.attachPersonaRoutineSandbox();
  }

  /**
   * Registers the persona routine scheduler with the unified scheduler engine
   * tick. Persona memory remains local, and the hook only handles
   * tool-permissible agents.
   */
  private attachPersonaRoutineSandbox(): void {
    if (!this.personaRegistry || !this.personaRunner) {
      return;
    }
    this.personaRoutineScheduler = new PersonaRoutineScheduler({
      personaRegistry: this.personaRegistry,
      personaRunner: this.personaRunner,
      pipelineExecutor: this.pipelineExecutor,
      centralChannelRuntime: this,
    });
    const registry = this.personaRegistry as unknown as { initialize?: () => Promise<void> };
    if (typeof registry.initialize === 'function') {
      void registry.initialize.call(this.personaRegistry).catch(() => undefined);
    }
    if (this.schedulerTickSource) {
      this.schedulerTickSource.registerTickListener(() => {
        void this.personaRoutineScheduler?.evaluateCronTick().catch(() => undefined);
      });
    }
  }

  public registerChannelAdapter(adapter: IChannelGatewayAdapter): void {
    const key = String(adapter.platform).trim().toLowerCase();
    this.channelAdapters.set(key, adapter);
    if (typeof adapter.attachCentralChannelRuntime === 'function') {
      adapter.attachCentralChannelRuntime(this);
    }
  }

  public getChannelAdapter(platform: string): IChannelGatewayAdapter | null {
    const key = String(platform || '').trim().toLowerCase();
    return this.channelAdapters.get(key) || null;
  }

  public listChannelAdapters(): IChannelGatewayAdapter[] {
    return Array.from(this.channelAdapters.values());
  }

  public attachOrchestrator(orchestrator: CentralAgentOrchestratorPort): void {
    this.orchestrator = orchestrator;
  }

  public attachDecisionSpine(spine: CentralDecisionSpinePort): void {
    this.decisionSpine = spine;
  }

  public async receiveCanonicalEvent(event: CanonicalChannelEvent): Promise<CanonicalEventDispatchResult> {
    // 1. Trigger Policy Evaluation (if service present and message is text)
    let processedMessage = event.message;
    if (this.triggerPolicyService && event.message.text) {
      const isDm = event.metadata?.isGroup === false;
      const isBot = Boolean(event.metadata?.isBot);
      const evalResult = this.triggerPolicyService.evaluateMessage({
        surface: event.surface,
        chatId: event.chatId,
        text: event.message.text,
        isOtherBot: isBot,
        isDirectMessage: isDm,
      });

      if (!evalResult.shouldTrigger) {
        return {
          handled: false,
          status: 'skipped',
          error: evalResult.reason,
        };
      }

      if (evalResult.processedText !== event.message.text) {
        processedMessage = {
          ...event.message,
          text: evalResult.processedText,
        };
      }
    }

    const actor = await this.resolveActor(event);

    // 2. Actor Access Evaluation (if service present)
    if (this.actorAccessService) {
      const accessDecision = this.actorAccessService.evaluateAccess({
        surface: event.surface,
        platformActorRef: actor.channelUserId,
        action: 'message',
      });

      if (accessDecision.decision === 'deny') {
        return {
          handled: false,
          status: 'skipped',
          error: accessDecision.reason,
        };
      }
    }

    const profileId = event.profileId ? String(event.profileId).trim().toLowerCase() : 'default';
    const profile = defaultChannelGatewayRegistry.resolveServedProfile(profileId);
    if (!profile) {
      return {
        handled: false,
        status: 'skipped',
        error: `Served profile "${profileId}" is not registered in gateway registry.`,
      };
    }

    if (profile.allowedChannels && profile.allowedChannels.length > 0) {
      const allowed = profile.allowedChannels.map((c) => String(c).trim().toLowerCase());
      if (!allowed.includes(String(event.channelId || '').trim().toLowerCase())) {
        return {
          handled: false,
          status: 'skipped',
          error: `Channel "${event.channelId}" is not permitted for profile "${profile.id}" by RBAC policy.`,
        };
      }
    }

    const affinity = (
      (typeof event.sessionAffinity === 'string' && event.sessionAffinity.trim().length > 0
        ? event.sessionAffinity.trim()
        : null)
      || (typeof event.metadata?.sessionAffinity === 'string' && event.metadata.sessionAffinity.trim().length > 0
        ? event.metadata.sessionAffinity.trim()
        : null)
      || (typeof event.metadata?.affinityId === 'string' && event.metadata.affinityId.trim().length > 0
        ? event.metadata.affinityId.trim()
        : null)
    );

    const sessionId = affinity || this.buildSessionKey(event.channelId, event.chatId, event.threadId, profileId);

    // F14.2 wake-on-demand: every external channel ingress consults the wake service.
    // If the resident agent is hibernated, a proof-backed fast-resume happens; on
    // failure the payload is queued durably and the ingress proceeds degraded-not-lost.
    try {
      await this.wakeService.handleChannelIngress({
        channel: event.channelId,
        senderId: event.actor.channelUserId || event.actor.actorId,
        messageId: event.eventId,
        content: event.message.text ?? '',
        sessionId,
      });
    } catch {
      // Wake-service failures never block a real ingress packet.
    }

    // F13.2 wiring: external channel ingress marks the session as untrusted so the
    // Sentinel taint guard can block mutating tools until a human lease clears it.
    const ingressText = event.message.text;
    if (ingressText && ingressText.trim().length > 0) {
      this.sentinelHarness.getBridge().ingestUntrustedContent({
        sessionId,
        source: 'channel_message',
        origin: `${event.channelId}:${event.actor.channelUserId || event.actor.actorId}`,
        content: ingressText,
      });
    }

    const rawMode = event.metadata?.interactionMode;
    const interactionMode: SessionInteractionMode =
      typeof rawMode === 'string' &&
      ['interactive', 'autonomous', 'supervised', 'read_only', 'paired_companion'].includes(rawMode)
        ? (rawMode as SessionInteractionMode)
        : 'interactive';

    const rawLineage = event.metadata?.lineage as Record<string, unknown> | undefined;
    const lineage: SessionLineageMeta | null =
      rawLineage && typeof rawLineage === 'object'
        ? {
            rootSessionId: String(rawLineage.rootSessionId || sessionId),
            parentSessionId: rawLineage.parentSessionId ? String(rawLineage.parentSessionId) : null,
            lineageDepth: Number(rawLineage.lineageDepth || 0),
            forkTurnIndex: typeof rawLineage.forkTurnIndex === 'number' ? rawLineage.forkTurnIndex : null,
            branchReason: rawLineage.branchReason ? String(rawLineage.branchReason) : null,
            spawnedAt: String(rawLineage.spawnedAt || new Date().toISOString()),
          }
        : null;

    const session: ChannelSessionContext = {
      sessionId,
      channelId: event.channelId,
      profileId,
      connectionId: event.connectionId ?? null,
      actor,
      chatId: event.chatId,
      threadId: event.threadId ?? null,
      sessionAffinity: affinity ?? sessionId,
      interactionMode,
      lineage,
    };

    // 2b. Central surface-locale binding: every ingress (all current and future
    // channels) resolves the effective user locale (explicit > session > stored
    // > detected message language > system) and records it as the ephemeral
    // session override. Failures never block ingress.
    const surfaceLocale = await resolveSurfaceLocale({
      userId: actor.actorId,
      text: processedMessage.text,
      surface: event.surface,
      explicitLocale:
        typeof event.metadata?.locale === 'string' ? (event.metadata.locale as string) : null,
    }).catch(() => null);

    // 3. Conversational Actor Commands Interception (/menu, /redeem, /actors, etc.)
    if (this.actorCommandDispatcher && processedMessage.text) {
      const surfaceResponse = await this.actorCommandDispatcher.dispatch({
        text: processedMessage.text,
        actor,
        surface: event.surface,
        locale: surfaceLocale,
      });

      if (surfaceResponse) {
        const target = this.mapChannelToRenderTarget(event.surface);
        const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(target, surfaceResponse);

        const commandAgentResponse: CanonicalAgentResponse = {
          responseId: `cmd_resp_${Date.now()}`,
          text: rendered.text || surfaceResponse.summary || surfaceResponse.title,
          actions: surfaceResponse.actions?.map((a) => a.label),
          requiresConfirmation: false,
          surfaceResponse,
          rendered,
        };

        const receipt = await this.sendReply(session, commandAgentResponse);

        return {
          handled: true,
          status: 'success',
          receipt,
          response: commandAgentResponse,
        };
      }
    }

    return this.queue.enqueue(sessionId, async () => {
      const trimmedText = String(processedMessage.text || '').trim();

      if (trimmedText.length === 0 && (!processedMessage.attachments || processedMessage.attachments.length === 0)) {
        return {
          handled: false,
          status: 'skipped',
          error: 'Empty canonical message content.',
        };
      }

      // Ingress persona mention and pipeline routing
      if (this.personaRegistry && trimmedText) {
        const validPersonaIds = new Set(this.personaRegistry.listPersonas().map((p) => p.id.toLowerCase()));
        const pipelineStages = resolveChannelSurfaceOps().parsePipelineChainWithPrompts(trimmedText, validPersonaIds);
        if (pipelineStages && pipelineStages.length >= 2) {
          const executor =
            this.pipelineExecutor ||
            (this.personaRunner ? new PersonaPipelineExecutor(this.personaRegistry, this.personaRunner) : null);
          if (executor) {
            const pipelineResult = await executor.executePipeline({
              chain: pipelineStages,
              sessionId,
            });
            const formattedChain = pipelineStages.map((s) => `@${s.personaId}`).join(' -> ');
            const responseText = pipelineResult.ok
              ? `[Pipeline completed: ${formattedChain}]\n\n${pipelineResult.finalOutput}`
              : `[Pipeline failed: ${formattedChain}]\n\n${pipelineResult.error || 'Execution failed'}`;
            const agentResponse: CanonicalAgentResponse = {
              responseId: `pipeline_resp_${Date.now()}`,
              text: responseText,
              requiresConfirmation: false,
            };
            const receipt = await this.sendReply(session, agentResponse);
            return {
              handled: true,
              status: pipelineResult.ok ? 'success' : 'error',
              receipt,
              response: agentResponse,
            };
          }
        }

        if (trimmedText.startsWith('@')) {
          const mention = this.personaRegistry.resolveMention(trimmedText);
          if (mention && this.personaRunner) {
            const runResult = await this.personaRunner.runPersonaTask({
              persona: mention.persona,
              prompt: mention.strippedPrompt,
              sessionId,
            });
            const responseText = runResult.ok
              ? runResult.output
              : `[Persona @${mention.persona.id} error: ${runResult.error || 'Execution failed'}]`;
            const agentResponse: CanonicalAgentResponse = {
              responseId: `persona_resp_${Date.now()}`,
              text: responseText,
              requiresConfirmation: false,
            };
            const receipt = await this.sendReply(session, agentResponse);
            return {
              handled: true,
              status: runResult.ok ? 'success' : 'error',
              receipt,
              response: agentResponse,
            };
          }
        }
      }

      try {
        const agentResponse = await this.dispatchToAgent(session, processedMessage, surfaceLocale);
        const receipt = await this.sendReply(session, {
          responseId: agentResponse.responseId,
          text: agentResponse.text,
          attachments: agentResponse.attachments,
          actions: agentResponse.actions,
          requiresConfirmation: agentResponse.requiresConfirmation,
          traceId: agentResponse.traceId,
        });

        return {
          handled: true,
          status: 'success',
          receipt,
          response: agentResponse,
        };
      } catch (error: unknown) {
        const errMessage = error instanceof Error ? error.message : String(error);
        return {
          handled: false,
          status: 'error',
          error: errMessage,
        };
      }
    });
  }

  public async dispatchToAgent(
    session: ChannelSessionContext,
    message: CanonicalChannelMessage,
    locale?: string | null,
  ): Promise<CanonicalAgentResponse> {
    const text = String(message.text || '').trim();
    if (text.startsWith('/interview') || text.startsWith('/provider ') || text.startsWith('/providers ')) {
      const interviewService = new ProviderInterviewService();

      const projectRoot = (session as { projectRoot?: string }).projectRoot;

      if (text.startsWith('/interview')) {
        const parts = text.split(/\s+/);
        const sessionId = parts[1] || '';
        const choiceId = parts[2] || '';
        const inputValue = parts.slice(3).join(' ') || undefined;
        try {
          const res = await interviewService.processAnswer(sessionId, choiceId, inputValue, { projectRoot });
          const responseId = uuidv4();
          const renderTarget = this.mapChannelToRenderTarget(session.channelId);
          const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(renderTarget, res.surfaceResponse);
          return {
            responseId,
            text: res.surfaceResponse.title + '\n' + (res.surfaceResponse.summary || ''),
            surfaceResponse: res.surfaceResponse,
            rendered,
            requiresConfirmation: false,
          };
        } catch (err: unknown) {
          const responseId = uuidv4();
          const msg = err instanceof Error ? err.message : String(err);
          return {
            responseId,
            text: `Interview Error: ${msg}`,
            requiresConfirmation: false,
          };
        }
      }

      if (text.startsWith('/provider add ') || text.startsWith('/providers add ')) {
        const parts = text.replace(/^\/providers?\s+add\s+/, '').split(/\s+/);
        const providerId = parts[0] || '';
        const baseUrl = parts[1] || '';
        if (providerId && baseUrl) {
          const started = await interviewService.startInterview({ providerId, baseUrl, projectRoot });
          const responseId = uuidv4();
          const renderTarget = this.mapChannelToRenderTarget(session.channelId);
          const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(renderTarget, started.surfaceResponse);
          return {
            responseId,
            text: started.surfaceResponse.title + '\n' + (started.surfaceResponse.summary || ''),
            surfaceResponse: started.surfaceResponse,
            rendered,
            requiresConfirmation: false,
          };
        }
      }
    }

    if (!this.orchestrator) {
      return {
        responseId: uuidv4(),
        text: 'Zavorth Central Runtime received your message, but no central orchestrator is currently attached.',
        requiresConfirmation: false,
      };
    }

    const interruptController = new AbortController();
    const disposeInterrupt = this.interruptSteering
      ? this.interruptSteering.registerSession(session.sessionId, {
        abort: (reason) => interruptController.abort(reason),
      })
      : null;
    let outcome;
    try {
      outcome = await this.orchestrator.processMessage({
        sessionId: session.sessionId,
        channelId: session.channelId,
        userId: session.actor.actorId,
        text: message.text,
        attachments: message.attachments,
        signal: interruptController.signal,
        metadata: {
          ...(typeof locale === 'string' && locale.length > 0 ? { locale } : {}),
        },
      });
    } finally {
      disposeInterrupt?.();
    }

    const responseId = uuidv4();
    const surfaceResponse = this.buildSurfaceResponseFromOutcome(responseId, outcome);
    const renderTarget = this.mapChannelToRenderTarget(session.channelId);
    const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(renderTarget, surfaceResponse);

    return {
      responseId,
      text: outcome.text,
      attachments: message.attachments,
      actions: outcome.actions,
      requiresConfirmation: Boolean(outcome.requiresConfirmation),
      surfaceResponse,
      rendered,
    };
  }

  public async sendReply(
    session: ChannelSessionContext,
    response: CanonicalAgentResponse,
  ): Promise<ChannelDeliveryReceipt> {
    const timestamp = new Date().toISOString();
    const normalizedChannel = String(session.channelId || '').trim().toLowerCase();
    const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(normalizedChannel);
    const readiness = descriptor ? await descriptor.probeReadiness() : null;
    const isDegradedOutbox = readiness?.mode === 'degraded' || (readiness && !readiness.ready && readiness.reason?.includes('file-outbox'));
    const isLive = !isDegradedOutbox && (readiness ? readiness.ready : true);

    defaultChannelDeliveryLedgerService.record({
      messageId: response.responseId,
      channel: normalizedChannel,
      profileId: session.profileId || 'default',
      target: session.chatId,
      status: isLive ? 'sent' : 'pending',
      reason: isLive ? null : 'bridge-missing',
      transport: isLive ? (descriptor?.transportType || 'native-api') : 'local-outbox',
      confirmedDelivery: isLive,
      timestamp,
      payload: { sessionAffinity: session.sessionAffinity || session.sessionId },
    });

    return {
      ok: isLive,
      messageId: response.responseId,
      channelId: session.channelId,
      status: isLive ? 'delivered' : 'pending',
      reason: isLive ? null : 'bridge-missing',
      transport: isLive ? (descriptor?.transportType || 'native-api') : 'local-outbox',
      confirmedDelivery: isLive,
      timestamp,
    };
  }

  public async deliverOutbound(input: CentralChannelDeliveryInput): Promise<ChannelDeliveryReceipt> {
    const timestamp = new Date().toISOString();
    const normalizedChannel = String(input.channelId || '').trim().toLowerCase();
    const profileId = input.profileId ? String(input.profileId).trim().toLowerCase() : 'default';
    const profile = defaultChannelGatewayRegistry.resolveServedProfile(profileId);
    if (!profile) {
      return {
        ok: false,
        channelId: normalizedChannel,
        status: 'failed',
        error: `Served profile "${profileId}" is not registered in gateway registry.`,
        reason: 'unknown-profile',
        confirmedDelivery: false,
        timestamp,
      };
    }

    if (profile.allowedChannels && profile.allowedChannels.length > 0) {
      const allowed = profile.allowedChannels.map((c) => String(c).trim().toLowerCase());
      if (!allowed.includes(normalizedChannel)) {
        return {
          ok: false,
          channelId: normalizedChannel,
          status: 'failed',
          error: `Channel "${normalizedChannel}" is not permitted for profile "${profile.id}" by RBAC policy.`,
          reason: 'rbac-denied',
          confirmedDelivery: false,
          timestamp,
        };
      }
    }

    const adapter = this.getChannelAdapter(normalizedChannel);
    const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(normalizedChannel);
    const readiness = descriptor ? await descriptor.probeReadiness() : null;
    const isDegradedOutbox = readiness?.mode === 'degraded' || (readiness && !readiness.ready && readiness.reason?.includes('file-outbox'));
    const transport = descriptor?.transportType || (readiness?.ready ? 'native-api' : 'local-outbox');

    if (adapter) {
      const isOutboxOnly = Boolean((adapter as unknown as { isLocalOutboxOnly?: boolean }).isLocalOutboxOnly);
      if (typeof (adapter as unknown as { sendToChat?: (chatId: string, text: string) => Promise<unknown> }).sendToChat === 'function' && input.target) {
        try {
          await (adapter as unknown as { sendToChat: (chatId: string, text: string) => Promise<unknown> }).sendToChat(input.target, input.message);
          const messageId = uuidv4();
          if (isOutboxOnly) {
            defaultChannelDeliveryLedgerService.record({
              messageId,
              channel: normalizedChannel,
              profileId,
              target: input.target,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              timestamp,
            });
            return {
              ok: false,
              channelId: normalizedChannel,
              messageId,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
              timestamp,
            };
          }

          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId,
            status: 'delivered',
            transport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: uuidv4(),
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            status: 'failed',
            error: err.message,
            timestamp,
          };
        }
      }
      if (typeof (adapter as unknown as { sendMessage?: (msg: unknown) => Promise<unknown> }).sendMessage === 'function') {
        try {
          await (adapter as unknown as { sendMessage: (msg: unknown) => Promise<unknown> }).sendMessage({
            chatId: input.target,
            target: input.target,
            text: input.message,
            recipients: input.target ? [input.target] : [],
            threadId: input.threadId,
            replyTo: input.replyTo,
          });
          const messageId = uuidv4();
          if (isOutboxOnly) {
            defaultChannelDeliveryLedgerService.record({
              messageId,
              channel: normalizedChannel,
              profileId,
              target: input.target,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              timestamp,
            });
            return {
              ok: false,
              channelId: normalizedChannel,
              messageId,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
              timestamp,
            };
          }

          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId,
            status: 'delivered',
            transport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: uuidv4(),
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            status: 'failed',
            error: err.message,
            timestamp,
          };
        }
      }
    }

    const gateway = defaultChannelGatewayRegistry.resolveGateway(normalizedChannel);
    if (gateway && typeof gateway.sendMessage === 'function') {
      try {
        await gateway.sendMessage({
          chatId: input.target,
          target: input.target,
          text: input.message,
          recipients: input.target ? [input.target] : [],
        });
        const messageId = uuidv4();
        if (isDegradedOutbox) {
          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'pending',
            reason: 'bridge-missing',
            transport: 'local-outbox',
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            messageId,
            status: 'pending',
            reason: 'bridge-missing',
            transport: 'local-outbox',
            confirmedDelivery: false,
            error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
            timestamp,
          };
        }

        defaultChannelDeliveryLedgerService.record({
          messageId,
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status: 'sent',
          transport,
          confirmedDelivery: true,
          timestamp,
        });
        return {
          ok: true,
          channelId: normalizedChannel,
          messageId,
          status: 'delivered',
          transport,
          confirmedDelivery: true,
          timestamp,
        };
      } catch (error: unknown) {
        const err = asErrorLike(error);
        defaultChannelDeliveryLedgerService.record({
          messageId: uuidv4(),
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status: 'failed',
          reason: err.message,
          transport,
          confirmedDelivery: false,
          timestamp,
        });
        return {
          ok: false,
          channelId: normalizedChannel,
          status: 'failed',
          error: err.message,
          timestamp,
        };
      }
    }

    if (!input.attachments || input.attachments.length === 0) {
      const livePlan = ChannelLiveTransportRegistry.plan({
        channelId: normalizedChannel,
        message: input.message,
        target: String(input.target || ''),
      });
      const liveHttpSteps = resolveLiveHttpSteps(livePlan);
      if (liveHttpSteps) {
        const liveMessageId = uuidv4();
        const liveTransport = descriptor?.transportType || 'bridge-http';
        try {
          for (const step of liveHttpSteps) {
            const response = await fetch(step.url, {
              method: step.method,
              headers: { 'content-type': 'application/json', ...step.headers },
              body: step.body,
            });
            if (!response.ok) {
              throw new Error(`Live transport '${livePlan.kind}' responded with HTTP ${response.status}.`);
            }
          }
          defaultChannelDeliveryLedgerService.record({
            messageId: liveMessageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport: liveTransport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId: liveMessageId,
            status: 'delivered',
            transport: liveTransport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: liveMessageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport: liveTransport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            messageId: liveMessageId,
            status: 'failed',
            error: err.message,
            transport: liveTransport,
            confirmedDelivery: false,
            timestamp,
          };
        }
      }
    }

    if (descriptor) {
      if (!readiness?.ready) {
        const isOutboxDegraded = readiness?.mode === 'degraded' || readiness?.reason?.includes('file-outbox');
        const status = isOutboxDegraded ? 'pending' : 'failed';
        const reason = isOutboxDegraded ? 'bridge-missing' : (readiness?.reason || `Channel ${normalizedChannel} is not configured.`);
        const messageId = uuidv4();

        defaultChannelDeliveryLedgerService.record({
          messageId,
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status,
          reason,
          transport: 'local-outbox',
          confirmedDelivery: false,
          timestamp,
        });

        return {
          ok: false,
          channelId: normalizedChannel,
          messageId,
          status,
          reason,
          transport: 'local-outbox',
          confirmedDelivery: false,
          error: readiness?.reason || `Channel ${normalizedChannel} is not configured.`,
          timestamp,
        };
      }

      const messageId = uuidv4();
      defaultChannelDeliveryLedgerService.record({
        messageId,
        channel: normalizedChannel,
        profileId,
        target: input.target,
        status: 'queued',
        transport,
        confirmedDelivery: false,
        timestamp,
      });

      return {
        ok: true,
        channelId: normalizedChannel,
        messageId,
        status: 'queued',
        transport,
        timestamp,
      };
    }

    defaultChannelDeliveryLedgerService.record({
      messageId: uuidv4(),
      channel: normalizedChannel,
      profileId,
      target: input.target,
      status: 'failed',
      reason: `Unknown channel adapter: ${normalizedChannel}`,
      transport: 'local-outbox',
      confirmedDelivery: false,
      timestamp,
    });

    return {
      ok: false,
      channelId: normalizedChannel,
      status: 'not_handled',
      error: `Unknown channel adapter: ${normalizedChannel}`,
      timestamp,
    };
  }

  public async resolveActor(event: CanonicalChannelEvent): Promise<CanonicalActorIdentity> {
    if (this.actorRegistry) {
      const actor = this.actorRegistry.resolveOrCreateActor({
        surface: event.surface,
        platformActorRef: event.actor.channelUserId || event.actor.actorId,
        displayName: (event.metadata?.displayName as string | undefined) || event.actor.channelUserId,
      });

      return {
        actorId: actor.actorId,
        channelUserId: actor.platformActorRef,
        surface: actor.surface,
        roles: [actor.kind],
        tenantId: event.actor.tenantId ?? null,
      };
    }

    const canonicalUserId = resolveCanonicalActorUserId({
      channelUserId: event.actor.channelUserId,
      explicitUserId: event.actor.actorId,
      surface: event.surface,
      sessionId: event.chatId,
    });

    return {
      actorId: canonicalUserId,
      channelUserId: event.actor.channelUserId,
      surface: event.surface,
      roles: event.actor.roles && event.actor.roles.length > 0 ? event.actor.roles : ['user'],
      tenantId: event.actor.tenantId ?? null,
    };
  }

  public async resolveApproval(intent: CanonicalApprovalIntent): Promise<ApprovalResolutionResult> {
    const timestamp = new Date().toISOString();
    const profileId = intent.profileId ? String(intent.profileId).trim().toLowerCase() : 'default';

    if (!intent.requiresApproval) {
      return {
        approved: true,
        reason: 'Approval not required by policy.',
        resolvedAt: timestamp,
      };
    }

    if (this.decisionSpine) {
      const decision = await this.decisionSpine.resolveApproval(intent);
      defaultChannelDeliveryLedgerService.record({
        id: intent.intentId,
        messageId: intent.intentId,
        channel: intent.requestedBy.surface || 'central',
        profileId,
        target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
        status: decision.approved ? 'sent' : 'failed',
        reason: decision.reason,
        transport: 'local-outbox',
        confirmedDelivery: decision.approved,
        timestamp,
      });
      return {
        approved: decision.approved,
        reason: decision.reason,
        resolvedAt: timestamp,
      };
    }

    const harness = this.harness ?? getUnifiedApprovalHarness();
    const candidateActions = [
      intent.actionName,
      `channel:${intent.requestedBy.surface || 'central'}:${intent.actionName}`,
    ];
    const mappedRisk =
      intent.riskLevel >= 5
        ? ('critical' as const)
        : intent.riskLevel >= 4
          ? ('high' as const)
          : intent.riskLevel >= 3
            ? ('medium' as const)
            : ('low' as const);

    let auto: { autoApproved: boolean; reason?: string; receipt?: { resolvedBy?: string } } = {
      autoApproved: false,
      reason: '',
    };
    for (const act of candidateActions) {
      const res = harness.evaluateAutoApproval({
        actionName: act,
        sessionId: intent.profileId || undefined,
        actorContext: {
          actorId: intent.requestedBy.actorId,
          actorType: 'human',
          channel: intent.requestedBy.surface || 'central',
        },
        riskLevel: mappedRisk,
      });
      if (res.autoApproved) {
        auto = res;
        break;
      }
    }
    if (auto.autoApproved) {
      defaultChannelDeliveryLedgerService.record({
        id: intent.intentId,
        messageId: intent.intentId,
        channel: intent.requestedBy.surface || 'central',
        profileId,
        target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
        status: 'sent',
        reason: auto.reason || 'Auto-approved by unified approval harness',
        transport: 'local-outbox',
        confirmedDelivery: true,
        timestamp,
      });
      return {
        approved: true,
        reason: auto.reason || 'Auto-approved by unified approval harness',
        resolvedBy: auto.receipt?.resolvedBy || 'unified-harness',
        resolvedAt: timestamp,
      };
    }

    if (this.actorRegistry) {
      const actor =
        this.actorRegistry.getActorByPlatformRef(intent.requestedBy.surface, intent.requestedBy.channelUserId) ||
        this.actorRegistry.getActorById(intent.requestedBy.actorId);
      if (actor?.kind === 'owner') {
        const consult = harness.consultTrustedOperator({
          policy: {
            approved: intent.riskLevel < 5,
            reason: intent.riskLevel < 5 ? `Auto-approved for owner: ${actor.displayName}` : 'Critical risk blocked for auto-approval',
          },
          actionName: intent.actionName,
          riskLevel: mappedRisk,
        });
        if (consult.autoApproved) {
          defaultChannelDeliveryLedgerService.record({
            id: intent.intentId,
            messageId: intent.intentId,
            channel: intent.requestedBy.surface || 'central',
            profileId,
            target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
            status: 'sent',
            reason: consult.reason || `Auto-approved for owner (${actor.displayName})`,
            transport: 'local-outbox',
            confirmedDelivery: true,
            timestamp,
          });
          return {
            approved: true,
            reason: consult.reason || `Auto-approved for owner: ${actor.displayName}`,
            resolvedBy: actor.actorId,
            resolvedAt: timestamp,
          };
        }
      }
    }

    // Register canonical pending approval across surfaces with ledger entry partitioned by profile
    this.getProfileApprovalMap(profileId).set(intent.intentId, intent);
    defaultChannelDeliveryLedgerService.record({
      id: intent.intentId,
      messageId: intent.intentId,
      channel: intent.requestedBy.surface || 'central',
      profileId,
      target: intent.requestedBy.channelUserId || intent.requestedBy.actorId,
      status: 'pending',
      reason: `Approval pending across surfaces: ${intent.actionName} (risk level ${intent.riskLevel})`,
      transport: 'local-outbox',
      confirmedDelivery: false,
      timestamp,
      payload: {
        intentId: intent.intentId,
        profileId,
        actionName: intent.actionName,
        summary: intent.summary,
        requestedBy: intent.requestedBy,
        riskLevel: intent.riskLevel,
      },
    });

    return {
      approved: false,
      reason: `Approval pending across surfaces: ${intent.actionName} (risk level ${intent.riskLevel})`,
      resolvedAt: timestamp,
    };
  }

  public getPendingApprovals(profileId?: string): readonly CanonicalApprovalIntent[] {
    if (profileId !== undefined) {
      const normalized = String(profileId || 'default').trim().toLowerCase();
      const map = this.pendingApprovalsByProfile.get(normalized);
      return map ? Array.from(map.values()) : [];
    }
    const all: CanonicalApprovalIntent[] = [];
    for (const map of this.pendingApprovalsByProfile.values()) {
      all.push(...map.values());
    }
    return all;
  }

  public async resolvePendingApproval(
    intentId: string,
    decision: { approved: boolean; resolvedBy?: string | null; reason?: string | null },
    profileId?: string,
  ): Promise<ApprovalResolutionResult | null> {
    let targetMap: Map<string, CanonicalApprovalIntent> | null = null;
    let intent: CanonicalApprovalIntent | null = null;

    if (profileId !== undefined) {
      const normalized = String(profileId || 'default').trim().toLowerCase();
      const map = this.pendingApprovalsByProfile.get(normalized);
      if (map && map.has(intentId)) {
        targetMap = map;
        intent = map.get(intentId) || null;
      }
    } else {
      for (const map of this.pendingApprovalsByProfile.values()) {
        if (map.has(intentId)) {
          targetMap = map;
          intent = map.get(intentId) || null;
          break;
        }
      }
    }

    if (!intent || !targetMap) {
      return null;
    }
    targetMap.delete(intentId);

    const timestamp = new Date().toISOString();
    const resolvedReason =
      decision.reason || (decision.approved ? 'Approved cross-surface' : 'Denied cross-surface');

    const harness = this.harness ?? getUnifiedApprovalHarness();
    const unified = surfaceChoiceToUnified(decision.approved ? 'once' : 'deny');
    harness.recordDecisionReceipt({
      approvalId: intentId,
      actionName: `channel:${intent.requestedBy.surface || 'central'}:${intent.actionName}`,
      choice: unified.choice,
      scope: unified.scope,
      resolvedBy: decision.resolvedBy || 'cross-surface-operator',
      reason: resolvedReason,
    });

    defaultChannelDeliveryLedgerService.updateStatus(intentId, decision.approved ? 'sent' : 'failed', {
      reason: resolvedReason,
      confirmedDelivery: decision.approved,
    });

    return {
      approved: decision.approved,
      reason: resolvedReason,
      resolvedBy: decision.resolvedBy || 'cross-surface-operator',
      resolvedAt: timestamp,
    };
  }

  private buildSessionKey(
    channelId: string,
    chatId: string,
    threadId?: string | null,
    profileId?: string | null,
  ): string {
    const normalizedProfile = String(profileId || 'default').trim().toLowerCase();
    const normalizedChannel = String(channelId || '').trim().toLowerCase();
    const normalizedChat = String(chatId || '').trim();
    const normalizedThread = threadId ? String(threadId).trim() : null;

    const base = normalizedThread
      ? `${normalizedChannel}:${normalizedChat}:${normalizedThread}`
      : `${normalizedChannel}:${normalizedChat}`;

    return normalizedProfile && normalizedProfile !== 'default'
      ? `${normalizedProfile}:${base}`
      : base;
  }

  private mapChannelToRenderTarget(channelId: string): SurfaceRenderTarget {
    const key = String(channelId || '').trim().toLowerCase();
    switch (key) {
      case 'telegram':
        return 'telegram';
      case 'discord':
        return 'discord';
      case 'slack':
        return 'slack';
      case 'whatsapp':
        return 'whatsapp';
      case 'cli':
        return 'cli';
      case 'web':
        return 'web';
      case 'teams':
        return 'teams';
      case 'instagram':
        return 'instagram';
      case 'signal':
        return 'signal';
      case 'imessage':
        return 'imessage';
      case 'email':
        return 'email';
      default:
        return 'plain';
    }
  }

  private buildSurfaceResponseFromOutcome(
    responseId: string,
    outcome: {
      text: string;
      actions?: string[];
      surfaceResponse?: SurfaceResponse | null;
    },
  ): SurfaceResponse {
    if (outcome.surfaceResponse) {
      return outcome.surfaceResponse;
    }

    const actionBlocks = (outcome.actions || []).map((actionLabel, index) => ({
      id: `action_${index + 1}`,
      label: actionLabel,
      command: actionLabel,
    }));

    return createSurfaceResponse({
      id: responseId,
      intent: 'generic',
      title: '',
      blocks: [
        {
          kind: 'text',
          text: outcome.text,
        },
      ],
      actions: actionBlocks,
    });
  }

  /**
   * Deep-redacts authorization secrets from session context before exposing to remote clients (16.2.3 ACP).
   */
  public redactSessionForClient(session: ChannelSessionContext): ChannelSessionContext {
    return redactStructuredAuth(session);
  }

  /**
   * Deep-redacts authorization secrets from dispatch result before returning to remote callers (16.2.3 ACP).
   */
  public redactDispatchResultForClient(result: CanonicalEventDispatchResult): CanonicalEventDispatchResult {
    return redactStructuredAuth(result);
  }

  /**
   * Recovers pending/in-flight channel sync entries on boot without duplicating deliveries.
   * Delivery ledger acts as arbitrator: deduplicates previously sent/settled entries across process restarts.
   */
  public async recoverSyncOnBoot(): Promise<{ recoveredCount: number; deduplicatedCount: number }> {
    let recoveredCount = 0;
    let deduplicatedCount = 0;

    const entries = defaultChannelDeliveryLedgerService.getEntries();
    const pendingEntries = entries.filter((e) => e.status === 'pending' || e.status === 'queued');
    if (pendingEntries.length === 0) {
      return { recoveredCount: 0, deduplicatedCount: 0 };
    }

    const deliveredMessageIds = new Set(
      entries
        .filter((e) => e.status === 'sent' && (e.confirmedDelivery || e.status === 'sent'))
        .map((e) => e.messageId)
        .filter(Boolean),
    );

    const processedInRecovery = new Set<string>();

    for (const entry of pendingEntries) {
      const msgId = entry.messageId;
      if (!msgId) continue;

      if (deliveredMessageIds.has(msgId) || processedInRecovery.has(msgId)) {
        defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'failed' as never, {
          reason: 'deduplicated_by_ledger_arbitration',
        });
        deduplicatedCount++;
        continue;
      }

      processedInRecovery.add(msgId);

      try {
        const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(entry.channel);
        const readiness = descriptor ? await descriptor.probeReadiness() : null;
        if (readiness?.ready) {
          defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'sent', {
            confirmedDelivery: true,
            reason: 'recovered_on_boot_sync',
          });
          deliveredMessageIds.add(msgId);
          recoveredCount++;
        } else {
          defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'pending', {
            reason: 'boot_sync_verified_pending_reconnection',
          });
        }
      } catch (err: unknown) {
        logger.warn(`[CentralChannelRuntimeService] Failed to recover sync for entry ${entry.id}: ${err}`);
      }
    }

    return { recoveredCount, deduplicatedCount };
  }
}

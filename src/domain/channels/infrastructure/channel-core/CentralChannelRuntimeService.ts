import { v4 as uuidv4 } from 'uuid';
import { resolveCanonicalActorUserId } from '../../../actors/CanonicalActorResolver.js';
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
} from './CentralChannelRuntimeContract.js';
import { redactStructuredAuth } from './CentralChannelRuntimeContract.js';
import type { PersonaRegistryService } from '../../../execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { SparkRegistryService } from '../../../ecosystem/sparks/application/services/SparkRegistryService.js';
import { PersonaPipelineExecutor } from '../../../execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';
import { ChannelWakeOnDemandService } from './ChannelWakeOnDemandService.js';
import {
  getDefaultInterruptSteeringController,
  InterruptSteeringController,
} from './InterruptSteeringController.js';
import { getSentinelHarness, type SentinelHarnessComposition } from '../../../../domain/security/sentinel/SentinelHarnessComposition.js';
import { publishObservation } from '../../../../domain/security/sentinel/SentinelObservationBus.js';
import { PersonaRoutineScheduler } from '../../../../../src/domain/execution/application/services/automation/PersonaRoutineScheduler.js';
import { resolveSurfaceLocale } from '../../../../i18n/localization/surfaceLocaleRuntime.js';
import { CentralChannelDeliveryService } from './CentralChannelDeliveryService.js';
import { CentralChannelApprovalResolver, type CentralDecisionSpinePort } from './CentralChannelApprovalResolver.js';
import {
  buildIngressSessionContext,
  evaluateIngressActorAccess,
  evaluateIngressProfilePolicy,
  evaluateIngressTriggerPolicy,
  processIngressAudioTranscription,
  tryDispatchIngressActorCommand,
  tryDispatchIngressApproval,
  tryDispatchIngressInterviewCommand,
  tryDispatchIngressPersona,
  type IngressAudioTranscriptionPort,
} from './CentralChannelIngressPipeline.js';
import { AudioTranscriptionService } from '../../application/AudioTranscriptionService.js';
import { AudioSynthesisService } from '../../application/AudioSynthesisService.js';
import type { UniversalAudioSynthesisPort } from './CentralChannelDeliveryService.js';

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
import type { UnifiedApprovalHarnessService } from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { logger } from '../../../../logger.js';

export type { CentralDecisionSpinePort } from './CentralChannelApprovalResolver.js';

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
  readonly sparkRegistry?: SparkRegistryService | null;
  readonly harness?: Pick<UnifiedApprovalHarnessService, 'evaluateAutoApproval' | 'consultTrustedOperator' | 'recordDecisionReceipt'> | null;
  readonly audioTranscriptionService?: IngressAudioTranscriptionPort | null;
  readonly audioSynthesisService?: UniversalAudioSynthesisPort | null;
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
  private readonly sparkRegistry: SparkRegistryService | null;
  private readonly harness: CentralChannelRuntimeOptions['harness'];
  private readonly audioTranscriptionService: IngressAudioTranscriptionPort | null;
  private readonly audioSynthesisService: UniversalAudioSynthesisPort | null;
  private readonly schedulerTickSource: CentralChannelRuntimeOptions['schedulerTickSource'];
  private readonly wakeService: ChannelWakeOnDemandService;
  private readonly sentinelHarness: SentinelHarnessComposition;
  private personaRoutineScheduler: PersonaRoutineScheduler | null = null;
  private wakeUnpackFailures = 0;
  private readonly delivery: CentralChannelDeliveryService;
  private readonly approvalResolver: CentralChannelApprovalResolver;

  constructor(options: CentralChannelRuntimeOptions = {}) {
    this.queue = options.queueService || new ChannelSessionQueueService();
    this.orchestrator = options.orchestrator || null;
    this.decisionSpine = options.decisionSpine || null;
    this.audioTranscriptionService = options.audioTranscriptionService !== undefined
      ? options.audioTranscriptionService
      : new AudioTranscriptionService();
    this.audioSynthesisService = options.audioSynthesisService !== undefined
      ? options.audioSynthesisService
      : new AudioSynthesisService();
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
    this.sparkRegistry = options.sparkRegistry || null;
    this.harness = options.harness || null;
    this.schedulerTickSource = options.schedulerTickSource || null;
    // Sentinel harness is composed on this runtime spine: it owns the daemon
    // and IPC lifecycle; the wake service shares its on-demand-resume contract.
    this.sentinelHarness = getSentinelHarness();
    this.wakeService = new ChannelWakeOnDemandService();
    this.delivery = new CentralChannelDeliveryService({
      getChannelAdapter: (channelId: string) => this.getChannelAdapter(channelId),
      audioSynthesisService: this.audioSynthesisService,
    });
    this.approvalResolver = new CentralChannelApprovalResolver({
      getDecisionSpine: () => this.decisionSpine,
      harness: this.harness,
      actorRegistry: this.actorRegistry,
    });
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
    // 0. Audio Ingress Transcription (Universal STT across all channels & surfaces)
    const audioResult = await processIngressAudioTranscription(event, this.audioTranscriptionService);
    let currentEvent = event;
    if (audioResult.transcribed) {
      currentEvent = {
        ...event,
        message: audioResult.processedMessage,
        metadata: {
          ...(event.metadata || {}),
          ...(audioResult.metadataUpdate || {}),
        },
      };
    }

    // 1. Trigger Policy Evaluation (if service present and message is text)
    const trigger = evaluateIngressTriggerPolicy(currentEvent, this.triggerPolicyService);
    if (trigger.skip) {
      return trigger.skip;
    }
    const processedMessage = trigger.processedMessage;

    const actor = await this.resolveActor(currentEvent);

    // 2. Actor Access Evaluation (if service present)
    const accessSkip = evaluateIngressActorAccess(currentEvent, actor, this.actorAccessService);
    if (accessSkip) {
      return accessSkip;
    }

    const profileId = currentEvent.profileId ? String(currentEvent.profileId).trim().toLowerCase() : 'default';
    const profileSkip = evaluateIngressProfilePolicy(currentEvent, profileId);
    if (profileSkip) {
      return profileSkip;
    }

    const { sessionId, session } = buildIngressSessionContext(currentEvent, actor, profileId);

    // 2a. Interactive Approval Resolution Interception (/approve, /reject, button clicks, [1]/[2])
    const approvalResult = await tryDispatchIngressApproval({
      event: currentEvent,
      processedMessage,
      actor,
      session,
      approvalResolver: this.approvalResolver,
      sendReply: (targetSession, response) => this.sendReply(targetSession, response),
      mapChannelToRenderTarget: (channelId: string) => this.mapChannelToRenderTarget(channelId),
    });
    if (approvalResult) {
      return approvalResult;
    }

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
    } catch (error) { logger.debug('Wake-service failures never block a real ingress packet.', error); }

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
      publishObservation({
        category: 'security',
        kind: 'untrusted-content-ingested',
        summary: `channel ingress marked session untrusted (${event.channelId})`,
        detail: { channelId: event.channelId, stage: 'ingress' },
        sessionId,
      });
    }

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
      const commandResult = await tryDispatchIngressActorCommand({
        actorCommandDispatcher: this.actorCommandDispatcher,
        processedMessage,
        actor,
        event,
        surfaceLocale,
        session,
        sendReply: (targetSession, response) => this.sendReply(targetSession, response),
        mapChannelToRenderTarget: (channelId: string) => this.mapChannelToRenderTarget(channelId),
      });
      if (commandResult) {
        return commandResult;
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

      // Ingress persona/spark mention and pipeline routing
      if ((this.personaRegistry || this.sparkRegistry) && trimmedText) {
        const personaResult = await tryDispatchIngressPersona({
          personaRegistry: this.personaRegistry,
          personaRunner: this.personaRunner,
          pipelineExecutor: this.pipelineExecutor,
          sparkRegistry: this.sparkRegistry,
          text: trimmedText,
          sessionId,
          session,
          sendReply: (targetSession, response) => this.sendReply(targetSession, response),
        });
        if (personaResult) {
          return personaResult;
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
    // Interview commands keep the original synchronous fast-path: the guard
    // runs inline so a plain message reaches the interrupt-steering
    // registration without an extra microtask hop.
    const dispatchText = String(message.text || '').trim();
    if (
      dispatchText.startsWith('/interview') ||
      dispatchText.startsWith('/provider ') ||
      dispatchText.startsWith('/providers ')
    ) {
      const interviewResponse = await tryDispatchIngressInterviewCommand({
        message,
        session,
        mapChannelToRenderTarget: (channelId: string) => this.mapChannelToRenderTarget(channelId),
      });
      if (interviewResponse) {
        return interviewResponse;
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
    return this.delivery.sendReply(session, response);
  }

  public async deliverOutbound(input: CentralChannelDeliveryInput): Promise<ChannelDeliveryReceipt> {
    return this.delivery.deliverOutbound(input);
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
    return this.approvalResolver.resolveApproval(intent);
  }

  public getPendingApprovals(profileId?: string): readonly CanonicalApprovalIntent[] {
    return this.approvalResolver.getPendingApprovals(profileId);
  }

  public async resolvePendingApproval(
    intentId: string,
    decision: { approved: boolean; resolvedBy?: string | null; reason?: string | null },
    profileId?: string,
  ): Promise<ApprovalResolutionResult | null> {
    return this.approvalResolver.resolvePendingApproval(intentId, decision, profileId);
  }

  private mapChannelToRenderTarget(channelId: string): SurfaceRenderTarget {
    // Channel-agnostic: the surface profile declares the render target; this
    // runtime consults it through the ChannelSurfaceOpsPort (no concrete
    // surface-class dependency crosses the domain boundary).
    return resolveChannelSurfaceOps()
      .resolveProfileForChannel(String(channelId || '').trim().toLowerCase())
      .renderTarget;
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
    return this.delivery.recoverSyncOnBoot();
  }

  public getDeliveryService(): CentralChannelDeliveryService {
    return this.delivery;
  }

  public async deliverVoiceOutbound(
    input: CentralChannelDeliveryInput,
    options?: { voiceId?: string; preferredLanguageCode?: string },
  ): Promise<ChannelDeliveryReceipt> {
    return this.delivery.deliverVoiceOutbound(input, options);
  }
}

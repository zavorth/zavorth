import { presentUniversalApprovalIntentDecision } from '../../../shared/runtime/agent/UniversalApprovalPickerPresentation.js';
import {
  renderUniversalApprovalIntentDecisionResult,
  type UniversalApprovalIntentDecisionResult,
} from '../../execution/infrastructure/agent/UniversalApprovalIntentResolver.js';
import { config } from '../../../shared/config/index.js';
import { ZavorthEffortControlService } from '../../../application/services/ZavorthEffortControlService.js';
import { FirstRunPersonalizationService } from '../../../application/services/FirstRunPersonalizationService.js';

import { ComposerActionService } from './services/compose/ComposerActionService.js';
import { ComposerCatalogService } from './services/compose/ComposerCatalogService.js';
import { ComposerContextService } from './services/compose/ComposerContextService.js';
import { ComposerPayloadService, type NormalizedComposerPayload } from './services/compose/ComposerPayloadService.js';
import { GatewaySessionToolsService } from '../infrastructure/session/GatewaySessionToolsService.js';
import type { SharedSurfaceRuntime } from '../../execution/orchestrator/SurfaceRuntime.js';
import { WebRealtimeService } from '../infrastructure/session/WebRealtimeService.js';
import type { IMessageContext } from '../../../contracts/core/IMessageBroker.js';
import {
  createInternalSurfaceCommandApi,
  type SurfaceCommandBoundary,
} from '../../../contracts/surface/SurfaceCommandBoundaryContract.js';
import type { TaskResourceImpact } from '../../../contracts/core/TaskResourcePlannerContract.js';
import type { ZavorthResponseDecision } from '../../../contracts/runtime/ZavorthResponseDecisionContract.js';
import type { TaskResourcePlannerService } from '../../execution/application/services/TaskResourcePlannerService.js';
import type { ModeEscalationEvaluation, ModeEscalationSnapshot } from '../../../contracts/core/ModeEscalationContract.js';
import type { ModeEscalationService } from '../../../application/services/ModeEscalationService.js';
import type { ZavorthAgentGateway } from '../../execution/infrastructure/agent/ZavorthAgentGateway.js';
import type {
  UniversalAgentExecutor,
  UniversalAgentExecutorInput,
  UniversalAgentRunResult,
} from '../../execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

import { SurfaceOperationalIntentService } from './SurfaceOperationalIntentService.js';
import { AttachmentIntelligenceService, type AttachmentTextProfile } from '../../ecosystem/application/AttachmentIntelligenceService.js';
import { ZavorthUserResponseRendererService } from './services/compose/ZavorthUserResponseRendererService.js';
import { MediaUnderstandingService } from '../../channels/application/MediaUnderstandingService.js';
import type { WebComposerAttachment } from '../../../contracts/ui/WebComposer.js';
import { AudioTranscriptionService } from '../../channels/application/AudioTranscriptionService.js';
import type { ExecutionEngineDecision } from '../../../contracts/runtime/ExecutionEngineContract.js';
import type { ExecutionEngineRouteOperation, ExecutionEngineRouterService } from '../../execution/application/ExecutionEngineRouterService.js';

import { resolveComposerModelRouteOverride } from './WebAppComposerModelRoute.js';
import {
  buildInlineDataFromAttachments,
  extractInlineDataFromComposerPayload,
} from './WebAppConversationInlineData.js';

import { ZavorthFirstBootDetectionService } from '../../../application/services/ZavorthFirstBootDetectionService.js';
import {
  parseAnnotateEvidenceSubmission,
  recordAnnotateEvidence,
} from '../../execution/infrastructure/proof/AnnotateEvidenceProof.js';
import { resolveProofLedgerOnce } from '../../execution/infrastructure/proof/ProofLedgerComposition.js';
import type { ProofLedgerService } from '../../execution/infrastructure/proof/ProofLedgerService.js';
import type { ChatFirstMetaToolsBridgeService } from '../../execution/infrastructure/agent/ChatFirstMetaToolsBridgeService.js';
import type { ZavorthProductMode } from '../../../application/services/ProductModeService.js';
import { ZavorthConversationalSetupService } from '../../infrastructure/application/ZavorthConversationalSetupService.js';
import { ZavorthContextualTipsService, CONTEXTUAL_TIP_FLAGS } from '../../../application/services/ZavorthContextualTipsService.js';
import type { ChatMessage } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { safeParseInt } from '../../../ai-gateway/shared/utils/safeParseInt.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { WebAppConversationMediaSupport } from '../../channels/application/WebAppConversationMediaSupport.js';
import {
  firstAttachmentText,
  normalizeExecutionEngineId,
  normalizeProviderName,
  recordOrNull,
  resolveComposerEffortLevel,
  resolveExecutionEngineTargetPath,
} from './services/web-app-conversation-helpers/WebAppConversationPureHelpers.js';
import type {
  CentralChannelRuntimeContract,
  CanonicalChannelEvent,
  CanonicalChannelMediaAttachment,
} from '../../channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { randomUUID } from 'node:crypto';
import { asErrorLike } from '../../../utils/errorLike.js';
import { PROVIDER_IDS, PROVIDER_LABELS } from '../../providers/catalog/ProviderIdentifiers.js';

type RuntimeRecord = Record<string, unknown>;
type ComposerCatalogOptions = NonNullable<ConstructorParameters<typeof ComposerCatalogService>[0]>;
type ComposerActionOptions = ConstructorParameters<typeof ComposerActionService>[0];

type WebAppConversationDeps = {
  runtime: SharedSurfaceRuntime;
  realtime: WebRealtimeService;
  getGatewaySessionTools: () => GatewaySessionToolsService;
  getSharedSurfaceCommandService?: () => SurfaceCommandBoundary | null;
  taskResourcePlanner?: Pick<TaskResourcePlannerService, 'planChatTask' | 'renderImpactSummary'> | null;
  modeEscalation?: Pick<ModeEscalationService, 'evaluateChatRequest' | 'buildSnapshot'> | null;
  /** Chat-first meta-tool bridge: conversational turns that name a meta capability. */
  chatFirstMetaTools?: Pick<ChatFirstMetaToolsBridgeService, 'evaluateChatFirstTurn' | 'executeMetaAction'> | null;
  agentGateway?: ZavorthAgentGateway | null;
  surfaceOperationalIntentService?: Pick<SurfaceOperationalIntentService, 'decideResponse'> | null;
  executionEngineRouter?: Pick<ExecutionEngineRouterService, 'decide'> | null;
  /** Central proof ledger for turn receipts; defaults to the container singleton. */
  proofLedger?: Pick<ProofLedgerService, 'append'> | null;
  /** Central unified channel runtime contract (shared by all surfaces: Web, Telegram, WhatsApp, Discord, Slack, CLI). */
  centralChannelRuntime?: CentralChannelRuntimeContract | null;
};

export class WebAppConversationService {
  private composerCatalog: ComposerCatalogService | null = null;
  private composerActions: ComposerActionService | null = null;
  private readonly composerContext = new ComposerContextService();
  private readonly composerPayload = new ComposerPayloadService();
  private readonly attachmentIntelligence = new AttachmentIntelligenceService();
  private readonly mediaUnderstanding = new MediaUnderstandingService();
private readonly audioTranscription = new AudioTranscriptionService({
    });
  private readonly mediaSupport: WebAppConversationMediaSupport;
  private readonly effortControl = new ZavorthEffortControlService();
  private readonly surfaceOperationalIntentService: Pick<SurfaceOperationalIntentService, 'decideResponse'>;
  private readonly responseRenderer = new ZavorthUserResponseRendererService();
  private readonly centralChannelRuntime: CentralChannelRuntimeContract | null;

  constructor(private readonly deps: WebAppConversationDeps) {
    this.centralChannelRuntime = deps.centralChannelRuntime ?? null;
    this.mediaSupport = new WebAppConversationMediaSupport({
      audioTranscription: this.audioTranscription,
      mediaUnderstanding: this.mediaUnderstanding,
      attachmentIntelligence: this.attachmentIntelligence,
      realtime: deps.realtime,
    });
    this.surfaceOperationalIntentService =
      deps.surfaceOperationalIntentService || new SurfaceOperationalIntentService();
  }

  public createWebContext(sessionId: string): Record<string, unknown> {
    const numericUserId = safeParseInt(this.deps.runtime.webUserId, 1);
    return {
      from: { id: numericUserId, username: 'web' },
      chat: { id: 0, type: 'private' },
      api: {
        sendChatAction: async () => undefined,
      },
      reply: async (text: string) => {
        await this.deliverWebOutput(sessionId, text, 'web-context-reply', String(text || ''));
        return {};
      },
      answerCallbackQuery: async () => undefined,
      editMessageReplyMarkup: async () => undefined,
    };
  }

  public getComposerCatalog(): ComposerCatalogService {
    if (!this.composerCatalog) {
      this.composerCatalog = new ComposerCatalogService({
        taskManager: this.deps.runtime.taskManager as unknown as ComposerCatalogOptions['taskManager'],
        permissionService: this.deps.runtime
          .permissionService as unknown as ComposerCatalogOptions['permissionService'],
      });
    }

    return this.composerCatalog;
  }

  public async processChatSend(body: RuntimeRecord): Promise<{
    sessionId: string;
    messageId: string;
    taskId: string | null;
    snapshot: Awaited<ReturnType<WebRealtimeService['getResolvedSnapshot']>>;
    resourceImpact: TaskResourceImpact | null;
    modeEscalation: ModeEscalationSnapshot | null;
    responseDecision?: ZavorthResponseDecision | null;
    executionEngineDecision?: ExecutionEngineDecision | null;
    onboarding?: {
      status: 'collecting' | 'awaiting_confirmation' | 'applied' | 'confirmation_invalid';
      confirmationToken: string | null;
      preview: Record<string, unknown> | null;
    };
  }> {
    const normalizedComposerPayload = this.composerPayload.normalize(body);
    const message = normalizedComposerPayload.messageText;
    const providerRouteOverride = this.buildProviderRouteOverride(body);
    const composerRuntimeHints = this.buildComposerRuntimeHints(body, message);
    if (!message) {
      throw new Error('Empty message.');
    }
    if (
      this.composerContext.hasPendingFollowupActionWithoutMessage(
        String(body.message || ''),
        normalizedComposerPayload.mentions,
      )
    ) {
      throw new Error('This action must be sent with the next request in the same message.');
    }

    const sessionId = String(body.sessionId || '').trim() || this.deps.realtime.createSession();
    this.deps.realtime.ensureSession(sessionId);
    const resourceImpact = await this.planResourceImpact(message);
    const userMessage = this.deps.realtime.recordUserMessage(
      sessionId,
      message,
      null,
      normalizedComposerPayload.mentions,
    );
    const messageId = userMessage.id;

    // The turn is accepted: if it was fed by pinned annotations, the runtime
    // records the durable receipt — every surface's evidence lands in the same
    // central ledger, and a malformed or failing write never blocks the send.
    const annotateEvidence = parseAnnotateEvidenceSubmission(body.annotate_evidence);
    if (annotateEvidence) {
      recordAnnotateEvidence(this.deps.proofLedger ?? resolveProofLedgerOnce(), annotateEvidence, sessionId);
    }

    // Deterministic shared-surface commands must remain available during first run.
    // Onboarding is a conversational fallback, not an authorization boundary, and
    // must not shadow governed commands such as /status or /codexremote.
    const sharedSurfaceHandled = this.composerContext.hasContextualMentions(normalizedComposerPayload.mentions)
      ? false
      : await this.maybeHandleSharedSurface(
          sessionId,
          message,
          String(body.locale || body.deviceLocale || '').trim() || null,
        );
    if (sharedSurfaceHandled) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
      };
    }

    const isExplicitConversationalSetup =
      body.onboardingMode === 'conversational' ||
      body.conversationalSetup === true ||
      Boolean(String(body.onboardingConfirmationToken || '').trim());
    const personalizationService = new FirstRunPersonalizationService({ projectRoot: this.deps.runtime.projectRoot });
    const personalizationStatus =
      (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') && !this.deps.runtime.projectRoot
        ? { pending: false }
        : personalizationService.getStatus();
    if (isExplicitConversationalSetup && personalizationStatus.pending) {
      const firstBootService = new ZavorthFirstBootDetectionService({ cwd: this.deps.runtime.projectRoot });
      const workspace = firstBootService.detectWorkspace();

      const sessionSnapshot = await this.deps.realtime.getResolvedSnapshot(sessionId);
      const chatHistory: ChatMessage[] = sessionSnapshot.messages.map((msg) => ({
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: msg.content,
      }));

      const setupService = new ZavorthConversationalSetupService({
        personalization: personalizationService,
      });

      const intake = await setupService.runFirstMessageIntake(sessionId, chatHistory, workspace, {
        locale: String(body.locale || body.deviceLocale || '').trim() || null,
        confirmPreviewToken: String(body.onboardingConfirmationToken || '').trim() || null,
      });
      if (intake.status !== 'deferred_to_task') {
        const { reply, finished } = intake;

        this.deps.realtime.recordAssistantMessage(sessionId, reply, null, 'conversational-setup-reply');

        if (finished) {
          const tipsService = new ZavorthContextualTipsService();
          const tip = await tipsService.getTipIfUnseen(CONTEXTUAL_TIP_FLAGS.ONBOARDING_COMPLETED);
          if (tip) {
            this.deps.realtime.recordAssistantMessage(
              sessionId,
              await tipsService.formatTip(tip),
              null,
              'contextual-tip',
            );
          }
        }

        return {
          sessionId,
          messageId,
          taskId: null,
          snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
          resourceImpact: null,
          modeEscalation: null,
          onboarding: {
            status: intake.status,
            confirmationToken: intake.confirmationToken || null,
            preview: intake.preview ? { ...intake.preview } : null,
          },
        };
      }
    }
    const executionEngineDecision = this.decideExecutionEngine({
      message,
      body,
      payload: normalizedComposerPayload,
    });
    if (await this.maybeResolveUniversalApprovalIntent(sessionId, message)) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision: null,
      };
    }
    if (resourceImpact?.heavy) {
      this.deps.realtime.recordAssistantMessage(
        sessionId,
        this.deps.taskResourcePlanner?.renderImpactSummary(resourceImpact) || resourceImpact.userFacingSummary,
        null,
        'resource-impact',
      );
    }
    const actionResult = await this.getComposerActions().maybeHandle({
      sessionId,
      mentions: normalizedComposerPayload.mentions,
      webContext: this.createWebContext(sessionId),
    });
    if (actionResult.handled) {
      return {
        sessionId,
        messageId,
        taskId: actionResult.taskId || null,
        snapshot: actionResult.snapshot || (await this.deps.realtime.getResolvedSnapshot(sessionId)),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
      };
    }

    const modeEscalation = this.deps.modeEscalation
      ? this.deps.modeEscalation.evaluateChatRequest({
          sessionId,
          message,
          resourceImpact,
          requestedBy: this.deps.runtime.webUserId,
        })
      : null;
    if (modeEscalation && !modeEscalation.allowed) {
      this.recordModeEscalationMessage(sessionId, modeEscalation);
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: modeEscalation.snapshot,
      };
    }

    // Chat-first meta-tools: a turn that explicitly names a meta capability runs
    // through the governed bridge (execute or escalate) instead of being parsed
    // by the model as ordinary free text.
    if (await this.maybeHandleChatFirstMetaTools(sessionId, message)) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision: null,
      };
    }

    const responseDecision = await this.decideResponse({
      message,
      mentions: normalizedComposerPayload.mentions,
      attachments: normalizedComposerPayload.attachments,
      selectedSkills: normalizedComposerPayload.selectedSkills,
      resourceImpact,
    });

    // ADR-058: client-declared turn intents (requestedTools / web-search
    // toggle) merge with the NLU decision instead of being dropped.
    const clientRequestedTools = Array.isArray(body.requestedTools)
      ? body.requestedTools.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      : [];
    const mergedRequestedTools = Array.from(new Set([
      ...responseDecision.requestedTools,
      ...clientRequestedTools,
      ...((composerRuntimeHints as Record<string, unknown>).webSearchEnabled === true ? ['web_search'] : []),
    ]));

    // Central Channel Runtime Ingress:
    // Every surface (Web, Telegram, WhatsApp, Discord, Slack, CLI) routes through
    // CentralChannelRuntimeContract.receiveCanonicalEvent as the single canonical source of truth.
    if (this.centralChannelRuntime) {
      const canonicalResult = await this.maybeHandleCentralChannelRuntimeIngress({
        sessionId,
        message,
        body,
        normalizedComposerPayload,
        providerRouteOverride,
        composerRuntimeHints,
        resourceImpact,
        modeEscalation: modeEscalation?.snapshot || null,
        executionEngineDecision,
        responseDecision,
      });
      if (canonicalResult) {
        return { messageId, ...canonicalResult };
      }
    }

    // Legacy fallback paths if central channel runtime did not handle
    if (this.maybeHandleUnsupportedAttachmentPayload(sessionId, normalizedComposerPayload)) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision: null,
      };
    }

    if (await this.maybeHandleMediaAttachmentConversation(sessionId, message, normalizedComposerPayload)) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision: null,
      };
    }

    if (await this.maybeHandleTextAttachmentConversation(sessionId, message, normalizedComposerPayload, providerRouteOverride)) {
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision: null,
      };
    }

    // agent-first: free text never steals to local-inspector via keyword NLU.
    // File inspection is model-owned (agent tools) or explicit slash/composer actions.

    const universalRuntimeHandled =
      this.composerContext.hasContextualMentions(normalizedComposerPayload.mentions) ||
      this.composerContext.hasCommandMention(normalizedComposerPayload.mentions) ||
      (responseDecision.responsePath !== 'agent-runtime' && responseDecision.responsePath !== 'approval-gate')
        ? null
        : await this.maybeHandleUniversalAgentRuntime({
            sessionId,
            message,
            mentions: normalizedComposerPayload.mentions,
            composerPayload: {
              mentions: normalizedComposerPayload.mentions,
              attachments: normalizedComposerPayload.attachments,
              selectedSkills: normalizedComposerPayload.selectedSkills,
              voice: normalizedComposerPayload.voice,
              ...providerRouteOverride,
              ...composerRuntimeHints,
            },
            resourceImpact,
            requestedTools: mergedRequestedTools,
            responseDecision,
            executionEngineDecision,
          });
    if (universalRuntimeHandled) {
      await this.deps.realtime.captureBaseline(sessionId);
      return {
        sessionId,
        messageId,
        taskId: this.extractTaskIdFromUniversalRun(universalRuntimeHandled),
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: modeEscalation?.snapshot || this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision,
      };
    }

    const directConversationHandled =
      this.composerContext.hasContextualMentions(normalizedComposerPayload.mentions) ||
      responseDecision.responsePath !== 'fast-chat'
        ? null
        : await this.maybeHandleDirectAgentConversation({
            sessionId,
            message,
            requestedTools: mergedRequestedTools,
            responseDecision,
            composerPayload: {
              mentions: normalizedComposerPayload.mentions,
              attachments: normalizedComposerPayload.attachments,
              selectedSkills: normalizedComposerPayload.selectedSkills,
              voice: normalizedComposerPayload.voice,
              ...providerRouteOverride,
              ...composerRuntimeHints,
            },
            resourceImpact,
            kind: 'universal-agent-runtime',
            executionEngineDecision,
          });
    if (directConversationHandled) {
      await this.deps.realtime.captureBaseline(sessionId);
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: modeEscalation?.snapshot || this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision,
      };
    }

    const unifiedGatewayHandled =
      this.composerContext.hasContextualMentions(normalizedComposerPayload.mentions) ||
      responseDecision.responsePath !== 'fast-chat'
        ? false
        : await this.maybeHandleUnifiedGatewayIngress(sessionId, message, responseDecision, {
            mentions: normalizedComposerPayload.mentions,
            attachments: normalizedComposerPayload.attachments,
            selectedSkills: normalizedComposerPayload.selectedSkills,
            voice: normalizedComposerPayload.voice,
            ...providerRouteOverride,
            ...composerRuntimeHints,
          });
    if (unifiedGatewayHandled) {
      await this.deps.realtime.captureBaseline(sessionId);
      return {
        sessionId,
        messageId,
        taskId: null,
        snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
        resourceImpact,
        modeEscalation: this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
        responseDecision,
      };
    }

    const executionMessage = this.composerContext.buildExecutionText(message, normalizedComposerPayload.mentions);
    const task = await this.deps.getGatewaySessionTools().sendToSession({
      userId: this.deps.runtime.webUserId,
      platform: 'web',
      chatId: this.deps.realtime.getChatId(sessionId),
      sessionId,
      sourceUserId: sessionId,
      text: executionMessage,
      ctx: this.createWebContext(sessionId),
      mentions: normalizedComposerPayload.mentions,
      composerPayload: {
        mentions: normalizedComposerPayload.mentions,
        attachments: normalizedComposerPayload.attachments,
        selectedSkills: normalizedComposerPayload.selectedSkills,
        voice: normalizedComposerPayload.voice,
        ...providerRouteOverride,
        ...composerRuntimeHints,
      },
    });
    await this.deps.realtime.captureBaseline(sessionId);
    return {
      sessionId,
      messageId,
      taskId: task.taskId || null,
      snapshot: await this.deps.realtime.getResolvedSnapshot(sessionId),
      resourceImpact,
      modeEscalation: modeEscalation?.snapshot || this.deps.modeEscalation?.buildSnapshot(sessionId) || null,
      responseDecision,
      executionEngineDecision,
    };
  }

  private async maybeHandleCentralChannelRuntimeIngress(input: {
    sessionId: string;
    message: string;
    body: RuntimeRecord;
    normalizedComposerPayload: NormalizedComposerPayload;
    providerRouteOverride: RuntimeRecord;
    composerRuntimeHints: RuntimeRecord;
    resourceImpact: TaskResourceImpact | null;
    modeEscalation: ModeEscalationSnapshot | null;
    executionEngineDecision: ExecutionEngineDecision | null;
    responseDecision: ZavorthResponseDecision;
  }): Promise<{
    sessionId: string;
    taskId: string | null;
    snapshot: Awaited<ReturnType<WebRealtimeService['getResolvedSnapshot']>>;
    resourceImpact: TaskResourceImpact | null;
    modeEscalation: ModeEscalationSnapshot | null;
    responseDecision: ZavorthResponseDecision;
    executionEngineDecision?: ExecutionEngineDecision | null;
  } | null> {
    if (!this.centralChannelRuntime) {
      return null;
    }

    try {
      const canonicalAttachments: CanonicalChannelMediaAttachment[] = (
        input.normalizedComposerPayload.attachments || []
      ).map((att) => ({
        mimeType: String(att.media?.mimeType || att.type || 'application/octet-stream'),
        data: String(att.content || att.text || ''),
        fileName: att.name || null,
      }));

      const canonicalEvent: CanonicalChannelEvent = {
        eventId: `web-evt-${randomUUID()}`,
        channelId: 'web',
        surface: 'web',
        chatId: input.sessionId,
        sessionAffinity: input.sessionId,
        profileId: 'default',
        actor: {
          actorId: this.deps.runtime.webUserId || 'web-operator',
          channelUserId: this.deps.runtime.webUserId || 'web-operator',
          surface: 'web',
          roles: ['operator', 'admin', 'user'],
        },
        message: {
          text: input.message,
          attachments: canonicalAttachments.length > 0 ? canonicalAttachments : undefined,
        },
        timestamp: new Date().toISOString(),
        metadata: {
          ...input.body,
          sessionId: input.sessionId,
          locale: String(input.body.locale || input.body.deviceLocale || '').trim() || null,
          mentions: input.normalizedComposerPayload.mentions,
          selectedSkills: input.normalizedComposerPayload.selectedSkills,
          voice: input.normalizedComposerPayload.voice,
          isGroup: false,
          ...input.providerRouteOverride,
          ...input.composerRuntimeHints,
        },
      };

      const dispatchResult = await this.centralChannelRuntime.receiveCanonicalEvent(canonicalEvent);

      if (!dispatchResult.handled) {
        return null;
      }

      if (dispatchResult.status === 'success') {
        const assistantText = dispatchResult.response?.text || '';
        const surfaceResponse = dispatchResult.response?.surfaceResponse || null;

        if (assistantText.trim().length > 0) {
          this.deps.realtime.recordAssistantMessage(
            input.sessionId,
            assistantText,
            null,
            'reply',
            input.normalizedComposerPayload.mentions,
          );
        }

        if (surfaceResponse) {
          this.deps.realtime.recordAgentRuntimeEvent(input.sessionId, 'surface_response', {
            surfaceResponse,
          });
        }

        await this.deps.realtime.captureBaseline(input.sessionId);

        return {
          sessionId: input.sessionId,
          taskId: null,
          snapshot: await this.deps.realtime.getResolvedSnapshot(input.sessionId),
          resourceImpact: input.resourceImpact,
          modeEscalation: input.modeEscalation,
          responseDecision: {
            ...input.responseDecision,
            responsePath: 'central-channel-runtime' as unknown as ZavorthResponseDecision['responsePath'],
          },
          executionEngineDecision: input.executionEngineDecision,
        };
      }

      if (dispatchResult.status === 'error') {
        const errorMsg = dispatchResult.error || 'Central channel runtime failed to dispatch message.';
        logger.error(`[WebAppConversationService] CentralChannelRuntime error: ${errorMsg}`);
        this.deps.realtime.recordAssistantMessage(
          input.sessionId,
          `Error: ${errorMsg}`,
          null,
          'error',
        );
        return {
          sessionId: input.sessionId,
          taskId: null,
          snapshot: await this.deps.realtime.getResolvedSnapshot(input.sessionId),
          resourceImpact: input.resourceImpact,
          modeEscalation: input.modeEscalation,
          responseDecision: input.responseDecision,
          executionEngineDecision: input.executionEngineDecision,
        };
      }

      return null;
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.warn('[WebAppConversationService] CentralChannelRuntime exception, falling back:', error);
      return null;
    }
  }

  private decideExecutionEngine(input: {
    message: string;
    body: RuntimeRecord;
    payload: NormalizedComposerPayload;
  }): ExecutionEngineDecision | null {
    const router = this.deps.executionEngineRouter || null;
    if (!router) return null;
    const targetPath = resolveExecutionEngineTargetPath(input.body, input.payload);
    const command = typeof input.body.command === 'string' ? input.body.command : null;
    const content =
      typeof input.body.content === 'string' ? input.body.content : firstAttachmentText(input.payload);
    return router.decide({
      prompt: input.message,
      operation: this.inferExecutionEngineOperation(input.message, input.body.operation),
      targetPath,
      command,
      content,
      requestedEngineId: normalizeExecutionEngineId(input.body.engineId),
      networkTargets: Array.isArray(input.body.networkTargets)
        ? input.body.networkTargets.filter((value): value is string => typeof value === 'string')
        : [],
    });
  }

  private inferExecutionEngineOperation(message: string, explicit: unknown): ExecutionEngineRouteOperation {
    if (
      explicit === 'chat' ||
      explicit === 'read' ||
      explicit === 'summarize' ||
      explicit === 'code-question' ||
      explicit === 'write' ||
      explicit === 'delete' ||
      explicit === 'shell' ||
      explicit === 'network' ||
      explicit === 'deploy' ||
      explicit === 'transaction'
    ) {
      return explicit;
    }
    return 'chat';
  }

  private buildProviderRouteOverride(body: RuntimeRecord): RuntimeRecord {
    return resolveComposerModelRouteOverride(body);
  }

  private buildComposerRuntimeHints(body: RuntimeRecord, message: string): RuntimeRecord {
    const metadata = recordOrNull(body.metadata) || {};
    const composerSettings = recordOrNull(body.composerSettings);
    const rawExperienceProfile = body.experienceProfile ?? metadata.experienceProfile;
    const experienceProfile =
      typeof rawExperienceProfile === 'string' ? rawExperienceProfile.trim() : recordOrNull(rawExperienceProfile);
    const workflowIntent = recordOrNull(body.workflowIntent) || recordOrNull(metadata.workflowIntent);
    const engineDecision = recordOrNull(body.engineDecision);
    const profileForEffort =
      typeof experienceProfile === 'string'
        ? experienceProfile
        : experienceProfile?.id || experienceProfile?.label || null;
    const effortLevel = resolveComposerEffortLevel(
      composerSettings?.effort || workflowIntent?.effort || body.effort || metadata.effort,
    );
    const effortControl = this.effortControl.buildSnapshot({
      level: effortLevel,
      request: message,
      profile: profileForEffort,
    });
    const requestedFanout = Number(workflowIntent?.maxFanout);
    const maxFanout =
      Number.isFinite(requestedFanout) && requestedFanout > 0
        ? Math.min(Math.max(1, Math.floor(requestedFanout)), effortControl.budget.maxSubagents)
        : effortControl.budget.maxSubagents;
    const dynamicWorkflow = workflowIntent
      ? {
          source: workflowIntent.source || 'zavorthControl',
          kind: workflowIntent.kind || null,
          command: workflowIntent.command || null,
          recommended: Boolean(workflowIntent.dynamicWorkflow || effortControl.routing.dynamicWorkflowsRecommended),
          budgetGuardRequired: true,
          finalSynthesisRequired: true,
          effortLevel: effortControl.effectiveLevel,
          maxFanout,
          rawSecretsSerialized: false,
        }
      : null;

    return {
      ...(composerSettings ? { composerSettings } : {}),
      ...(experienceProfile ? { experienceProfile } : {}),
      ...(workflowIntent ? { workflowIntent } : {}),
      ...(dynamicWorkflow ? { dynamicWorkflow } : {}),
      ...(engineDecision ? { engineDecision } : {}),
      // ADR-058: the composer web-search toggle must reach the run metadata
      // or the resolver can never honor an explicit opt-out/opt-in.
      ...(typeof metadata.webSearchEnabled === 'boolean' ? { webSearchEnabled: metadata.webSearchEnabled } : {}),
      ...(typeof body.engineId === 'string' && body.engineId.trim() ? { engineId: body.engineId.trim() } : {}),
      effortControl,
    };
  }

  /**
   * Explicit slash / structured callback only — never free-text phrase approve/reject.
   */
  /**
   * Routes a conversational turn through the chat-first meta-tool bridge.
   * Returns true when the bridge owned the turn (the text named a meta
   * capability), false when it is ordinary conversation and must continue
   * down the normal path.
   */
  private async maybeHandleChatFirstMetaTools(sessionId: string, message: string): Promise<boolean> {
    const bridge = this.deps.chatFirstMetaTools;
    if (!bridge) {
      return false;
    }
    const evaluation = await bridge.evaluateChatFirstTurn({
      text: message,
      currentMode: this.resolveProductMode(sessionId),
      sessionId,
      userId: this.deps.runtime.webUserId,
      channel: 'web',
    });
    if (evaluation.executionPosture === 'unhandled-pass-through') {
      return false;
    }
    if (evaluation.executionPosture === 'mode-escalation-required') {
      const approvalHint = evaluation.approvalRequestId
        ? ` A pending escalation (${evaluation.approvalRequestId}) must be approved first.`
        : '';
      this.deps.realtime.recordAssistantMessage(
        sessionId,
        `Changing ${evaluation.intent.category} settings requires ${evaluation.requiredMode} mode.${approvalHint}`,
        null,
        'chat-first-meta-tools-escalation',
      );
      return true;
    }

    const result = await bridge.executeMetaAction(evaluation.intent);
    if (!result.success) {
      this.deps.realtime.recordAssistantMessage(
        sessionId,
        `Meta action ${result.toolName} failed: ${result.error || 'unknown error'}`,
        null,
        'chat-first-meta-tools-failure',
      );
      return true;
    }
    const output = typeof result.output === 'string' ? result.output.trim() : JSON.stringify(result.output);
    this.deps.realtime.recordAssistantMessage(
      sessionId,
      output || evaluation.intent.summary,
      null,
      'chat-first-meta-tools-response',
    );
    return true;
  }

  private resolveProductMode(sessionId: string): ZavorthProductMode {
    return this.deps.modeEscalation?.buildSnapshot(sessionId)?.effectiveMode.id || 'chat';
  }

  private async maybeResolveUniversalApprovalIntent(sessionId: string, message: string): Promise<boolean> {
    const agentGateway = this.deps.agentGateway || null;
    const text = String(message || '').trim();
    if (!agentGateway || !text) {
      return false;
    }
    // Free text stays agent-owned; only deterministic slash/callback tokens may resolve here.
    if (
      !text.startsWith('/approve ') &&
      !text.startsWith('/reject ') &&
      !text.startsWith('approval:approve:') &&
      !text.startsWith('approval:reject:')
    ) {
      return false;
    }

    const intentResult: UniversalApprovalIntentDecisionResult = await agentGateway.resolveApprovalIntent({
      text,
      source: text.startsWith('/') ? 'slash-command' : 'callback',
      channel: 'web',
      userId: this.deps.runtime.webUserId,
      sessionId,
    });
    if (intentResult.resolution.status === 'not_approval_intent') {
      return false;
    }

    // SurfaceProfile (web = rich-app) drives buttons vs numbered text — not free-text NLU.
    const presentation = presentUniversalApprovalIntentDecision(intentResult, 'web');
    let body = presentation.text || renderUniversalApprovalIntentDecisionResult(intentResult) || '';
    // Web clients that understand action rows can use metadata; text always stays complete.
    if (presentation.actions.length > 0 && presentation.usedNativeButtons) {
      const actionHints = presentation.actions
        .slice(0, 12)
        .map((a: { label: string; command?: string | null }) => `• ${a.label}${a.command ? `  (${a.command})` : ''}`)
        .join('\n');
      if (actionHints && !body.includes('/approve 1')) {
        body = `${body}\n\nActions:\n${actionHints}`;
      }
    }
    await this.deliverWebOutput(sessionId, body, 'universal-approval-intent', text);
    return true;
  }

  private async maybeHandleTextAttachmentConversation(
    sessionId: string,
    message: string,
    payload: NormalizedComposerPayload, providerRouteOverride: RuntimeRecord = {},
  ): Promise<boolean> {
    const attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
    const readableAttachments = attachments.filter((attachment) => String(attachment.text || '').trim());
    if (readableAttachments.length === 0) {
      return false;
    }
    if (payload.selectedSkills.length > 0 || this.composerContext.hasContextualMentions(payload.mentions)) {
      return false;
    }
    if (this.isExplicitAttachmentDeliverableRequest(message)) {
      return false;
    }

    const modelPrompt = this.buildAttachmentConversationPrompt(message, readableAttachments);
    const handledByAgentGateway = await this.maybeHandleDirectAgentConversation({
      sessionId,
      message: modelPrompt,
      requestedTools: [],
      responseDecision: null,
      composerPayload: {
        mentions: payload.mentions,
        attachments: payload.attachments,
        selectedSkills: payload.selectedSkills,
        voice: payload.voice,
        originalMessage: message,
        attachmentConversation: true, ...providerRouteOverride,
      },
      resourceImpact: null,
      userVisibleText: message,
      kind: 'attachment-conversation',
    });
    if (handledByAgentGateway) {
      return true;
    }

    const handledByGateway = await this.maybeHandleUnifiedGatewayIngress(
      sessionId,
      modelPrompt,
      null,
      {
        mentions: payload.mentions,
        attachments: payload.attachments,
        selectedSkills: payload.selectedSkills,
        voice: payload.voice,
        originalMessage: message,
        attachmentConversation: true, ...providerRouteOverride,
      },
      {
        userVisibleText: message,
        kind: 'attachment-conversation',
      },
    );
    if (handledByGateway) {
      return true;
    }

    this.deps.realtime.recordAssistantMessage(
      sessionId,
      this.buildLocalAttachmentConversationReply(message, readableAttachments),
      null,
      'attachment-conversation',
    );
    return true;
  }

  private async maybeHandleMediaAttachmentConversation(
    sessionId: string,
    message: string,
    payload: NormalizedComposerPayload, providerRouteOverride: RuntimeRecord = {},
  ): Promise<boolean> {
    const mediaAttachments = this.getReadyMediaAttachments(payload.attachments);
    if (mediaAttachments.length === 0) {
      return false;
    }
    if (payload.selectedSkills.length > 0 || this.composerContext.hasContextualMentions(payload.mentions)) {
      return false;
    }

    const prompt = this.buildMediaAttachmentPrompt(message, mediaAttachments);
    const hasAudio = mediaAttachments.some((attachment) => this.isAudioAttachment(attachment));
    // Audio is a first-class model input: it must reach the connected model as
    // real bytes, not be transcribed by a side STT provider first. The
    // transcription pre-pass stays for images/other media and as the final
    // honest fallback when no agent runtime can carry the payload.
    const preflightResults = hasAudio
      ? []
      : await Promise.all(
          mediaAttachments
            .slice(0, 3)
            .map((attachment) => this.analyzeInlineMediaAttachment(sessionId, attachment, message)),
        );
    const successful = preflightResults.filter((result) => result.ok);

    if (successful.length > 0) {
      this.deps.realtime.recordAssistantMessage(
        sessionId,
        this.renderMediaUnderstandingReply(message, mediaAttachments, preflightResults),
        null,
        'media-understanding',
      );
      return true;
    }

    const handledByAgentGateway = await this.maybeHandleDirectAgentConversation({
      sessionId,
      message: prompt,
      requestedTools: hasAudio ? [] : ['media.understand'],
      responseDecision: null,
      composerPayload: {
        mentions: payload.mentions,
        attachments: payload.attachments,
        selectedSkills: payload.selectedSkills,
        voice: payload.voice,
        originalMessage: message,
        mediaConversation: true,
        inlineData: buildInlineDataFromAttachments(mediaAttachments),
      },
      resourceImpact: null,
      userVisibleText: message,
      kind: hasAudio ? 'media-native-audio' : 'media-understanding',
    });
    if (handledByAgentGateway) {
      return true;
    }

    const handledByGateway = await this.maybeHandleUnifiedGatewayIngress(
      sessionId,
      prompt,
      null,
      {
        mentions: payload.mentions,
        attachments: payload.attachments,
        selectedSkills: payload.selectedSkills,
        voice: payload.voice,
        originalMessage: message,
        mediaConversation: true,
        inlineData: buildInlineDataFromAttachments(mediaAttachments),
      },
      {
        userVisibleText: message,
        kind: hasAudio ? 'media-native-audio' : 'media-understanding',
      },
    );
    if (handledByGateway) {
      return true;
    }

    const fallbackResults = preflightResults.length > 0
      ? preflightResults
      : await Promise.all(
          mediaAttachments
            .slice(0, 3)
            .map((attachment) => this.analyzeInlineMediaAttachment(sessionId, attachment, message)),
        );
    this.deps.realtime.recordAssistantMessage(
      sessionId,
      this.renderMediaUnderstandingReply(message, mediaAttachments, fallbackResults),
      null,
      'media-understanding',
    );
    return true;
  }

  private isAudioAttachment(attachment: WebComposerAttachment): boolean {
    return String(attachment.media?.kind || '').toLowerCase() === 'audio'
      || /^audio\//i.test(String(attachment.media?.mimeType || attachment.type || ''));
  }

  private async analyzeInlineMediaAttachment(sessionId: string, attachment: WebComposerAttachment, message: string) {
    return this.mediaSupport.analyzeInlineMediaAttachment(sessionId, attachment, message);
  }

  private renderMediaUnderstandingReply(
    message: string,
    attachments: WebComposerAttachment[],
    results: Array<{
      ok: boolean;
      name: string;
      type: string;
      summary: string;
      text: string | null;
      error: string | null;
    }>,
  ): string {
    return this.mediaSupport.renderMediaUnderstandingReply(message, attachments, results);
  }

  private buildMediaAttachmentPrompt(message: string, attachments: WebComposerAttachment[]): string {
    return this.mediaSupport.buildMediaAttachmentPrompt(message, attachments);
  }

  private getReadyMediaAttachments(attachments: WebComposerAttachment[]): WebComposerAttachment[] {
    return this.mediaSupport.getReadyMediaAttachments(attachments);
  }

  private isExplicitAttachmentDeliverableRequest(message: string): boolean {
    return this.mediaSupport.isExplicitAttachmentDeliverableRequest(message);
  }

  private buildAttachmentConversationPrompt(
    message: string,
    attachments: Array<{ name: string; type: string; size: number; text?: string | null; truncated?: boolean }>,
  ): string {
    return this.mediaSupport.buildAttachmentConversationPrompt(message, attachments);
  }

  private buildLocalAttachmentConversationReply(
    message: string,
    attachments: Array<{ name: string; type: string; size: number; text?: string | null; truncated?: boolean }>,
  ): string {
    return this.mediaSupport.buildLocalAttachmentConversationReply(message, attachments);
  }

  private profileTextAttachments(
    attachments: Array<{ name: string; type: string; size: number; text?: string | null; truncated?: boolean }>,
  ): AttachmentTextProfile[] {
    return this.mediaSupport.profileTextAttachments(attachments);
  }

  private maybeHandleUnsupportedAttachmentPayload(
    sessionId: string,
    payload: { attachments?: WebComposerAttachment[] },
  ): boolean {
    return this.mediaSupport.maybeHandleUnsupportedAttachmentPayload(sessionId, payload);
  }

  private async planResourceImpact(message: string): Promise<TaskResourceImpact | null> {
    if (!this.deps.taskResourcePlanner) {
      return null;
    }

    let timeoutHandle: NodeJS.Timeout | null = null;
    try {
      const result = await Promise.race<TaskResourceImpact | null>([
        this.deps.taskResourcePlanner.planChatTask(message, {
          preferCachedWithinMs: 15_000,
          requestedBy: this.deps.runtime.webUserId,
        }),
        new Promise<null>((resolve) => {
          timeoutHandle = setTimeout(() => resolve(null), 750);
          timeoutHandle.unref?.();
        }),
      ]);
      return result;
    } catch (error: unknown) {
      logger.warn('[Web App Conversation] cache operation failed', error);
      return null;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  private async decideResponse(input: {
    message: string;
    mentions: NormalizedComposerPayload['mentions'];
    attachments?: NormalizedComposerPayload['attachments'];
    selectedSkills?: NormalizedComposerPayload['selectedSkills'];
    resourceImpact: TaskResourceImpact | null;
  }): Promise<ZavorthResponseDecision> {
    return this.surfaceOperationalIntentService.decideResponse({
      surface: 'web',
      text: input.message,
      explicitExecution: this.composerContext.hasCommandMention(input.mentions),
      hasContextualMentions: this.composerContext.hasContextualMentions(input.mentions),
      hasAttachments: Array.isArray(input.attachments) && input.attachments.length > 0,
      capabilityIds: Array.isArray(input.selectedSkills)
        ? input.selectedSkills.map((skill) => String(skill.id || '').trim()).filter(Boolean)
        : [],
      resourceImpact: input.resourceImpact,
    });
  }

  private async maybeHandleUniversalAgentRuntime(input: {
    sessionId: string;
    message: string;
    mentions: NormalizedComposerPayload['mentions'];
    composerPayload: RuntimeRecord;
    resourceImpact: TaskResourceImpact | null;
    requestedTools: string[];
    responseDecision: ZavorthResponseDecision;
    executionEngineDecision?: ExecutionEngineDecision | null;
  }): Promise<UniversalAgentRunResult | null> {
    const agentGateway = this.deps.agentGateway || null;
    const text = String(input.message || '').trim();
    if (!agentGateway || !text || text.startsWith('/')) {
      return null;
    }

    const requestedTools = input.requestedTools;
    const executor: UniversalAgentExecutor = async ({ run }: UniversalAgentExecutorInput) => {
      const executionMessage = this.composerContext.buildExecutionText(text, input.mentions);
      const task = await this.deps.getGatewaySessionTools().sendToSession({
        userId: this.deps.runtime.webUserId,
        platform: 'web',
        chatId: this.deps.realtime.getChatId(input.sessionId),
        sessionId: input.sessionId,
        sourceUserId: input.sessionId,
        text: executionMessage,
        ctx: this.createWebContext(input.sessionId),
        mentions: input.mentions,
        composerPayload: input.composerPayload,
      });

      return {
        status: task.taskId ? 'running' : 'completed',
        summary: task.taskId ? 'Request forwarded by the universal engine for supervised execution.'
          : 'request processed by the universal engine.',
        replyText: task.taskId ? 'Received. I forwarded it for supervised execution and will show the result here.'
          : 'Received. The universal engine processed the request.',
        events: [
          {
            kind: 'tool',
            title: 'Despacho supervised',
            detail: task.taskId ? `Task ${task.taskId} criada a partir do run ${run.id}.`
              : 'Execution did not return a traceable task.',
            status: 'done',
            metadata: {
              taskId: task.taskId || null,
              effortControl: input.composerPayload?.effortControl || null,
              workflowIntent: input.composerPayload?.workflowIntent || null,
              dynamicWorkflow: input.composerPayload?.dynamicWorkflow || null,
            },
          },
        ],
        metadata: {
          taskId: task.taskId || null,
          responseDecision: input.responseDecision,
          executionEngineDecision: input.executionEngineDecision || null,
          effortControl: input.composerPayload?.effortControl || null,
          workflowIntent: input.composerPayload?.workflowIntent || null,
          dynamicWorkflow: input.composerPayload?.dynamicWorkflow || null,
        },
      };
    };

    const result = await agentGateway.handle(
      {
        userId: this.deps.runtime.webUserId,
        channel: 'web',
        sessionId: input.sessionId,
        text,
        workspace: resourceWorkspace(input.resourceImpact),
        requestedTools,
        inlineData: extractInlineDataFromComposerPayload(input.composerPayload),
        modelProfile: {
          providerLabel: this.resolveCurrentProviderLabel(),
          modelLabel: this.resolveCurrentModelLabel(),
          routingPolicy: 'gateway',
          supportsTools: true,
        },
        metadata: {
          transport: 'web',
          sessionId: input.sessionId,
          resourceImpact: input.resourceImpact,
          responseDecision: input.responseDecision,
          artifactPolicy: input.responseDecision.artifactPolicy,
          composerPayload: input.composerPayload,
          effortControl: input.composerPayload?.effortControl || null,
          workflowIntent: input.composerPayload?.workflowIntent || null,
          dynamicWorkflow: input.composerPayload?.dynamicWorkflow || null,
          providerName: input.composerPayload?.providerName || null,
          modelName: input.composerPayload?.modelName || null,
          webSearchEnabled: input.composerPayload?.webSearchEnabled ?? null,
          allowProviderFallback: input.composerPayload?.allowProviderFallback !== false,
        },
      },
      {
        executor,
      },
    );

    if (!result) {
      return null;
    }

    const primaryReply = result.replies?.[0]?.text;
    if (primaryReply) {
      const approval = result.run.approvals.find((entry: { status: string }) => entry.status === 'pending') || null;
      const rendered = this.responseRenderer.render({
        text: primaryReply,
        channel: 'web',
        audience: 'normal-user',
        run: result.run,
        approvalId: approval?.id || null,
        approvalStatus: approval?.status || null,
      }).text;
      await this.deliverWebOutput(input.sessionId, rendered, 'universal-agent-runtime', text);
    }
    return result;
  }

  private async maybeHandleDirectAgentConversation(input: {
    sessionId: string;
    message: string;
    requestedTools: string[];
    responseDecision: ZavorthResponseDecision | null;
    composerPayload?: RuntimeRecord | null;
    resourceImpact: TaskResourceImpact | null;
    userVisibleText?: string;
    kind?: string;
    executionEngineDecision?: ExecutionEngineDecision | null;
  }): Promise<UniversalAgentRunResult | null> {
    const agentGateway = this.deps.agentGateway || null;
    const text = String(input.message || '').trim();
    if (!agentGateway || !text || text.startsWith('/')) {
      return null;
    }

    const result = await agentGateway.handle({
      userId: this.deps.runtime.webUserId,
      channel: 'web',
      sessionId: input.sessionId,
      text,
      workspace: resourceWorkspace(input.resourceImpact),
      requestedTools: input.requestedTools,
      inlineData: extractInlineDataFromComposerPayload(input.composerPayload),
      modelProfile: {
        providerLabel: this.resolveCurrentProviderLabel(),
        modelLabel: this.resolveCurrentModelLabel(),
        routingPolicy: 'gateway',
        supportsTools: true,
      },
      metadata: {
        transport: 'web',
        sessionId: input.sessionId,
        resourceImpact: input.resourceImpact,
        responseDecision: input.responseDecision,
        artifactPolicy: input.responseDecision?.artifactPolicy || null,
        composerPayload: input.composerPayload || null,
        effortControl: input.composerPayload?.effortControl || null,
        workflowIntent: input.composerPayload?.workflowIntent || null,
        dynamicWorkflow: input.composerPayload?.dynamicWorkflow || null,
        providerName: input.composerPayload?.providerName || null,
        modelName: input.composerPayload?.modelName || null,
        webSearchEnabled: input.composerPayload?.webSearchEnabled ?? null,
        allowProviderFallback: input.composerPayload?.allowProviderFallback !== false,
        executionEngineDecision: input.executionEngineDecision || null,
        unifiedGatewayAvailable: Boolean(this.resolveUnifiedGateway()),
        unifiedGatewayBypassed: Boolean(this.resolveUnifiedGateway()),
      },
    });
    if (!result) {
      return null;
    }

    const primaryReply = result.replies?.[0]?.text;
    if (primaryReply) {
      const rendered = this.responseRenderer.render({
        text: primaryReply,
        channel: 'web',
        audience: 'normal-user',
        run: result.run,
        includeTechnicalFooter: false,
      }).text;
      await this.deliverWebOutput(
        input.sessionId,
        rendered,
        input.kind || 'universal-agent-runtime',
        input.userVisibleText || text,
      );
    }
    return result;
  }

  private extractTaskIdFromUniversalRun(result: UniversalAgentRunResult): string | null {
    const metadataTaskId = String(result.run.metadata?.taskId || '').trim();
    if (metadataTaskId) {
      return metadataTaskId;
    }
    for (const event of result.run.events) {
      const taskId = String(event.metadata?.taskId || '').trim();
      if (taskId) {
        return taskId;
      }
    }
    return null;
  }

  private resolveCurrentProviderLabel(): string {
    const runtimeProvider = String(
      runtimeField(this.deps.runtime, 'providerLabel') || runtimeField(this.deps.runtime, 'provider') || '',
    ).trim();
    if (runtimeProvider) {
      return runtimeProvider;
    }

    const normalized = normalizeProviderName(config.llmProvider || '');
    if (normalized === 'aigateway') return 'Zavorth Gateway';
    if (normalized === 'puter') return 'Qwen';
    if (normalized === 'opencode') return 'OpenCode';
    const knownLabel = (PROVIDER_LABELS as Record<string, string>)[normalized];
    if (knownLabel) return knownLabel;
    return String(config.llmProvider || '').trim() || 'Provider not provided';
  }

  private resolveCurrentModelLabel(): string {
    const runtimeModel = String(
      runtimeField(this.deps.runtime, 'modelLabel') || runtimeField(this.deps.runtime, 'model') || '',
    ).trim();
    if (runtimeModel) {
      return runtimeModel;
    }

    switch (normalizeProviderName(config.llmProvider || '')) {
      case 'aigateway':
        return config.AIGatewayModel || 'current model not provided';
      case PROVIDER_IDS.gemini:
        return String(process.env.GEMINI_MODEL || '') || 'current model not provided';
      case 'deepseek':
        return config.deepseekModel || 'current model not provided';
      case PROVIDER_IDS.openai:
        return config.openaiModel || 'current model not provided';
      case 'minimax':
        return config.minimaxModel || 'current model not provided';
      case 'openrouter':
        return config.openRouterModel || 'current model not provided';
      case 'qwen':
      case 'puter':
        return config.qwenModel || 'current model not provided';
      case 'opencode':
        return config.openCodeModel || 'current model not provided';
      default:
        return (
          String(
            process.env.ZAVORTH_MODEL_ID
              || process.env.ZAVORTH_DEFAULT_MODEL
              || process.env.LLM_MODEL
              || '',
          ).trim() || 'current model not provided'
        );
    }
  }

  private getComposerActions(): ComposerActionService {
    if (!this.composerActions) {
      this.composerActions = new ComposerActionService({
        taskManager: this.deps.runtime.taskManager as unknown as ComposerActionOptions['taskManager'],
        permissionController: this.deps.runtime
          .permissionController as unknown as ComposerActionOptions['permissionController'],
        workflowController: this.deps.runtime
          .workflowController as unknown as ComposerActionOptions['workflowController'],
        realtime: this.deps.realtime,
      });
    }

    return this.composerActions;
  }

  private async maybeHandleSharedSurface(
    sessionId: string,
    message: string,
    preferredLocale?: string | null,
  ): Promise<boolean> {
    const surfaceApi = createInternalSurfaceCommandApi(this.deps.getSharedSurfaceCommandService?.() || null);
    if (!surfaceApi) {
      return false;
    }

    const ctx: IMessageContext = {
      platform: 'web',
      userId: this.deps.runtime.webUserId,
      chatId: this.deps.realtime.getChatId(sessionId),
      isGroup: false,
      rawText: message,
      channelId: sessionId,
      threadId: sessionId,
      transport: message.trim().startsWith('/') ? 'slash_command' : 'text',
      locale: preferredLocale || null,
      composerPayload: null,
      reply: async (text: string) => {
        await this.deliverWebOutput(sessionId, text, 'shared-surface', message);
      },
      editMessage: async (_messageId: string, text: string) => {
        this.deps.realtime.recordAssistantMessage(
          sessionId,
          String(text || '').trim() || '(empty message)',
          null,
          'shared-surface-edit',
        );
      },
    };

    const result = await surfaceApi.handleCommand({
      context: ctx,
      request: {
        surface: 'web',
        requestedBy: this.deps.runtime.webUserId,
        chatId: this.deps.realtime.getChatId(sessionId),
        threadId: sessionId,
        correlation: {
          sessionId,
        },
        metadata: {
          sessionId,
          transport: ctx.transport,
        },
      },
    });
    if (result.status === 'not_handled') {
      return false;
    }
    if (!result.ok && result.messages.length === 0 && result.summary) {
      this.deps.realtime.recordAssistantMessage(sessionId, result.summary, null, 'shared-surface-error');
    }
    return true;
  }

  private async maybeHandleUnifiedGatewayIngress(
    sessionId: string,
    message: string,
    responseDecision?: ZavorthResponseDecision | null,
    composerPayload?: RuntimeRecord | null,
    options: { userVisibleText?: string; kind?: string } = {},
  ): Promise<boolean> {
    const unifiedGateway = this.deps.agentGateway ? null : this.resolveUnifiedGateway();
    const text = String(message || '').trim();
    if (!unifiedGateway || !text || text.startsWith('/')) {
      return false;
    }
    const inlineData = extractInlineDataFromComposerPayload(composerPayload);

    await unifiedGateway.handleEvent({
      surface: 'web',
      chatId: this.deps.realtime.getChatId(sessionId),
      userId: this.deps.runtime.webUserId,
      text,
      isGroup: false,
      inlineData,
      reply: async (replyText: string) => {
        await this.deliverWebOutput(
          sessionId,
          replyText,
          options.kind || 'unified-gateway',
          options.userVisibleText || text,
        );
      },
      metadata: {
        phase: 'unified-conversation-fallback-v1',
        transport: 'text',
        sessionId,
        channelId: sessionId,
        threadId: sessionId,
        isVoiceInput: inlineData.some((entry) => /^audio\//i.test(entry.mimeType)),
        responseDecision: responseDecision || null,
        composerPayload: composerPayload || null,
      },
    });
    return true;
  }

  private resolveUnifiedGateway(): SharedSurfaceRuntime['unifiedGateway'] {
    return this.deps.runtime.unifiedGateway || null;
  }

  private recordModeEscalationMessage(sessionId: string, evaluation: ModeEscalationEvaluation): void {
    if (!evaluation.request) {
      return;
    }
    const request = evaluation.request;
    // Surface-agnostic card text (web has no native TG keyboard; still lists actions).
    let body: string;
    try {
      const { buildModeEscalationPendingCard } =
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        require('./ModeEscalationPresentation.js') as typeof import('./ModeEscalationPresentation.js');
      const card = buildModeEscalationPendingCard({
        request: request as never,
        channel: 'web',
      });
      body = card.text;
      const actions = card.surfaceResponse?.actions || [];
      if (actions.length) {
        body = [body, '', 'Actions:', ...actions.map((a) => `• ${a.label}${a.command ? `  (${a.command})` : ''}`)].join(
          '\n',
        );
      }
    } catch {
      const reasons = request.reasons.slice(0, 3).map((entry) => `- ${entry}`);
      body = [
        `To continue, I need to elevate mode ${request.effectiveMode.id} → ${request.requiredMode.id}.`,
        '',
        request.summary,
        '',
        ...reasons,
        '',
        `Suggested scope: ${request.recommendedScope}.`,
        `Light fallback: ${request.fallback}`,
        'Quick approve: /mode approve  [once|session|host]  ·  or  /mode approve 1',
        'Reject: /mode reject  ·  or  /mode reject 1',
      ]
        .filter(Boolean)
        .join('\n');
    }
    this.deps.realtime.recordAssistantMessage(sessionId, body, null, 'mode-escalation');
  }

  private async deliverWebOutput(sessionId: string, text: string, kind: string, rawInput: string): Promise<void> {
    const outputStage = this.deps.runtime.outputStage || null;
    if (!outputStage) {
      this.deps.realtime.recordAssistantMessage(sessionId, String(text || '').trim() || '(empty message)', null, kind);
      return;
    }

    await outputStage.deliver({
      surface: 'web',
      text,
      rawInput,
      requestedBy: this.deps.runtime.webUserId,
      sessionId,
      sink: {
        sendText: async (nextText: string) => {
          this.deps.realtime.recordAssistantMessage(
            sessionId,
            String(nextText || '').trim() || '(empty message)',
            null,
            kind,
          );
        },
      },
    });
  }
}

function asRuntimeRecord(value: unknown): RuntimeRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RuntimeRecord) : null;
}

function runtimeField(value: unknown, key: string): unknown {
  return asRuntimeRecord(value)?.[key];
}

function resourceWorkspace(resourceImpact: TaskResourceImpact | null): string | null {
  const workspace = String(asRuntimeRecord(resourceImpact)?.workspace || '').trim();
  return workspace || null;
}

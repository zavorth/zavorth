import { v4 as uuidv4 } from 'uuid';
import { resolveCanonicalActorUserId } from '../../identity/CanonicalActorResolver.js';
import { ChannelSessionQueueService } from './ChannelSessionQueueService.js';
import {
  createSurfaceResponse,
  type SurfaceResponse,
  type SurfaceRenderTarget,
} from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { renderSurfaceResponseForTarget } from '../../domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import type { IChannelGatewayAdapter } from './ChannelGatewayAdapterContract.js';
import type {
  CentralChannelRuntimeContract,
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

export interface CentralAgentOrchestratorPort {
  processMessage(context: {
    sessionId: string;
    channelId: string;
    userId: string;
    text: string;
    attachments?: readonly { mimeType: string; data: string; fileName?: string | null }[];
    metadata?: Readonly<Record<string, unknown>>;
  }): Promise<{
    text: string;
    actions?: string[];
    requiresConfirmation?: boolean;
    surfaceResponse?: SurfaceResponse | null;
  }>;
}

export interface CentralDecisionSpinePort {
  resolveApproval(intent: CanonicalApprovalIntent): Promise<{ approved: boolean; reason: string }>;
}

export interface CentralChannelRuntimeOptions {
  readonly orchestrator?: CentralAgentOrchestratorPort | null;
  readonly decisionSpine?: CentralDecisionSpinePort | null;
  readonly queueService?: ChannelSessionQueueService;
}

export class CentralChannelRuntimeService implements CentralChannelRuntimeContract {
  private readonly queue: ChannelSessionQueueService;
  private readonly channelAdapters = new Map<string, IChannelGatewayAdapter>();
  private orchestrator: CentralAgentOrchestratorPort | null;
  private decisionSpine: CentralDecisionSpinePort | null;

  constructor(options: CentralChannelRuntimeOptions = {}) {
    this.queue = options.queueService || new ChannelSessionQueueService();
    this.orchestrator = options.orchestrator || null;
    this.decisionSpine = options.decisionSpine || null;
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
    const actor = await this.resolveActor(event);
    const sessionId = this.buildSessionKey(event.channelId, event.chatId, event.threadId);

    const session: ChannelSessionContext = {
      sessionId,
      channelId: event.channelId,
      connectionId: event.connectionId ?? null,
      actor,
      chatId: event.chatId,
      threadId: event.threadId ?? null,
    };

    return this.queue.enqueue(sessionId, async () => {
      const trimmedText = String(event.message.text || '').trim();

      if (trimmedText.length === 0 && (!event.message.attachments || event.message.attachments.length === 0)) {
        return {
          handled: false,
          status: 'skipped',
          error: 'Empty canonical message content.',
        };
      }

      try {
        const agentResponse = await this.dispatchToAgent(session, event.message);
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
  ): Promise<CanonicalAgentResponse> {
    if (!this.orchestrator) {
      return {
        responseId: uuidv4(),
        text: 'Zavorth Central Runtime received your message, but no central orchestrator is currently attached.',
        requiresConfirmation: false,
      };
    }

    const outcome = await this.orchestrator.processMessage({
      sessionId: session.sessionId,
      channelId: session.channelId,
      userId: session.actor.actorId,
      text: message.text,
      attachments: message.attachments,
    });

    const responseId = uuidv4();
    const surfaceResponse = this.buildSurfaceResponseFromOutcome(responseId, outcome);
    const renderTarget = this.mapChannelToRenderTarget(session.channelId);
    const rendered = renderSurfaceResponseForTarget(renderTarget, surfaceResponse);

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
    return {
      ok: true,
      messageId: response.responseId,
      channelId: session.channelId,
      status: 'delivered',
      timestamp,
    };
  }

  public async resolveActor(event: CanonicalChannelEvent): Promise<CanonicalActorIdentity> {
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

    if (this.decisionSpine) {
      const decision = await this.decisionSpine.resolveApproval(intent);
      return {
        approved: decision.approved,
        reason: decision.reason,
        resolvedAt: timestamp,
      };
    }

    if (!intent.requiresApproval) {
      return {
        approved: true,
        reason: 'Approval not required by policy.',
        resolvedAt: timestamp,
      };
    }

    return {
      approved: false,
      reason: 'Approval required: no decision spine attached.',
      resolvedAt: timestamp,
    };
  }

  private buildSessionKey(channelId: string, chatId: string, threadId?: string | null): string {
    const normalizedChannel = String(channelId || '').trim().toLowerCase();
    const normalizedChat = String(chatId || '').trim();
    const normalizedThread = threadId ? String(threadId).trim() : null;

    return normalizedThread
      ? `${normalizedChannel}:${normalizedChat}:${normalizedThread}`
      : `${normalizedChannel}:${normalizedChat}`;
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
}

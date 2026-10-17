import type { IChannelGatewayAdapter } from './ChannelGatewayAdapterContract.js';
import type {
  SurfaceResponse,
  SurfaceRenderedResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';

export interface CanonicalChannelMediaAttachment {
  readonly mimeType: string;
  readonly data: string;
  readonly fileName?: string | null;
  readonly path?: string;
}

export interface CanonicalChannelMessage {
  readonly text: string;
  readonly commandType?: string | null;
  readonly commandArgs?: string | null;
  readonly attachments?: readonly CanonicalChannelMediaAttachment[];
}

export interface CanonicalActorIdentity {
  readonly actorId: string;
  readonly channelUserId: string;
  readonly surface: string;
  readonly roles: readonly string[];
  readonly tenantId?: string | null;
}

export interface CanonicalChannelEvent {
  readonly eventId: string;
  readonly channelId: string;
  readonly profileId?: string | null;
  readonly connectionId?: string | null;
  readonly surface: string;
  readonly chatId: string;
  readonly threadId?: string | null;
  readonly sessionAffinity?: string | null;
  readonly actor: CanonicalActorIdentity;
  readonly message: CanonicalChannelMessage;
  readonly timestamp: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface CanonicalApprovalIntent {
  readonly intentId: string;
  readonly profileId?: string | null;
  readonly actionName: string;
  readonly summary: string;
  readonly requestedBy: CanonicalActorIdentity;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly riskLevel: number;
  readonly requiresApproval: boolean;
}

export interface ApprovalResolutionResult {
  readonly approved: boolean;
  readonly reason: string;
  readonly resolvedBy?: string | null;
  readonly resolvedAt: string;
}

import type {
  SessionInteractionMode,
  SessionLineageMeta,
} from '../../../../contracts/core/AcpSessionContract.js';
export {
  type SessionInteractionMode,
  type SessionLineageMeta,
  redactStructuredAuth,
  redactAuthString,
} from '../../../../contracts/core/AcpSessionContract.js';

export interface ChannelSessionContext {
  readonly sessionId: string;
  readonly channelId: string;
  readonly profileId?: string | null;
  readonly connectionId?: string | null;
  readonly actor: CanonicalActorIdentity;
  readonly chatId: string;
  readonly threadId?: string | null;
  readonly sessionAffinity?: string | null;
  readonly interactionMode?: SessionInteractionMode;
  readonly lineage?: SessionLineageMeta | null;
}

export interface CanonicalAgentResponse {
  readonly responseId: string;
  readonly text: string;
  readonly attachments?: readonly CanonicalChannelMediaAttachment[];
  readonly actions?: readonly string[];
  readonly requiresConfirmation: boolean;
  readonly traceId?: string | null;
  readonly surfaceResponse?: SurfaceResponse | null;
  readonly rendered?: SurfaceRenderedResponse | null;
}

export type CanonicalChannelResponse = CanonicalAgentResponse;

export interface ChannelDeliveryReceipt {
  readonly ok: boolean;
  readonly messageId?: string | null;
  readonly channelId: string;
  readonly status: 'delivered' | 'queued' | 'failed' | 'not_handled' | 'pending';
  readonly error?: string | null;
  readonly reason?: string | null;
  readonly transport?: string | null;
  readonly confirmedDelivery?: boolean;
  readonly timestamp: string;
}

export interface CentralChannelDeliveryInput {
  readonly channelId: string;
  readonly profileId?: string | null;
  readonly target?: string | null;
  readonly message: string;
  readonly attachments?: readonly CanonicalChannelMediaAttachment[];
  readonly threadId?: string | null;
  readonly replyTo?: string | null;
  readonly reaction?: string | null;
  readonly mentions?: readonly string[];
  readonly voiceReply?: boolean;
  readonly voiceOptions?: {
    readonly voiceId?: string;
    readonly preferredLanguageCode?: string;
    readonly ptt?: boolean;
  };
}

export interface CanonicalEventDispatchResult {
  readonly handled: boolean;
  readonly status: 'success' | 'queued' | 'skipped' | 'error';
  readonly receipt?: ChannelDeliveryReceipt | null;
  readonly response?: CanonicalAgentResponse | null;
  readonly error?: string | null;
}

/**
 * Unified central channel runtime contract.
 * Serves as the single source of truth for session orchestration, canonical dispatch,
 * actor resolution, and approval management across all supported communication channels.
 */
export interface CentralChannelRuntimeContract {
  receiveCanonicalEvent(event: CanonicalChannelEvent): Promise<CanonicalEventDispatchResult>;
  dispatchToAgent(session: ChannelSessionContext, message: CanonicalChannelMessage, locale?: string | null): Promise<CanonicalAgentResponse>;
  sendReply(session: ChannelSessionContext, response: CanonicalChannelResponse): Promise<ChannelDeliveryReceipt>;
  deliverOutbound?(input: CentralChannelDeliveryInput): Promise<ChannelDeliveryReceipt>;
  resolveActor(event: CanonicalChannelEvent): Promise<CanonicalActorIdentity>;
  resolveApproval(intent: CanonicalApprovalIntent): Promise<ApprovalResolutionResult>;

  registerChannelAdapter?(adapter: IChannelGatewayAdapter): void;
  getChannelAdapter?(platform: string): IChannelGatewayAdapter | null;
  listChannelAdapters?(): IChannelGatewayAdapter[];
  getPendingApprovals?(profileId?: string): readonly CanonicalApprovalIntent[];
  resolvePendingApproval?(
    intentId: string,
    decision: { approved: boolean; resolvedBy?: string | null; reason?: string | null },
    profileId?: string,
  ): Promise<ApprovalResolutionResult | null>;
  recoverSyncOnBoot?(): Promise<{ recoveredCount: number; deduplicatedCount: number }>;
}


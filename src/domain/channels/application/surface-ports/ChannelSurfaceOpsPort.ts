/**
 * Channel Surface Ops Port.
 *
 * Structural port owned by the channels domain: it declares exactly the
 * surface operations the channel transports, capability gates and plugin
 * factories call today (projection, pending approval index, task lifecycle
 * anchors, reaction ports, semantic interaction parsing, the operator
 * decision spine factory, the approval card engine, the shared callback
 * command policy, messaging permission consumption, and the surface profile
 * registry), with shared vocabulary imported from src/contracts only.
 *
 * The channels domain never imports the surface domain to satisfy this port:
 * an adapter registered in ChannelSurfaceOpsRegistry provides the runtime
 * binding (composition root wires the default adapter before the first reply).
 *
 * Strictly typed (Zero any) and English-First.
 */

import type { AgentPermissionChoice } from '../../../../contracts/permission/AgentPermissionContract.js';
import type { PermissionRequest } from '../../../../contracts/core/PermissionRequest.js';
import type { PermissionScope } from '../../../../contracts/core/PermissionRequest.js';
import type {
  RegisterSurfaceProfileInput,
  SurfaceAffordanceId,
  SurfaceAffordanceLimit,
  SurfaceProfile,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type {
  SurfaceRenderedResponse,
  SurfaceRenderOptions,
  SurfaceRenderTarget,
  SurfaceResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import type { HeadlessPermissionDecisionService, TaskDecisionEngine } from '../../../../contracts/runtime/ApprovalsRuntimePort.js';
import type { PostApprovalEffectResult } from '../../../../contracts/runtime/ApprovalsRuntimePort.js';
import type { SmartDecisionAdvisor, SurfaceDecisionSpine } from '../../../../contracts/runtime/DecisionSpineRuntimePort.js';

/** Channel-side mirror of the surface projector output contract. */
export type ChannelSurfaceProjectorOutput = {
  contractVersion: 'surface-projector/v1';
  channel: string;
  text: string;
  replyOptions: Record<string, unknown> | null;
  rendered: SurfaceRenderedResponse;
  usedNativeButtons: boolean;
  profileId?: string | null;
};

/** Channel-side mirror of the projection explain result. */
export type ChannelSurfaceProjectionExplainResult = {
  version: 'surface-projection-obs/v1';
  channel: string;
  profileId: string | null;
  preset: string | null;
  usedNativeButtons: boolean;
  hasReplyOptions: boolean;
  actionsAvailable?: number;
  actionsUsed?: number;
  actionsDegraded?: number;
  reasons: string[];
  affordances: {
    inline_buttons: boolean;
    select_menu: boolean;
    slash_commands: boolean;
    reactions: boolean;
    voice_reply: boolean;
  };
  projectionModes: string[];
  recommendation: string | null;
};

/** Channel-side mirror of the projection telemetry event. */
export type ChannelSurfaceTelemetryEvent = {
  at: string;
  channel: string;
  profileId?: string | null;
  usedNativeButtons: boolean;
  actionsAvailable?: number;
  actionsUsed?: number;
  actionsDegraded?: number;
  mode?: string | null;
  intent?: string | null;
  responseId?: string | null;
  reasons?: string[];
};

export type ChannelRecordSurfaceTelemetryInput = Omit<ChannelSurfaceTelemetryEvent, 'at'> & {
  at?: string;
};

export type ChannelSurfaceApprovalStatus =
  | 'pending'
  | 'awaiting_feedback'
  | 'steering'
  | 'deferred'
  | 'resolved';

export type ChannelCanonicalOperationPayload = {
  contractVersion: '2026-09-14.canonical-operation-v1';
  tool: string;
  args: Record<string, unknown>;
  risk: string;
  workspaceId: string;
};

export type ChannelRegisterPendingApprovalInput = {
  approvalId: string;
  surface: string;
  chatId: string | number;
  messageId: string | number;
  status?: ChannelSurfaceApprovalStatus;
  idempotencyKey?: string;
  operationHash?: string;
  payload?: ChannelCanonicalOperationPayload;
  hasher?: { sha256(data: string): string };
  highRisk?: boolean;
  numberedOptions?: string[];
  ttlMs?: number;
};

export type ChannelPendingSurfaceApprovalEntry = {
  approvalId: string;
  surface: string;
  chatId: string;
  messageId: string;
  status: ChannelSurfaceApprovalStatus;
  idempotencyKey: string;
  operationHash: string;
  highRisk?: boolean;
  numberedOptions?: string[];
  createdAt: number;
  expiresAt: number;
};

/** Channel-side mirror of the task lifecycle anchor registration. */
export type ChannelTaskAnchorRegistration = {
  taskId: string;
  channelId: string;
  chatId: string;
  anchorMessageId: string;
  highRisk?: boolean;
  requiresConfirmation?: boolean;
};

export type ChannelApplyReactionInput = {
  channel: string;
  chatId: string;
  messageId: string | number;
  emoji: string;
  mode?: 'set' | 'add' | 'remove';
};

export type ChannelApplyReactionResult = {
  success: boolean;
  channel: string;
  chatId: string;
  messageId: string | number;
  emoji: string;
  degraded: boolean;
  reason?: string;
};

/** Reaction port owned by the channel transport; registered through the port. */
export type ChannelSurfaceReactionPort = {
  readonly channel: string;
  applyReaction(input: ChannelApplyReactionInput): Promise<ChannelApplyReactionResult>;
  supports(profile?: SurfaceProfile | null): boolean;
};

export type ChannelEnsureReactionPortInput = {
  channel: string;
  /** Whether the transport can actually deliver reactions right now. */
  canRegister: boolean;
  /** Factory for the channel-owned reaction port; invoked only when registering. */
  createPort: () => ChannelSurfaceReactionPort;
};

/** Channel-side mirror of the semantic interaction event contract. */
export type ChannelSemanticInteractionEvent = {
  version: 'semantic-interaction/v1';
  surface: string;
  kind:
    | 'callback'
    | 'slash'
    | 'command'
    | 'numbered_reply'
    | 'api_choice'
    | 'reaction'
    | 'voice'
    | 'unknown';
  controlId: string | null;
  optionId: string | null;
  approvalId: string | null;
  choice: AgentPermissionChoice | null;
  action:
    | 'approve'
    | 'reject'
    | 'undo'
    | 'in_progress'
    | 'done'
    | 'attention'
    | 'cancelled'
    | 'failed'
    | 'unknown';
  raw: string;
  actorId?: string | null;
  sessionId?: string | null;
  metadata?: Record<string, unknown>;
};

export type ChannelParseSurfaceInteractionInput = {
  surface: string;
  raw: string;
  kindHint?: 'callback' | 'text' | 'api' | 'reaction' | 'voice' | 'auto';
  actorId?: string | null;
  sessionId?: string | null;
  numberedOptions?: string[] | null;
  highRisk?: boolean;
  profile?: SurfaceProfile | null;
  metadata?: Record<string, unknown>;
};

/** Channel-side mirror of the messaging permission text consumption result. */
export type ChannelMessagingPermissionConsumption = {
  taskId: string;
  choice: AgentPermissionChoice;
};

/** Channel-side mirror of the shared-surface callback command decision. */
export type ChannelSharedSurfaceCallbackDecision =
  | {
      allowed: true;
      commandText: string;
      commandType: string;
    }
  | {
      allowed: false;
      reason: string;
    };

export type ChannelSpeechToTextResult = {
  text: string;
  confidence?: number | null;
  language?: string | null;
  provider?: string | null;
};

export type ChannelSpeechToTextAdapter = {
  transcribe(input: {
    audio: Buffer | Uint8Array | string;
    mimeType?: string | null;
    language?: string | null;
    surface?: string | null;
  }): Promise<ChannelSpeechToTextResult>;
};

export type ChannelProcessVoiceReplyInput = {
  surface: string;
  profile?: SurfaceProfile | null;
  transcript?: string | null;
  audio?: Buffer | Uint8Array | string | null;
  mimeType?: string | null;
  language?: string | null;
  stt?: ChannelSpeechToTextAdapter | null;
  actorId?: string | null;
  sessionId?: string | null;
  approvalId?: string | null;
  numberedOptions?: string[] | null;
  metadata?: Record<string, unknown>;
};

export type ChannelProcessVoiceReplyResult =
  | {
      ok: true;
      transcript: string;
      event: ChannelSemanticInteractionEvent;
      stt?: ChannelSpeechToTextResult | null;
    }
  | {
      ok: false;
      error: string;
      code:
        | 'voice_reply_disabled'
        | 'stt_not_configured'
        | 'missing_transcript_and_audio'
        | 'missing_stt_adapter'
        | 'stt_failed'
        | 'empty_transcript';
      event?: ChannelSemanticInteractionEvent | null;
    };

export type ChannelInboundReactionEvent = {
  channelId: string;
  chatId: string;
  messageId: string;
  actorId: string;
  emoji: string;
  event: 'reaction:added' | 'reaction:removed';
  timestamp?: string;
};

export type ChannelInboundReactionResolutionContext = {
  controlId?: string;
  allowedActorIds?: readonly string[];
  sessionId?: string | null;
  targetMessageId?: string | null;
  approvalId?: string | null;
};

export type ChannelInboundReactionResolutionResult = {
  status: 'resolved' | 'denied' | 'unmatched' | 'no_op';
  semanticEvent: ChannelSemanticInteractionEvent | null;
  receipt: {
    version: '2026-06-01.inbound-reaction-receipt-v1';
    receiptId: string;
    timestamp: string;
    channelId: string;
    chatId: string;
    messageId: string;
    actorId: string;
    emoji: string;
    outcome: 'resolved' | 'denied_unauthorized' | 'unmatched' | 'no_op_deduped';
    reason?: string | null;
    actionId?: string | null;
    controlId?: string | null;
  };
};

export type ChannelSurfaceLifecycleOp = {
  version: 'surface-lifecycle/v1';
  kind:
    | 'edit_text'
    | 'clear_controls'
    | 'edit_and_clear_controls'
    | 'ephemeral_notice'
    | 'delete_message';
  text?: string | null;
  surface?: string | null;
  nativePatch?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
};

export type ChannelSurfaceLifecycleContext = {
  surface: string;
  messageId?: string | null;
  chatId?: string | null;
  approvalId?: string | null;
  choice?: string | null;
};

export type ChannelSurfaceLifecycleAdapter = {
  surface: string;
  editMessage?: (
    messageId: string,
    text: string,
    options?: Record<string, unknown>,
  ) => Promise<void>;
  editReplyMarkup?: (messageId: string, markup: unknown) => Promise<void>;
  reply?: (text: string, options?: Record<string, unknown>) => Promise<void>;
  answerCallback?: (text: string) => Promise<void>;
};

/**
 * Structural mirror of the surface decision spine service deps. Same shape as
 * the surface-owned type, but every referenced type lives in an allowed root
 * (contracts or services), so channels can compose a spine without importing
 * the surface domain.
 */
export type ChannelOperatorDecisionSpineDeps = {
  taskApproval: TaskDecisionEngine;
  listPendingTaskApprovalRefs: () => string[];
  headlessPermissions: Pick<HeadlessPermissionDecisionService, 'decide'>;
  listPendingPermissionRefs: () => string[];
  resolveUserRoles: () => Record<string, string[]>;
  hostIdentityStatus: () => { authorized: boolean } | null;
  resolvePermissionReference: (ref: string) => Promise<PermissionRequest>;
  runPostApprovalEffects: (permission: PermissionRequest) => Promise<PostApprovalEffectResult[]>;
  smartAdvisor?: Pick<SmartDecisionAdvisor, 'advise'>;
};

export type ChannelOperatorDecisionSpine = {
  getSpine(): SurfaceDecisionSpine;
};

/** Channel-side mirror of the approval card spec handed to the card engine. */
export type ChannelApprovalCardSpec = {
  subject: string;
  reason: string;
  lines?: Array<
    | { kind: 'key'; key: string; vars?: Record<string, string | number> }
    | { kind: 'raw'; text: string }
  >;
  approval: {
    permissionId: string;
    ordinal?: number | null;
  };
  actions?: Array<{ action: 'approve' | 'reject'; scope?: PermissionScope }>;
  channel?: string | null;
  locale?: string | null;
  metadata?: Record<string, unknown>;
};

export type ChannelApprovalCardPresentation = {
  text: string;
  surfaceResponse: SurfaceResponse;
  usedNativeButtons: boolean;
};

/**
 * Surface operations consumed by channel transports. Registered bindings live
 * in ChannelSurfaceOpsRegistry; the default adapter is wired by the transport
 * bootstrap (and by the resolver fallback for un-bootstrapped contexts).
 */
export interface ChannelSurfaceOpsPort {
  /** Resolve the surface profile for a channel (= resolveSurfaceProfileForChannel). */
  resolveProfileForChannel(channel: string): SurfaceProfile;
  /**
   * The registered profile for a channel, or null when nobody registered one.
   *
   * `resolveProfileForChannel` always answers - it synthesizes a default
   * profile so projection never has to branch on "no profile". A caller that
   * must fail closed when no channel plugin or surface owner declared the
   * channel needs the honest answer instead of that default.
   *
   * Optional on purpose: an adapter that predates this lookup simply does not
   * declare anything, and the caller falls back to the fail-closed answer
   * instead of crediting a synthesized default.
   */
  findRegisteredProfile?(channel: string): SurfaceProfile | null;

  /** Register a custom surface profile in the surface registry (= registerSurfaceProfile). */
  registerProfile(input: RegisterSurfaceProfileInput): SurfaceProfile;

  /** Whether an affordance is enabled on the profile (= isAffordanceEnabled). */
  isAffordanceEnabled(profile: SurfaceProfile, affordanceId: SurfaceAffordanceId): boolean;

  /** Resolve the limits of an affordance state on the profile (= getAffordanceLimits). */
  getAffordanceLimits(
    profile: SurfaceProfile,
    affordanceId: SurfaceAffordanceId,
  ): SurfaceAffordanceLimit | null;

  /** Project a SurfaceResponse through the channel projector (= projectResponseForChannel). */
  projectForChannel(
    channel: string,
    response: SurfaceResponse,
    options?: SurfaceRenderOptions,
    extras?: { profile?: SurfaceProfile | null },
  ): ChannelSurfaceProjectorOutput;

  /** Explain why a projection chose native controls or fallback (= explainSurfaceProjection). */
  explainProjection(input: {
    channel: string;
    profile?: SurfaceProfile | null;
    projectorOutput?: ChannelSurfaceProjectorOutput | null;
  }): ChannelSurfaceProjectionExplainResult;

  /** Record a projection telemetry event (= recordSurfaceProjectionTelemetry). */
  recordProjectionTelemetry(event: ChannelRecordSurfaceTelemetryInput): ChannelSurfaceTelemetryEvent;

  /** Register a pending approval presenter (= registerPendingSurfaceApproval). */
  registerPendingApproval(input: ChannelRegisterPendingApprovalInput): ChannelPendingSurfaceApprovalEntry;

  /** Resolve the pending approval presenter for a chat/message (= resolvePendingSurfaceApproval). */
  resolvePendingApproval(input: {
    surface: string;
    chatId: string | number;
    messageId?: string | number | null;
  }): ChannelPendingSurfaceApprovalEntry | null;

  /** Retire every rendered presenter of an approval (= clearPendingSurfaceApprovalsByApprovalId). */
  clearPendingApprovalsByApprovalId(approvalId: string): number;

  /** Register a task lifecycle anchor message (= TaskLifecycleAffordanceService.registerAnchor). */
  registerTaskLifecycleAnchor(input: ChannelTaskAnchorRegistration): void;

  /**
   * Ensure a reaction port is registered for the channel. Encapsulates the
   * surface affordance registry get/register pair; `createPort` runs only
   * when a registration actually happens.
   */
  ensureReactionPort(input: ChannelEnsureReactionPortInput): boolean;

  /** Apply a reaction through the registered port (= SurfaceAffordancePortRegistry.applyReaction). */
  applyReaction(
    input: ChannelApplyReactionInput,
    profile?: SurfaceProfile | null,
  ): Promise<ChannelApplyReactionResult>;

  /** Normalize a raw interaction into a semantic event (= parseSurfaceInteraction). */
  parseSurfaceInteraction(
    input: ChannelParseSurfaceInteractionInput,
  ): ChannelSemanticInteractionEvent | null;

  /** Map a semantic event to task approval args (= toPermissionApprovalArgs). */
  toPermissionApprovalArgs(
    event: ChannelSemanticInteractionEvent,
  ): { taskId: string; choice: AgentPermissionChoice } | null;

  /** Whether the event is a decidable permission event (= isPermissionDecisionEvent). */
  isPermissionDecisionEvent(event: ChannelSemanticInteractionEvent): boolean;

  /** Whether the event asks for an undo (= isUndoEvent). */
  isUndoEvent(event: ChannelSemanticInteractionEvent): boolean;

  /** Confirm a high-risk reaction reply (= parseReactionConfirmation). */
  parseReactionConfirmation(
    raw: string,
    pending: { approvalId: string; choice: AgentPermissionChoice },
  ): boolean;

  /** Run the voice reply pipeline (= processVoiceReply). */
  processVoiceReply(input: ChannelProcessVoiceReplyInput): Promise<ChannelProcessVoiceReplyResult>;

  /** Register permission reaction actions into the shared action registry. */
  registerPermissionReactionActions(targetMessageId?: string | null): unknown[];

  /** Resolve an inbound reaction through the shared resolution service singleton. */
  resolveInboundReaction(
    event: ChannelInboundReactionEvent,
    context?: ChannelInboundReactionResolutionContext,
  ): ChannelInboundReactionResolutionResult;

  /** Build the post-decision lifecycle ops (= buildPostDecisionLifecycle). */
  buildPostDecisionLifecycle(input: {
    surface: string;
    choice?: string | null;
    approvalId?: string | null;
    allowed?: boolean;
  }): ChannelSurfaceLifecycleOp[];

  /** Apply a lifecycle op through the channel adapter (= applySurfaceLifecycleOp). */
  applySurfaceLifecycleOp(
    adapter: ChannelSurfaceLifecycleAdapter,
    op: ChannelSurfaceLifecycleOp,
    ctx?: ChannelSurfaceLifecycleContext,
  ): Promise<{ applied: boolean; op: ChannelSurfaceLifecycleOp }>;

  /**
   * Compose the operator decision spine bound to channel engines
   * (= new OperatorDecisionSpineService(deps)). The service itself stays in
   * the surface domain; only the composed spine handle crosses the port.
   */
  createOperatorDecisionSpine(deps: ChannelOperatorDecisionSpineDeps): ChannelOperatorDecisionSpine;

  /** Render an approval card through the shared card engine (= ApprovalCardEngine.render). */
  renderApprovalCard(spec: ChannelApprovalCardSpec): Promise<ChannelApprovalCardPresentation>;

  /** Normalize a shared-surface command callback (= normalizeSharedSurfaceCommandCallback). */
  normalizeSharedSurfaceCommandCallback(value: unknown): string | null;

  /** Evaluate a shared-surface command callback against the shared allowlist (= evaluateSharedSurfaceCommandCallback). */
  evaluateSharedSurfaceCommandCallback(value: unknown): ChannelSharedSurfaceCallbackDecision;

  /** Whether an allowed shared-surface callback command is operator-only (= isSharedSurfaceOperationalCallbackCommand). */
  isSharedSurfaceOperationalCallbackCommand(value: unknown): boolean;

  /** Try to consume inbound text as a numbered / slash approval (= tryConsumeMessagingPermissionText). */
  tryConsumeMessagingPermissionText(input: {
    channel: string;
    chatId: string;
    userId?: string | null;
    rawText: string;
  }): ChannelMessagingPermissionConsumption | null;

  /** Render a surface response for a target surface (= renderSurfaceResponseForTarget). */
  renderSurfaceResponseForTarget(
    target: SurfaceRenderTarget,
    response: SurfaceResponse,
    options?: SurfaceRenderOptions,
  ): SurfaceRenderedResponse;

  /** Parse a persona pipeline string into stages with prompts (= parsePipelineChainWithPrompts). */
  parsePipelineChainWithPrompts(input: string, validPersonaIds?: Set<string>): ChannelParsedPipelineStage[] | null;
}

/** Channel-side mirror of a parsed persona pipeline stage. */
export type ChannelParsedPipelineStage = {
  personaId: string;
  stagePrompt: string;
};

/**
 * Channel Surface Ops Adapter (surface bridge).
 *
 * Default binding for the channels-owned ChannelSurfaceOpsPort: delegates
 * 1:1 to the real surface domain implementations, with no new logic and no
 * reordering of side effects. This module lives in the free infrastructure
 * root so the channels domain can reach the port without importing the
 * surface domain; the transport bootstrap registers it before the first
 * reply, and ChannelSurfaceOpsResolver falls back to it when no composition
 * root has run (for example in unit tests).
 *
 * Strictly typed (Zero any) and English-First.
 */

import type {
  RegisterSurfaceProfileInput,
  SurfaceAffordanceId,
  SurfaceAffordanceLimit,
  SurfaceProfile,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type {
  ChannelApplyReactionInput,
  ChannelApplyReactionResult,
  ChannelApprovalCardPresentation,
  ChannelApprovalCardSpec,
  ChannelEnsureReactionPortInput,
  ChannelInboundReactionEvent,
  ChannelInboundReactionResolutionContext,
  ChannelInboundReactionResolutionResult,
  ChannelMessagingPermissionConsumption,
  ChannelOperatorDecisionSpine,
  ChannelOperatorDecisionSpineDeps,
  ChannelParseSurfaceInteractionInput,
  ChannelPendingSurfaceApprovalEntry,
  ChannelProcessVoiceReplyInput,
  ChannelProcessVoiceReplyResult,
  ChannelRecordSurfaceTelemetryInput,
  ChannelRegisterPendingApprovalInput,
  ChannelSemanticInteractionEvent,
  ChannelSharedSurfaceCallbackDecision,
  ChannelSurfaceLifecycleAdapter,
  ChannelSurfaceLifecycleContext,
  ChannelSurfaceLifecycleOp,
  ChannelSurfaceProjectionExplainResult,
  ChannelSurfaceProjectorOutput,
  ChannelSurfaceTelemetryEvent,
  ChannelTaskAnchorRegistration,
  ChannelParsedPipelineStage,
  ChannelSurfaceOpsPort,
} from '../../../../domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import type {
  SurfaceRenderedResponse,
  SurfaceRenderOptions,
  SurfaceRenderTarget,
  SurfaceResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import { ChannelSurfaceOpsRegistry } from '../../../../domain/channels/application/surface-ports/ChannelSurfaceOpsRegistry.js';
export { resolveChannelSurfaceOps } from '../../../../domain/channels/application/surface-ports/ChannelSurfaceOpsResolver.js';
import {
  getAffordanceLimits,
  isAffordanceEnabled,
  registerSurfaceProfile,
  resolveSurfaceProfileForChannel,
  findSurfaceProfileForChannel,
} from '../../../../domain/surface/application/surface-affordance/index.js';
import { SurfaceAffordancePortRegistry } from '../../../../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import { TaskLifecycleAffordanceService } from '../../../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import {
  explainSurfaceProjection,
  recordSurfaceProjectionTelemetry,
} from '../../../../domain/surface/application/surface-projection/SurfaceProjectionObservability.js';
import {
  clearPendingSurfaceApprovalsByApprovalId,
  registerPendingSurfaceApproval,
  resolvePendingSurfaceApproval,
} from '../../../../domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';
import { projectResponseForChannel } from '../../../../domain/surface/application/surface-projection/projectors/SurfaceProjectorRegistry.js';
import {
  isPermissionDecisionEvent,
  isUndoEvent,
  parseSurfaceInteraction,
  toPermissionApprovalArgs,
} from '../../../../domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.js';
import {
  parseReactionConfirmation,
  registerPermissionReactionActions,
} from '../../../../domain/surface/application/surface-projection/interaction/SurfaceReactions.js';
import { processVoiceReply } from '../../../../domain/surface/application/surface-projection/interaction/VoiceReplyPipeline.js';
import { tryConsumeMessagingPermissionText } from '../../../../domain/surface/application/surface-projection/MessagingSurfaceResponseSender.js';
import { renderSurfaceResponseForTarget } from '../../../../domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import { parsePipelineChainWithPrompts } from '../../../../domain/surface/application/surface-projection/interaction/OmniMentionRouter.js';
import { InboundReactionResolutionService } from '../../../../domain/surface/application/surface-projection/interaction/InboundReactionResolutionService.js';
import {
  applySurfaceLifecycleOp,
  buildPostDecisionLifecycle,
} from '../../../../domain/surface/application/surface-projection/lifecycle/SurfaceMessageLifecycle.js';
import { OperatorDecisionSpineService } from '../../../../domain/surface/application/decision-spine/index.js';
import { ApprovalCardEngine } from '../../../../domain/surface/application/approval-card/index.js';
import {
  evaluateSharedSurfaceCommandCallback,
  isSharedSurfaceOperationalCallbackCommand,
  normalizeSharedSurfaceCommandCallback,
} from '../../../../domain/surface/presentation/shared-surface/SharedSurfaceCallbackCommandPolicy.js';

/** Module-level engine mirrors the engine singleton the transports used to construct inline. */
const approvalCardEngine = new ApprovalCardEngine();

export class ChannelSurfaceOpsAdapter implements ChannelSurfaceOpsPort {
  public resolveProfileForChannel(channel: string) {
    return resolveSurfaceProfileForChannel(channel);
  }

  public findProfileForChannel(channel: string): SurfaceProfile | null {
    return findSurfaceProfileForChannel(channel);
  }

  public registerProfile(input: RegisterSurfaceProfileInput): SurfaceProfile {
    return registerSurfaceProfile(input);
  }

  public isAffordanceEnabled(
    profile: SurfaceProfile,
    affordanceId: SurfaceAffordanceId,
  ): boolean {
    return isAffordanceEnabled(profile, affordanceId);
  }

  public getAffordanceLimits(
    profile: SurfaceProfile,
    affordanceId: SurfaceAffordanceId,
  ): SurfaceAffordanceLimit | null {
    return getAffordanceLimits(profile, affordanceId);
  }

  public projectForChannel(
    channel: string,
    response: Parameters<typeof projectResponseForChannel>[1],
    options: Parameters<typeof projectResponseForChannel>[2] = {},
    extras: { profile?: SurfaceProfile | null } = {},
  ): ChannelSurfaceProjectorOutput {
    return projectResponseForChannel(channel, response, options, extras);
  }

  public explainProjection(input: {
    channel: string;
    profile?: SurfaceProfile | null;
    projectorOutput?: ChannelSurfaceProjectorOutput | null;
  }): ChannelSurfaceProjectionExplainResult {
    return explainSurfaceProjection(input);
  }

  public recordProjectionTelemetry(
    event: ChannelRecordSurfaceTelemetryInput,
  ): ChannelSurfaceTelemetryEvent {
    return recordSurfaceProjectionTelemetry(event);
  }

  public registerPendingApproval(
    input: ChannelRegisterPendingApprovalInput,
  ): ChannelPendingSurfaceApprovalEntry {
    return registerPendingSurfaceApproval(input);
  }

  public resolvePendingApproval(input: {
    surface: string;
    chatId: string | number;
    messageId?: string | number | null;
  }): ChannelPendingSurfaceApprovalEntry | null {
    return resolvePendingSurfaceApproval(input);
  }

  public clearPendingApprovalsByApprovalId(approvalId: string): number {
    return clearPendingSurfaceApprovalsByApprovalId(approvalId);
  }

  public registerTaskLifecycleAnchor(input: ChannelTaskAnchorRegistration): void {
    TaskLifecycleAffordanceService.getInstance().registerAnchor(input);
  }

  public ensureReactionPort(input: ChannelEnsureReactionPortInput): boolean {
    const registry = SurfaceAffordancePortRegistry.getInstance();
    if (!registry.getReactionPort(input.channel) && input.canRegister) {
      registry.registerReactionPort(input.createPort());
    }
    return registry.getReactionPort(input.channel) !== null;
  }

  public applyReaction(
    input: ChannelApplyReactionInput,
    profile?: SurfaceProfile | null,
  ): Promise<ChannelApplyReactionResult> {
    return SurfaceAffordancePortRegistry.getInstance().applyReaction(input, profile);
  }

  public parseSurfaceInteraction(
    input: ChannelParseSurfaceInteractionInput,
  ): ChannelSemanticInteractionEvent | null {
    return parseSurfaceInteraction(input);
  }

  public toPermissionApprovalArgs(
    event: ChannelSemanticInteractionEvent,
  ): ReturnType<typeof toPermissionApprovalArgs> {
    return toPermissionApprovalArgs(event);
  }

  public isPermissionDecisionEvent(event: ChannelSemanticInteractionEvent): boolean {
    return isPermissionDecisionEvent(event);
  }

  public isUndoEvent(event: ChannelSemanticInteractionEvent): boolean {
    return isUndoEvent(event);
  }

  public parseReactionConfirmation(
    raw: string,
    pending: Parameters<typeof parseReactionConfirmation>[1],
  ): boolean {
    return parseReactionConfirmation(raw, pending);
  }

  public processVoiceReply(
    input: ChannelProcessVoiceReplyInput,
  ): Promise<ChannelProcessVoiceReplyResult> {
    return processVoiceReply(input);
  }

  public registerPermissionReactionActions(targetMessageId?: string | null): unknown[] {
    return registerPermissionReactionActions(targetMessageId);
  }

  public resolveInboundReaction(
    event: ChannelInboundReactionEvent,
    context?: ChannelInboundReactionResolutionContext,
  ): ChannelInboundReactionResolutionResult {
    return InboundReactionResolutionService.getInstance().resolveInboundReaction(event, context);
  }

  public buildPostDecisionLifecycle(input: {
    surface: string;
    choice?: string | null;
    approvalId?: string | null;
    allowed?: boolean;
  }): ChannelSurfaceLifecycleOp[] {
    return buildPostDecisionLifecycle(input);
  }

  public applySurfaceLifecycleOp(
    adapter: ChannelSurfaceLifecycleAdapter,
    op: ChannelSurfaceLifecycleOp,
    ctx?: ChannelSurfaceLifecycleContext,
  ): Promise<{ applied: boolean; op: ChannelSurfaceLifecycleOp }> {
    return applySurfaceLifecycleOp(adapter, op, ctx);
  }

  public createOperatorDecisionSpine(
    deps: ChannelOperatorDecisionSpineDeps,
  ): ChannelOperatorDecisionSpine {
    return new OperatorDecisionSpineService(deps);
  }

  public renderApprovalCard(
    spec: ChannelApprovalCardSpec,
  ): Promise<ChannelApprovalCardPresentation> {
    return approvalCardEngine.render(spec);
  }

  public normalizeSharedSurfaceCommandCallback(value: unknown): string | null {
    return normalizeSharedSurfaceCommandCallback(value);
  }

  public evaluateSharedSurfaceCommandCallback(
    value: unknown,
  ): ChannelSharedSurfaceCallbackDecision {
    return evaluateSharedSurfaceCommandCallback(value);
  }

  public isSharedSurfaceOperationalCallbackCommand(value: unknown): boolean {
    return isSharedSurfaceOperationalCallbackCommand(value);
  }

  public tryConsumeMessagingPermissionText(input: {
    channel: string;
    chatId: string;
    userId?: string | null;
    rawText: string;
  }): ChannelMessagingPermissionConsumption | null {
    return tryConsumeMessagingPermissionText(input);
  }

  /** Render a surface response for a target surface (= renderSurfaceResponseForTarget). */
  public renderSurfaceResponseForTarget(
    target: SurfaceRenderTarget,
    response: SurfaceResponse,
    options?: SurfaceRenderOptions,
  ): SurfaceRenderedResponse {
    return renderSurfaceResponseForTarget(target, response, options ?? {});
  }

  /** Parse a persona pipeline string into stages with prompts (= parsePipelineChainWithPrompts). */
  public parsePipelineChainWithPrompts(
    input: string,
    validPersonaIds?: Set<string>,
  ): ChannelParsedPipelineStage[] | null {
    return parsePipelineChainWithPrompts(input, validPersonaIds);
  }
}

let defaultOps: ChannelSurfaceOpsAdapter | null = null;

/**
 * Register (once) and return the default surface-bridge binding. Existing
 * registrations are never overwritten: a composition root or a test that
 * bound its own port keeps precedence.
 */
export function registerDefaultChannelSurfaceOps(): ChannelSurfaceOpsPort {
  if (!defaultOps) {
    defaultOps = new ChannelSurfaceOpsAdapter();
  }
  const registry = ChannelSurfaceOpsRegistry.getInstance();
  if (!registry.resolveOrNull()) {
    registry.register(defaultOps);
  }
  return defaultOps;
}

import type { AgentRunExecutionOptions } from './AgentRunService.js';
import { ChannelFormattingService, type ChannelMessagePlatform } from '../../../channels/application/formatting/ChannelFormattingService.js';
import { resolveOutboundCharLimitOverride } from '../../../channels/application/formatting/ChannelMessageLimitDirectory.js';
import { ChannelMeshOnboardingGate } from '../../../channels/application/onboarding/ChannelMeshOnboardingGate.js';
import { TypingHeartbeat } from '../../../channels/application/presence/TypingHeartbeat.js';
import type { ChannelPolicyManager } from '../../../channels/application/policies/ChannelPolicyManager.js';
import {
  renderApprovalPromptForSurface,
  resolveSurfaceCapabilityPresentation,
  supportsSurfacePromptCardEdits,
} from '../../../channels/application/capabilities/SurfaceCapabilityGate.js';
import { formatChannelApprovalString } from '../../../../i18n/localization/channelApprovalStrings.js';
import {
  buildOutboundReplyEditEvent,
  buildOutboundReplyEvent,
  buildOutboundTypingEvent,
  type CanonicalChannelPlatform,
} from '../../../channels/domain/contracts/ChannelMessageContract.js';
import { resolveChannelSurfaceOps } from '../../../../shared/infrastructure/channels/surface-bridge/ChannelSurfaceOpsAdapter.js';
import type { ApprovalMenuRegistrationOptions } from '../../../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
import type { ApprovalCoordinator } from '../../../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
import { config } from '../../../../shared/config/index.js';
import {
  UniversalApprovalIntentResolver,
  type UniversalApprovalIntentChannel,
} from './UniversalApprovalIntentResolver.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalApprovalRequest,
} from './UniversalAgentRuntimeTypes.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export type ChannelMeshGatewayEventHandler = (event: unknown) => void | Promise<void>;

export type ChannelMeshEventBusLike = {
  subscribe(eventType: string, handler: ChannelMeshGatewayEventHandler): void;
  unsubscribe?(eventType: string, handler: ChannelMeshGatewayEventHandler): void;
  emit?(event: unknown): void;
};

export type ChannelMeshBridgeSubscription = {
  detach(): void;
};

export type ChannelMeshBridgeOptions = {
  onboardingGate?: ChannelMeshOnboardingGate | null;
  getCharLimitOverride?(platform: string): number | undefined;
  approvalBroadcastDisabled?: boolean;
  policyManager?: Pick<ChannelPolicyManager, 'verifyAccess'> | null;
};

export type ChannelMeshReplyTarget = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
};

export type ChannelMeshPresenterTarget = ChannelMeshReplyTarget & {
  preferredLocale?: string | null;
};

export interface ChannelMeshGatewayContext {
  approvalCoordinator: ApprovalCoordinator;
  channelMeshPresenterTargets: Map<string, ChannelMeshPresenterTarget>;
  proactivePromptLedger: Map<string, Set<string>>;
  handle(request: UniversalAgentRequest, options?: AgentRunExecutionOptions): Promise<UniversalAgentRunResult>;
  listRuns(limit?: number): UniversalAgentRun[];
  findPendingApproval(ref: string): { run: UniversalAgentRun; approval: UniversalApprovalRequest } | null;
  nowIso(): string;
}

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function toSerializableRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  try {
    const parsed = JSON.parse(JSON.stringify(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export class ZavorthAgentGatewayChannelMesh {
  private readonly ctx: ChannelMeshGatewayContext;
  private channelMeshEventBus: ChannelMeshEventBusLike | null = null;
  private channelMeshBridgeOptions: ChannelMeshBridgeOptions = {};

  constructor(context: ChannelMeshGatewayContext) {
    this.ctx = context;
  }

  public getEventBus(): ChannelMeshEventBusLike | null {
    return this.channelMeshEventBus;
  }

  public getBridgeOptions(): ChannelMeshBridgeOptions {
    return this.channelMeshBridgeOptions;
  }

  public attachChannelMeshEventBus(
    eventBus: ChannelMeshEventBusLike | null | undefined,
    options: AgentRunExecutionOptions = {},
    bridgeOptions: ChannelMeshBridgeOptions = {},
  ): ChannelMeshBridgeSubscription {
    if (!eventBus) {
      return { detach: () => undefined };
    }

    this.channelMeshEventBus = eventBus;
    this.channelMeshBridgeOptions = bridgeOptions;

    const onboardingGate =
      bridgeOptions.onboardingGate === undefined
        ? new ChannelMeshOnboardingGate({ projectRoot: config.projectRoot })
        : bridgeOptions.onboardingGate;

    const handler: ChannelMeshGatewayEventHandler = async (event) => {
      const request = this.extractChannelMeshNormalizedInboundMessage(event);
      if (!request) return;

      const target = this.extractChannelMeshReplyTarget(request);
      if (!target) return;

      const menuKey = `${target.platform}:${target.chatId}`;
      const preferredLocale = this.extractChannelMeshPreferredLocale(request);
      this.ctx.channelMeshPresenterTargets.set(menuKey, { ...target, preferredLocale });
      const interaction = this.ctx.approvalCoordinator.resolveApprovalInteraction(menuKey, request.text);
      if (interaction.kind === 'explicit-command' || interaction.kind === 'fast-path-command') {
        const receipt = await this.ctx.approvalCoordinator.executeApprovalDecision({
          command: interaction.command,
          surface: target.platform,
          sessionId: menuKey,
          locale: preferredLocale,
        });
        this.emitChannelMeshReplies(eventBus, target, [receipt || ''].filter((text) => text.trim().length > 0), bridgeOptions);
        return;
      }
      if (interaction.kind === 'other-armed') {
        this.emitChannelMeshReplies(
          eventBus,
          target,
          [this.ctx.approvalCoordinator.buildOtherModePrompt(interaction.refList.length, preferredLocale)],
          bridgeOptions,
        );
        return;
      }
      if (interaction.kind === 'other-context') {
        await this.routeChannelMeshOtherContext(eventBus, target, interaction, bridgeOptions, preferredLocale);
        return;
      }

      if (onboardingGate) {
        const interception = await onboardingGate.intercept(
          { platform: target.platform, userId: target.userId, chatId: target.chatId },
          request.text,
        );
        if (interception.handled) {
          this.emitChannelMeshReplies(eventBus, target, interception.replies, bridgeOptions);
          return;
        }
      }

      const typingHeartbeat = new TypingHeartbeat({
        sendAction: () =>
          Promise.resolve(
            eventBus.emit?.(
              buildOutboundTypingEvent({
                platform: target.platform,
                chatId: target.chatId,
                userId: target.userId,
              }),
            ),
          ),
      });
      typingHeartbeat.start();
      try {
        const result = await this.ctx.handle(this.decorateChannelMeshRequest(request), options);
        const replyTexts = (result.replies ?? [])
          .map((reply) => reply.text)
          .filter((text) => text.trim().length > 0);
        const fallbackTexts =
          replyTexts.length > 0 ? replyTexts : [result.run.summary].filter((text) => text.trim());
        const finalTexts = this.appendPendingApprovalGuidance(
          result.run,
          fallbackTexts,
          target.platform,
          menuKey,
          preferredLocale,
        );
        this.emitChannelMeshReplies(eventBus, target, finalTexts, bridgeOptions);
      } finally {
        typingHeartbeat.stop();
      }
    };

    eventBus.subscribe('public_ws', handler);
    return {
      detach: () => eventBus.unsubscribe?.('public_ws', handler),
    };
  }

  public registerChannelMeshApprovalMenu(
    platform: string,
    chatId: string,
    approvalRefs: string[],
    options: ApprovalMenuRegistrationOptions = {},
  ): void {
    this.ctx.approvalCoordinator.registerPendingMenu(`${platform}:${chatId}`, approvalRefs, options);
  }

  public dismissCrossSurfacePresenters(
    resolvedRefs: string[],
    decidingMenuKeys: string[],
    action: 'approve' | 'deny',
  ): void {
    const dismissals = this.ctx.approvalCoordinator.collectPresenterDismissals(resolvedRefs, decidingMenuKeys);
    if (dismissals.length === 0) {
      return;
    }
    const receiptKey =
      action === 'deny' ? 'receipt.resolvedDeniedElsewhere' : 'receipt.resolvedApprovedElsewhere';
    for (const dismissal of dismissals) {
      for (const ref of dismissal.resolvedRefs) {
        resolveChannelSurfaceOps().clearPendingApprovalsByApprovalId(ref);
      }
      const target = this.ctx.channelMeshPresenterTargets.get(dismissal.menuKey);
      if (!target || !this.channelMeshEventBus) {
        continue;
      }
      const presentation = resolveSurfaceCapabilityPresentation({ platform: target.platform });
      if (presentation.mode === 'none') {
        continue;
      }
      const resolutionTexts = dismissal.resolvedRefs.map((ref) =>
        formatChannelApprovalString(receiptKey, { ref }, target.preferredLocale),
      );
      if (dismissal.promptMessageId && supportsSurfacePromptCardEdits({ platform: target.platform })) {
        this.emitChannelMeshReplyEdits(
          this.channelMeshEventBus,
          target,
          dismissal.promptMessageId,
          [resolutionTexts.join('\n')],
          this.channelMeshBridgeOptions,
        );
        continue;
      }
      this.emitChannelMeshReplies(this.channelMeshEventBus, target, resolutionTexts, this.channelMeshBridgeOptions);
    }
  }

  public async broadcastPendingApprovalPrompts(run: UniversalAgentRun): Promise<void> {
    if (!this.channelMeshEventBus || this.resolveApprovalBroadcastDisabled()) {
      return;
    }
    const pendingApprovals = run.approvals.filter((approval) => approval.status === 'pending');
    if (pendingApprovals.length === 0) {
      return;
    }
    this.pruneProactivePromptLedger();
    const originMenuKey = normalizeText(run.sessionId);
    const leaderRefs: string[] = [];
    const menuEntries: Array<{ label: string; risk: string; ref: string }> = [];
    for (const approval of pendingApprovals) {
      const registration = this.ctx.approvalCoordinator.registerPendingApproval({
        sessionId: run.sessionId,
        ref: approval.id,
        title: approval.title || approval.reason || approval.id,
        reason: approval.reason,
        risk: approval.risk,
      });
      if (!registration.isDuplicate && registration.leaderRef) {
        leaderRefs.push(registration.leaderRef);
        menuEntries.push({
          label: approval.title || approval.reason || 'action',
          risk: approval.risk,
          ref: registration.leaderRef,
        });
      }
    }
    if (menuEntries.length === 0) {
      return;
    }
    for (const [menuKey, target] of [...this.ctx.channelMeshPresenterTargets.entries()]) {
      if (menuKey === originMenuKey || this.hasSurfaceBeenPrompted(leaderRefs, menuKey)) {
        continue;
      }
      const presentation = resolveSurfaceCapabilityPresentation({ platform: target.platform });
      if (presentation.mode === 'none') {
        continue;
      }
      if (!this.isSameBroadcastIdentity(target.userId, run.userId)) {
        continue;
      }
      if (!(await this.isSurfaceAllowedForBroadcast(target))) {
        continue;
      }
      const prompt = renderApprovalPromptForSurface(
        presentation,
        menuEntries,
        target.preferredLocale ?? null,
      );
      if (!prompt) {
        continue;
      }
      this.markSurfacePrompted(leaderRefs, menuKey);
      this.ctx.approvalCoordinator.registerPendingMenu(menuKey, leaderRefs);
      this.emitChannelMeshReplies(this.channelMeshEventBus, target, [prompt], this.channelMeshBridgeOptions);
    }
  }

  public resolveApprovalBroadcastDisabled(): boolean {
    const option = this.channelMeshBridgeOptions.approvalBroadcastDisabled;
    if (typeof option === 'boolean') {
      return option;
    }
    return config.approvalProactiveBroadcastDisabled === true;
  }

  public isSameBroadcastIdentity(candidateUserId: string, runUserId: string): boolean {
    return normalizeText(candidateUserId).toLowerCase() === normalizeText(runUserId).toLowerCase();
  }

  public async isSurfaceAllowedForBroadcast(target: ChannelMeshPresenterTarget): Promise<boolean> {
    const policyGate = this.channelMeshBridgeOptions.policyManager;
    if (!policyGate) {
      return true;
    }
    try {
      return await policyGate.verifyAccess(target.platform, target.userId);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[ZavorthAgentGateway] approval broadcast policy gate failed', err);
      return false;
    }
  }

  public hasSurfaceBeenPrompted(leaderRefs: string[], menuKey: string): boolean {
    return leaderRefs.every((ref) => this.ctx.proactivePromptLedger.get(ref)?.has(menuKey));
  }

  public markSurfacePrompted(leaderRefs: string[], menuKey: string): void {
    for (const ref of leaderRefs) {
      let prompted = this.ctx.proactivePromptLedger.get(ref);
      if (!prompted) {
        prompted = new Set<string>();
        this.ctx.proactivePromptLedger.set(ref, prompted);
      }
      prompted.add(menuKey);
    }
  }

  public pruneProactivePromptLedger(): void {
    for (const ref of [...this.ctx.proactivePromptLedger.keys()]) {
      if (!this.ctx.findPendingApproval(ref)) {
        this.ctx.proactivePromptLedger.delete(ref);
      }
    }
  }

  public appendPendingApprovalGuidance(
    run: UniversalAgentRun,
    texts: string[],
    surface?: string,
    menuKey?: string,
    preferredLanguageCode?: string | null,
  ): string[] {
    if (run.status !== 'waiting_approval') {
      return texts;
    }
    const pendingApprovals = run.approvals.filter((approval) => approval.status === 'pending');
    if (pendingApprovals.length === 0) {
      return texts;
    }
    const menuEntries: Array<{ label: string; risk: string; ref: string }> = [];
    for (const approval of pendingApprovals) {
      const registration = this.ctx.approvalCoordinator.registerPendingApproval({
        sessionId: run.sessionId,
        ref: approval.id,
        title: approval.title || approval.reason || approval.id,
        reason: approval.reason,
        risk: approval.risk,
      });
      if (!registration.isDuplicate && registration.leaderRef) {
        menuEntries.push({
          label: approval.title || approval.reason || 'action',
          risk: approval.risk,
          ref: registration.leaderRef,
        });
      }
    }
    if (menuKey && menuEntries.length > 0) {
      this.ctx.approvalCoordinator.registerPendingMenu(
        menuKey,
        menuEntries.map((entry) => entry.ref),
      );
    }
    const presentation = surface
      ? resolveSurfaceCapabilityPresentation({ platform: surface })
      : null;
    const prompt = renderApprovalPromptForSurface(presentation, menuEntries, preferredLanguageCode);
    if (!prompt) {
      return texts;
    }
    return [...texts, prompt];
  }

  public async routeChannelMeshOtherContext(
    eventBus: ChannelMeshEventBusLike,
    target: ChannelMeshReplyTarget,
    packet: { userText: string; refList: string[] },
    bridgeOptions: ChannelMeshBridgeOptions,
    preferredLocale?: string | null,
  ): Promise<void> {
    const sessionId = `${target.platform}:${target.chatId}`;
    let receipts: Array<string | null> = [];
    if (packet.userText.length > 0) {
      const resolution = new UniversalApprovalIntentResolver().resolve({
        text: packet.userText,
        source: 'text',
        userId: target.userId,
        sessionId,
        channel: target.platform as UniversalApprovalIntentChannel,
        runs: this.ctx.listRuns(200),
      });
      if (resolution.status === 'resolved' && resolution.decision && resolution.target) {
        const ref = resolution.ref || resolution.target.approval.id;
        receipts = [
          await this.ctx.approvalCoordinator.executeApprovalDecision({
            command:
              resolution.decision === 'approved'
                ? { action: 'approve', ref, choice: 'once' }
                : { action: 'deny', ref, choice: 'once' },
            surface: target.platform,
            sessionId,
            locale: preferredLocale,
          }),
        ];
      } else {
        receipts = [
          await this.ctx.approvalCoordinator.executeDenyWithReason({
            refList: packet.refList,
            reason: packet.userText,
            surface: target.platform,
            sessionId,
            locale: preferredLocale,
          }),
        ];
      }
    }
    this.emitChannelMeshReplies(
      eventBus,
      target,
      receipts.filter((text): text is string => Boolean(text && text.trim().length > 0)),
      bridgeOptions,
    );
  }

  public extractChannelMeshPreferredLocale(request: UniversalAgentRequest): string | undefined {
    const metadata = toSerializableRecord(request.metadata);
    const preferred = normalizeText(metadata.preferredLanguageCode);
    return preferred || undefined;
  }

  public extractChannelMeshReplyTarget(request: UniversalAgentRequest): ChannelMeshReplyTarget | null {
    const metadata = toSerializableRecord(request.metadata);
    const platform = normalizeText(metadata.channelPlatform);
    const chatId = normalizeText(metadata.chatId);
    const userId = normalizeText(metadata.channelUserId) || normalizeText(request.userId);
    if (!platform || !chatId || !userId) {
      return null;
    }
    return { platform: platform as CanonicalChannelPlatform, chatId, userId };
  }

  public emitChannelMeshReplies(
    eventBus: ChannelMeshEventBusLike,
    target: ChannelMeshReplyTarget,
    texts: string[],
    bridgeOptions: ChannelMeshBridgeOptions = {},
  ): void {
    if (typeof eventBus.emit !== 'function') {
      return;
    }
    const charLimitOverride =
      bridgeOptions.getCharLimitOverride?.(target.platform) ??
      resolveOutboundCharLimitOverride(target.platform);
    const chunkOptions =
      typeof charLimitOverride === 'number' && Number.isFinite(charLimitOverride) && charLimitOverride > 0
        ? { charLimitOverride }
        : {};
    for (const text of texts) {
      for (const chunk of ChannelFormattingService.chunkMessageForPlatform(
        target.platform as ChannelMessagePlatform,
        text,
        chunkOptions,
      )) {
        eventBus.emit(
          buildOutboundReplyEvent({
            platform: target.platform,
            chatId: target.chatId,
            userId: target.userId,
            text: chunk,
          }),
        );
      }
    }
  }

  public emitChannelMeshReplyEdits(
    eventBus: ChannelMeshEventBusLike,
    target: ChannelMeshReplyTarget,
    messageId: string,
    texts: string[],
    bridgeOptions: ChannelMeshBridgeOptions = {},
  ): void {
    if (typeof eventBus.emit !== 'function') {
      return;
    }
    const emit = eventBus.emit.bind(eventBus);
    const charLimitOverride =
      bridgeOptions.getCharLimitOverride?.(target.platform) ??
      resolveOutboundCharLimitOverride(target.platform);
    const chunkOptions =
      typeof charLimitOverride === 'number' && Number.isFinite(charLimitOverride) && charLimitOverride > 0
        ? { charLimitOverride }
        : {};
    for (const text of texts) {
      ChannelFormattingService.chunkMessageForPlatform(
        target.platform as ChannelMessagePlatform,
        text,
        chunkOptions,
      ).forEach((chunk, index) => {
        if (index === 0) {
          emit(
            buildOutboundReplyEditEvent({
              platform: target.platform,
              chatId: target.chatId,
              userId: target.userId,
              messageId,
              text: chunk,
            }),
          );
          return;
        }
        emit(
          buildOutboundReplyEvent({
            platform: target.platform,
            chatId: target.chatId,
            userId: target.userId,
            text: chunk,
          }),
        );
      });
    }
  }

  public extractChannelMeshNormalizedInboundMessage(event: unknown): UniversalAgentRequest | null {
    const gatewayEvent = toSerializableRecord(event);
    if (gatewayEvent.type !== 'public_ws') {
      return null;
    }

    const payload = toSerializableRecord(gatewayEvent.payload);
    const message = toSerializableRecord(payload.payload);
    if (normalizeText(message.topic) !== 'im_message') {
      return null;
    }

    const data = toSerializableRecord(message.data);
    const normalized = toSerializableRecord(data.normalizedInboundMessage);
    return this.isChannelMeshUniversalAgentRequest(normalized) ? normalized : null;
  }

  public isChannelMeshUniversalAgentRequest(input: Record<string, unknown>): input is UniversalAgentRequest {
    const channel = normalizeText(input.channel);
    return (
      normalizeText(input.userId) !== '' &&
      normalizeText(input.sessionId) !== '' &&
      normalizeText(input.text) !== '' &&
      ['web', 'cli', CHANNEL_IDS.telegram, 'api', 'unknown'].includes(channel)
    );
  }

  public decorateChannelMeshRequest(input: UniversalAgentRequest): UniversalAgentRequest {
    return {
      ...input,
      metadata: {
        ...toSerializableRecord(input.metadata),
        channelMeshBridge: {
          source: 'ZavorthAgentGateway.attachChannelMeshEventBus',
          receivedAt: this.ctx.nowIso(),
        },
      },
    };
  }
}

/**
 * Task Lifecycle Affordance Service (Aditivo 3).
 *
 * Implements state transitions for long-running tasks on single message anchors:
 * states: in_progress ⏳ / done ✅ / attention ⚠️ / cancelled ⏹ / failed ❌.
 *
 * Deterministic fallback ladder:
 * 1. Reaction on anchor message (removes previous, applies new).
 * 2. Live edit on anchor message (`progress_live_edit`).
 * 3. New message fallback.
 *
 * Ladder selection is driven by ChannelCapabilityEvidenceStore, not blind try/catch.
 * Debounces and coalesces rapid status transitions.
 * Fail-closed invariant: reactions NEVER auto-approve or resolve high-risk actions.
 *
 * Strictly typed (Zero any) and English-First.
 */

import * as crypto from 'node:crypto';
import {
  ChannelCapabilityEvidenceStore,
} from '../../../../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  SurfaceAffordancePortRegistry,
} from './SurfaceReactionPort.js';
import {
  resolveSurfaceProfileForChannel,
} from './SurfaceProfileRegistry.js';

export type TaskLifecycleState =
  | 'in_progress'
  | 'done'
  | 'attention'
  | 'cancelled'
  | 'failed';

export type TaskLifecycleLadderStep =
  | 'reaction'
  | 'progress_live_edit'
  | 'new_message';

export interface TaskLifecycleReceipt {
  readonly version: '2026-06-01.task-lifecycle-receipt-v1';
  readonly receiptId: string;
  readonly taskId: string;
  readonly channelId: string;
  readonly chatId: string;
  readonly anchorMessageId: string;
  readonly fromState: TaskLifecycleState | null;
  readonly toState: TaskLifecycleState;
  readonly emoji: string;
  readonly ladderStep: TaskLifecycleLadderStep;
  readonly capabilityEvidenceSource: string;
  readonly reason?: string | null;
  readonly timestamp: string;
  readonly coalesced?: boolean;
}

export interface TaskAnchorRegistration {
  readonly taskId: string;
  readonly channelId: string;
  readonly chatId: string;
  readonly anchorMessageId: string;
  readonly highRisk?: boolean;
  readonly requiresConfirmation?: boolean;
}

interface InternalTaskAnchorRecord {
  readonly taskId: string;
  readonly channelId: string;
  readonly chatId: string;
  readonly anchorMessageId: string;
  readonly highRisk: boolean;
  readonly requiresConfirmation: boolean;
  currentState: TaskLifecycleState | null;
  currentEmoji: string | null;
  lastTransitionAt: number;
}

export interface TaskLifecycleServiceOptions {
  readonly evidenceStore?: ChannelCapabilityEvidenceStore;
  readonly reactionPortRegistry?: SurfaceAffordancePortRegistry;
  readonly transitionDebounceMs?: number;
  readonly now?: () => Date;
}

export const DEFAULT_TASK_LIFECYCLE_EMOJIS: Record<TaskLifecycleState, string> = {
  in_progress: '⏳',
  done: '✅',
  attention: '⚠️',
  cancelled: '⏹',
  failed: '❌',
};

/** Composition root may override the startup defaults; the domain never reads env itself. */
let defaultOptions: TaskLifecycleServiceOptions = {};

export function configureTaskLifecycleDefaults(options: TaskLifecycleServiceOptions): void {
  defaultOptions = { ...options };
}

export class TaskLifecycleAffordanceService {
  private static instance: TaskLifecycleAffordanceService | null = null;

  private readonly anchors = new Map<string, InternalTaskAnchorRecord>();
  private readonly evidenceStore: ChannelCapabilityEvidenceStore;
  private readonly reactionRegistry: SurfaceAffordancePortRegistry;
  private readonly defaultDebounceMs: number;
  private readonly now: () => Date;

  constructor(options: TaskLifecycleServiceOptions = {}) {
    const merged = { ...defaultOptions, ...options };
    this.evidenceStore = merged.evidenceStore ?? ChannelCapabilityEvidenceStore.getInstance();
    this.reactionRegistry = merged.reactionPortRegistry ?? SurfaceAffordancePortRegistry.getInstance();
    this.defaultDebounceMs = merged.transitionDebounceMs ?? 500;
    this.now = merged.now ?? (() => new Date());
  }

  public static getInstance(options?: TaskLifecycleServiceOptions): TaskLifecycleAffordanceService {
    if (!TaskLifecycleAffordanceService.instance) {
      TaskLifecycleAffordanceService.instance = new TaskLifecycleAffordanceService(options);
    }
    return TaskLifecycleAffordanceService.instance;
  }

  public static resetForTests(): void {
    TaskLifecycleAffordanceService.instance = null;
  }

  /**
   * Registers a single anchor message for a task. Overwrites existing anchor if re-registered.
   */
  public registerAnchor(input: TaskAnchorRegistration): void {
    this.anchors.set(input.taskId, {
      taskId: input.taskId,
      channelId: input.channelId.toLowerCase().trim(),
      chatId: input.chatId,
      anchorMessageId: input.anchorMessageId,
      highRisk: Boolean(input.highRisk),
      requiresConfirmation: Boolean(input.requiresConfirmation),
      currentState: null,
      currentEmoji: null,
      lastTransitionAt: 0,
    });
  }

  public hasAnchor(taskId: string): boolean {
    return this.anchors.has(taskId);
  }

  public getAnchor(taskId: string): TaskAnchorRegistration | undefined {
    const record = this.anchors.get(taskId);
    if (!record) return undefined;
    return {
      taskId: record.taskId,
      channelId: record.channelId,
      chatId: record.chatId,
      anchorMessageId: record.anchorMessageId,
      highRisk: record.highRisk,
      requiresConfirmation: record.requiresConfirmation,
    };
  }

  /**
   * Transitions task state along the fallback ladder, with dedupe, debounce, and fail-closed safety.
   */
  public async transitionTaskState(input: {
    readonly taskId: string;
    readonly newState?: TaskLifecycleState;
    readonly toState?: TaskLifecycleState;
    readonly reason?: string;
    readonly customEmojiMap?: Partial<Record<TaskLifecycleState, string>>;
    readonly messageEditHandler?: (chatId: string, messageId: string, text: string) => Promise<void>;
    readonly newMessageSender?: (chatId: string, text: string) => Promise<void>;
  }): Promise<{ success: boolean; receipt: TaskLifecycleReceipt; error?: string }> {
    const targetState = (input.newState || input.toState) as TaskLifecycleState;
    if (!targetState) {
      throw new Error('Either newState or toState must be specified.');
    }
    const anchor = this.anchors.get(input.taskId);
    const nowTime = this.now();
    const nowMs = nowTime.getTime();
    const timestamp = nowTime.toISOString();

    if (!anchor) {
      const receipt: TaskLifecycleReceipt = {
        version: '2026-06-01.task-lifecycle-receipt-v1',
        receiptId: `tlr-${crypto.randomUUID().slice(0, 8)}`,
        taskId: input.taskId,
        channelId: 'unknown',
        chatId: 'unknown',
        anchorMessageId: 'unknown',
        fromState: null,
        toState: targetState,
        emoji: '❌',
        ladderStep: 'new_message',
        capabilityEvidenceSource: 'none',
        reason: input.reason || 'Task anchor not registered',
        timestamp,
      };
      return { success: false, receipt, error: 'Task anchor not registered' };
    }

    // Security Invariant (3.4): Reactions cannot resolve high-risk actions without explicit confirmation
    if (anchor.highRisk || anchor.requiresConfirmation) {
      if (targetState === 'done') {
        const receipt: TaskLifecycleReceipt = {
          version: '2026-06-01.task-lifecycle-receipt-v1',
          receiptId: `tlr-${crypto.randomUUID().slice(0, 8)}`,
          taskId: anchor.taskId,
          channelId: anchor.channelId,
          chatId: anchor.chatId,
          anchorMessageId: anchor.anchorMessageId,
          fromState: anchor.currentState,
          toState: targetState,
          emoji: '⚠️',
          ladderStep: 'reaction',
          capabilityEvidenceSource: 'security_gate',
          reason: 'High-risk task requires explicit confirmation and cannot be resolved via reaction state transition.',
          timestamp,
        };
        return {
          success: false,
          receipt,
          error: 'High-risk action requires explicit confirmation.',
        };
      }
    }

    // Coalescing / Debounce (3.5): ignore rapid repeated transitions to the same state
    const emoji = input.customEmojiMap?.[targetState] ?? DEFAULT_TASK_LIFECYCLE_EMOJIS[targetState];
    if (anchor.currentState === targetState || (nowMs - anchor.lastTransitionAt < this.defaultDebounceMs && anchor.currentState !== null)) {
      const receipt: TaskLifecycleReceipt = {
        version: '2026-06-01.task-lifecycle-receipt-v1',
        receiptId: `tlr-${crypto.randomUUID().slice(0, 8)}`,
        taskId: anchor.taskId,
        channelId: anchor.channelId,
        chatId: anchor.chatId,
        anchorMessageId: anchor.anchorMessageId,
        fromState: anchor.currentState,
        toState: targetState,
        emoji,
        ladderStep: 'reaction',
        capabilityEvidenceSource: 'debounced',
        reason: 'Transition coalesced within rate limit window',
        timestamp,
        coalesced: true,
      };
      return { success: true, receipt };
    }

    // Fallback Ladder (3.3) determined by evidence store
    const reactionAffordance = this.evidenceStore.resolveAffordance(anchor.channelId, 'reactions');
    const liveEditAffordance = this.evidenceStore.resolveAffordance(anchor.channelId, 'progress_live_edit');

    let ladderStep: TaskLifecycleLadderStep = 'new_message';
    let capabilityEvidenceSource = reactionAffordance.source;
    let transitionReason: string | null = null;

    if (reactionAffordance.available) {
      ladderStep = 'reaction';
      capabilityEvidenceSource = reactionAffordance.source;

      try {
        const profile = resolveSurfaceProfileForChannel(anchor.channelId);

        // Remove previous reaction if one was set
        if (anchor.currentEmoji && anchor.currentEmoji !== emoji) {
          await this.reactionRegistry.applyReaction({
            channel: anchor.channelId,
            chatId: anchor.chatId,
            messageId: anchor.anchorMessageId,
            emoji: anchor.currentEmoji,
            mode: 'remove',
          }, profile);
        }

        // Apply new reaction
        const applyRes = await this.reactionRegistry.applyReaction({
            channel: anchor.channelId,
            chatId: anchor.chatId,
            messageId: anchor.anchorMessageId,
            emoji,
            mode: 'set',
          }, profile);

        if (!applyRes.success) {
          transitionReason = `Reaction port degradation: ${applyRes.reason || 'failed'}`;
        }
      } catch (err: unknown) {
        transitionReason = `Reaction attempt threw: ${err instanceof Error ? err.message : String(err)}`;
      }
    } else if (liveEditAffordance.available && input.messageEditHandler) {
      ladderStep = 'progress_live_edit';
      capabilityEvidenceSource = liveEditAffordance.source;
      try {
        await input.messageEditHandler(
          anchor.chatId,
          anchor.anchorMessageId,
          `[Task ${anchor.taskId}: ${emoji} ${targetState}]`,
        );
      } catch (err: unknown) {
        transitionReason = `Live edit attempt threw: ${err instanceof Error ? err.message : String(err)}`;
      }
    } else {
      ladderStep = 'new_message';
      capabilityEvidenceSource = 'declared';
      if (input.newMessageSender) {
        try {
          await input.newMessageSender(
            anchor.chatId,
            `[Notice] Task ${anchor.taskId} is now ${emoji} ${targetState}`,
          );
        } catch (err: unknown) {
          transitionReason = `Message fallback threw: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    }

    const previousState = anchor.currentState;
    anchor.currentState = targetState;
    anchor.currentEmoji = emoji;
    anchor.lastTransitionAt = nowMs;

    const receipt: TaskLifecycleReceipt = {
      version: '2026-06-01.task-lifecycle-receipt-v1',
      receiptId: `tlr-${crypto.randomUUID().slice(0, 8)}`,
      taskId: anchor.taskId,
      channelId: anchor.channelId,
      chatId: anchor.chatId,
      anchorMessageId: anchor.anchorMessageId,
      fromState: previousState,
      toState: targetState,
      emoji,
      ladderStep,
      capabilityEvidenceSource,
      reason: transitionReason,
      timestamp,
    };

    return { success: true, receipt };
  }
}

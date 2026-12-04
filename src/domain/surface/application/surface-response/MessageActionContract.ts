/**
 * Message Action Contract (Aditivo 2).
 *
 * Defines shared, typed message actions across interactive buttons, reactions,
 * commands, and slash choices.
 *
 * Every action declares its required affordances (`requires: SurfaceAffordanceId[]`).
 * Execution vs degradation is decided exclusively by ChannelCapabilityEvidenceStore.
 *
 * Strictly typed (Zero any), English-First, and single-owner.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import type { SurfaceAffordanceId } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type { RiskPolicyCategoryId } from '../../../../domain/security/RiskPolicyEngine.js';

export const MESSAGE_ACTION_CONTRACT_VERSION = CONTRACTS.MESSAGE_ACTION;

export const CORE_MESSAGE_ACTION_NAMES = [
  'approve',
  'reject',
  'undo',
  'in_progress',
  'done',
  'attention',
  'cancelled',
  'failed',
  'react',
  'voice_reply',
  'edit_message',
  'send_message',
  'button_click',
  'menu_select',
  'slash_command',
] as const;

export type CoreMessageActionName = (typeof CORE_MESSAGE_ACTION_NAMES)[number];

export type MessageActionTargetMode = 'to' | 'channelId' | 'none';

export interface CoreMessageActionDefinition {
  readonly name: CoreMessageActionName;
  readonly targetMode: MessageActionTargetMode;
  readonly requires: readonly SurfaceAffordanceId[];
  readonly riskCategory?: RiskPolicyCategoryId;
  readonly idempotencyKeyTemplate?: string;
  readonly label: string;
}

export const CORE_MESSAGE_ACTION_DEFINITIONS: Record<CoreMessageActionName, CoreMessageActionDefinition> = {
  approve: {
    name: 'approve',
    targetMode: 'none',
    requires: ['inline_buttons'],
    riskCategory: 'app-script-execution',
    idempotencyKeyTemplate: 'approval:{approvalId}:approve',
    label: 'Approve',
  },
  reject: {
    name: 'reject',
    targetMode: 'none',
    requires: ['inline_buttons'],
    riskCategory: 'app-script-execution',
    idempotencyKeyTemplate: 'approval:{approvalId}:reject',
    label: 'Reject',
  },
  undo: {
    name: 'undo',
    targetMode: 'none',
    requires: ['inline_buttons'],
    riskCategory: 'app-script-execution',
    idempotencyKeyTemplate: 'action:{actionId}:undo',
    label: 'Undo',
  },
  in_progress: {
    name: 'in_progress',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'task:{taskId}:in_progress',
    label: 'In Progress',
  },
  done: {
    name: 'done',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'task:{taskId}:done',
    label: 'Done',
  },
  attention: {
    name: 'attention',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'task:{taskId}:attention',
    label: 'Needs Attention',
  },
  cancelled: {
    name: 'cancelled',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'task:{taskId}:cancelled',
    label: 'Cancelled',
  },
  failed: {
    name: 'failed',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'task:{taskId}:failed',
    label: 'Failed',
  },
  react: {
    name: 'react',
    targetMode: 'none',
    requires: ['reactions'],
    idempotencyKeyTemplate: 'reaction:{targetMessageId}:{emoji}',
    label: 'React',
  },
  voice_reply: {
    name: 'voice_reply',
    targetMode: 'channelId',
    requires: ['voice_reply'],
    idempotencyKeyTemplate: 'voice:{chatId}:{timestamp}',
    label: 'Voice Reply',
  },
  edit_message: {
    name: 'edit_message',
    targetMode: 'to',
    requires: ['progress_live_edit'],
    idempotencyKeyTemplate: 'edit:{targetMessageId}',
    label: 'Edit Message',
  },
  send_message: {
    name: 'send_message',
    targetMode: 'channelId',
    requires: ['text'],
    idempotencyKeyTemplate: 'send:{chatId}:{timestamp}',
    label: 'Send Message',
  },
  button_click: {
    name: 'button_click',
    targetMode: 'none',
    requires: ['inline_buttons'],
    idempotencyKeyTemplate: 'button:{controlId}:{actionId}',
    label: 'Button Click',
  },
  menu_select: {
    name: 'menu_select',
    targetMode: 'none',
    requires: ['select_menu'],
    idempotencyKeyTemplate: 'menu:{controlId}:{selection}',
    label: 'Menu Select',
  },
  slash_command: {
    name: 'slash_command',
    targetMode: 'channelId',
    requires: ['slash_commands'],
    idempotencyKeyTemplate: 'slash:{command}:{chatId}',
    label: 'Slash Command',
  },
};

export function isCoreMessageActionName(value: unknown): value is CoreMessageActionName {
  if (typeof value !== 'string') return false;
  return (CORE_MESSAGE_ACTION_NAMES as readonly string[]).includes(value.trim().toLowerCase());
}

export type MessageActionKind = 'reaction' | 'button' | 'command' | 'slash' | 'vote';

export interface MessageActionRegistration<TPayload = Record<string, unknown>> {
  readonly actionId: string;
  readonly name?: CoreMessageActionName;
  readonly controlId: string;
  readonly targetMode?: MessageActionTargetMode;
  readonly targetMessageId?: string | null;
  readonly kind: MessageActionKind;
  readonly requires: readonly SurfaceAffordanceId[];
  readonly payload: TPayload;
  readonly idempotencyKey: string;
  readonly label?: string;
  readonly risk?: string;
  readonly riskCategory?: RiskPolicyCategoryId;
  readonly confirmationRequired?: boolean;
  readonly style?: string;
  readonly emoji?: string;
  readonly aliases?: readonly string[];
  /** ISO timestamp of registration; used for TTL eviction of stale entries. */
  readonly registeredAt?: string;
}

export type MessageActionEvaluationDecision = 'executable' | 'degraded';

export interface MessageActionEvaluationResult {
  readonly actionId: string;
  readonly name?: CoreMessageActionName;
  readonly controlId: string;
  readonly kind: MessageActionKind;
  readonly decision: MessageActionEvaluationDecision;
  readonly reason?: string | null;
  readonly requiredAffordances: readonly SurfaceAffordanceId[];
  readonly missingAffordances: readonly SurfaceAffordanceId[];
  readonly capabilityEvidenceSource?: string;
}

export interface MessageActionBudgetResult {
  readonly withinBudget: boolean;
  readonly totalActions: number;
  readonly maxAllowed: number;
  readonly maxPerRow: number;
  readonly droppedActions: readonly MessageActionRegistration[];
}

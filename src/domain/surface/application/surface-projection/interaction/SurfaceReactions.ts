/**
 * F5e — Optional reaction-based approval shortcuts.
 * ✅ → once, ❌ → deny (session/always optional).
 * High-risk: does not auto-apply approve; requires explicit confirmation.
 */

import { CONTRACTS } from '../../../../../contracts/registry.js';
import type { AgentPermissionChoice } from '../../../../../contracts/permission/AgentPermissionContract.js';
import type { SurfaceProfile } from '../../surface-affordance/index.js';
import { isSurfaceAffordanceEnabled } from '../../surface-affordance/index.js';
import { collapseWhitespace } from '../../../../../i18n/caseInsensitiveReplace.js';
import {
  SEMANTIC_INTERACTION_CONTRACT_VERSION,
  type SemanticInteractionEvent,
} from './SemanticInteractionContract.js';
import { MessageActionRegistry } from '../../surface-response/MessageActionRegistry.js';
import type { MessageActionRegistration } from '../../surface-response/MessageActionContract.js';

export const SURFACE_REACTION_CONTRACT_VERSION = CONTRACTS.SURFACE_REACTION;

export type SurfaceReactionMapping = {
  /** Canonical emoji (display). */
  emoji: string;
  choice: AgentPermissionChoice;
  /** Additional match tokens (emoji variants, shortcodes without :). */
  aliases?: string[];
  label?: string;
};

/** Default permission reaction set (low-friction low friction). */
export const DEFAULT_PERMISSION_REACTIONS: SurfaceReactionMapping[] = [
  {
    emoji: '✅',
    choice: 'once',
    aliases: ['✔️', '✓', '☑', 'white_check_mark', 'heavy_check_mark', '+1', '👍'],
    label: 'Run once',
  },
  {
    emoji: '❌',
    choice: 'deny',
    aliases: ['✖️', '✕', 'x', 'cross_mark', 'no_entry', '👎'],
    label: 'Deny',
  },
  {
    emoji: '🔁',
    choice: 'session',
    aliases: ['🔄', 'repeat', 'arrows_counterclockwise'],
    label: 'Session',
  },
  {
    emoji: '📌',
    choice: 'always',
    aliases: ['📍', 'pushpin', 'round_pushpin'],
    label: 'Always',
  },
];

export type SurfaceLifecycleReactionMapping = {
  emoji: string;
  action: import('./SemanticInteractionContract.js').SemanticInteractionAction;
  aliases?: string[];
  label: string;
};

export const DEFAULT_LIFECYCLE_REACTIONS: SurfaceLifecycleReactionMapping[] = [
  {
    emoji: '⏳',
    action: 'in_progress',
    aliases: ['⌛', 'hourglass', 'hourglass_flowing_sand'],
    label: 'In Progress',
  },
  {
    emoji: '✅',
    action: 'done',
    aliases: ['✔️', 'check', 'white_check_mark'],
    label: 'Done',
  },
  {
    emoji: '⚠️',
    action: 'attention',
    aliases: ['warning', 'warning_sign'],
    label: 'Needs Attention',
  },
  {
    emoji: '⏹',
    action: 'cancelled',
    aliases: ['stop_button', 'black_square_for_stop', '🛑'],
    label: 'Cancelled',
  },
  {
    emoji: '❌',
    action: 'failed',
    aliases: ['cross_mark', 'x'],
    label: 'Failed',
  },
];

export function resolveLifecycleEmojiForStatus(
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timeout-heartbeat' | string,
): string {
  switch (status) {
    case 'queued':
    case 'running':
      return '⏳';
    case 'completed':
      return '✅';
    case 'cancelled':
      return '⏹';
    case 'timeout-heartbeat':
      return '⚠️';
    case 'failed':
    default:
      return '❌';
  }
}

export type ParseReactionInput = {
  surface: string;
  /** Raw reaction: emoji, :shortcode:, or alias. */
  reaction: string;
  approvalId?: string | null;
  actorId?: string | null;
  sessionId?: string | null;
  /** When true, approving choices require a second confirmation step. */
  highRisk?: boolean;
  /** Profile — if reactions affordance is off, returns blocked event. */
  profile?: SurfaceProfile | null;
  mappings?: SurfaceReactionMapping[];
  metadata?: Record<string, unknown>;
};

function normalizeReactionToken(raw: string): string {
  return collapseWhitespace(String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^:|:$/g, ''), '');
}

/** Strip variation selectors / skin tones for loose emoji match. */
function stripEmojiModifiers(value: string): string {
  return value.replace(/[\uFE0F\u200D]/g, '');
}

export function matchReactionMapping(
  reaction: string,
  mappings: SurfaceReactionMapping[] = DEFAULT_PERMISSION_REACTIONS,
): SurfaceReactionMapping | null {
  const raw = String(reaction || '').trim();
  if (!raw) return null;
  const normalized = normalizeReactionToken(raw);
  const stripped = stripEmojiModifiers(raw);

  for (const mapping of mappings) {
    const candidates = [mapping.emoji, ...(mapping.aliases || [])];
    for (const candidate of candidates) {
      const c = String(candidate || '');
      if (!c) continue;
      if (c === raw || stripEmojiModifiers(c) === stripped) return mapping;
      if (normalizeReactionToken(c) === normalized) return mapping;
    }
  }
  return null;
}

export function matchLifecycleReactionMapping(
  reaction: string,
  mappings: SurfaceLifecycleReactionMapping[] = DEFAULT_LIFECYCLE_REACTIONS,
): SurfaceLifecycleReactionMapping | null {
  const raw = String(reaction || '').trim();
  if (!raw) return null;
  const normalized = normalizeReactionToken(raw);
  const stripped = stripEmojiModifiers(raw);

  for (const mapping of mappings) {
    const candidates = [mapping.emoji, ...(mapping.aliases || [])];
    for (const candidate of candidates) {
      const c = String(candidate || '');
      if (!c) continue;
      if (c === raw || stripEmojiModifiers(c) === stripped) return mapping;
      if (normalizeReactionToken(c) === normalized) return mapping;
    }
  }
  return null;
}

export function isReactionsEnabled(profile?: SurfaceProfile | null): boolean {
  if (!profile) return true; // allow parse without profile; gate at apply time if needed
  return isSurfaceAffordanceEnabled(profile, 'reactions');
}

/**
 * Parse a reaction into a SemanticInteractionEvent.
 * High-risk + allow choice → requiresConfirmation=true (do not execute until confirmed).
 */
export function parseReactionInteraction(input: ParseReactionInput): SemanticInteractionEvent | null {
  const reaction = String(input.reaction || '').trim();
  if (!reaction) return null;

  const surface = String(input.surface || 'plain').trim().toLowerCase() || 'plain';
  const approvalId = String(input.approvalId || input.metadata?.approvalId || '').trim() || null;
  const mappings = input.mappings || DEFAULT_PERMISSION_REACTIONS;

  if (input.profile && !isReactionsEnabled(input.profile)) {
    return {
      version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
      surface,
      kind: 'reaction',
      controlId: 'agent-permission-choices',
      optionId: null,
      approvalId,
      choice: null,
      action: 'unknown',
      raw: reaction,
      actorId: input.actorId ?? null,
      sessionId: input.sessionId ?? null,
      metadata: {
        ...(input.metadata || {}),
        blocked: true,
        reason: 'reactions_affordance_disabled',
        reaction,
      },
    };
  }

  const mapping = matchReactionMapping(reaction, mappings);
  if (!mapping) {
    const lifecycle = matchLifecycleReactionMapping(reaction);
    if (lifecycle) {
      return {
        version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
        surface,
        kind: 'reaction',
        controlId: 'async-task-lifecycle',
        optionId: `lifecycle-${lifecycle.action}`,
        approvalId,
        choice: null,
        action: lifecycle.action,
        raw: reaction,
        actorId: input.actorId ?? null,
        sessionId: input.sessionId ?? null,
        metadata: {
          ...(input.metadata || {}),
          lifecycleAction: lifecycle.action,
          label: lifecycle.label,
          reaction,
        },
      };
    }

    return {
      version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
      surface,
      kind: 'reaction',
      controlId: 'agent-permission-choices',
      optionId: null,
      approvalId,
      choice: null,
      action: 'unknown',
      raw: reaction,
      actorId: input.actorId ?? null,
      sessionId: input.sessionId ?? null,
      metadata: {
        ...(input.metadata || {}),
        unmatchedReaction: true,
        reaction,
      },
    };
  }

  const highRisk = Boolean(input.highRisk || input.metadata?.highRisk);
  const isAllow = mapping.choice !== 'deny';
  const requiresConfirmation = highRisk && isAllow;

  return {
    version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
    surface,
    kind: 'reaction',
    controlId: 'agent-permission-choices',
    optionId: `agent-perm-${mapping.choice}`,
    approvalId,
    choice: mapping.choice,
    action: mapping.choice === 'deny' ? 'reject' : 'approve',
    raw: reaction,
    actorId: input.actorId ?? null,
    sessionId: input.sessionId ?? null,
    metadata: {
      ...(input.metadata || {}),
      reaction: mapping.emoji,
      reactionLabel: mapping.label || mapping.choice,
      highRisk,
      requiresConfirmation,
      confirmationPrompt: requiresConfirmation ? `High-risk action. Confirm "${mapping.choice}" by replying: yes ${approvalId || '<id>'} ${mapping.choice}`
        : null,
      taskId: approvalId,
      surfaceReactionContract: SURFACE_REACTION_CONTRACT_VERSION,
    },
  };
}

/** Register permission reactions into the shared MessageActionRegistry. */
export function registerPermissionReactionActions(
  targetMessageId?: string | null,
  mappings: SurfaceReactionMapping[] = DEFAULT_PERMISSION_REACTIONS,
): MessageActionRegistration[] {
  const registry = MessageActionRegistry.getInstance();
  const registered: MessageActionRegistration[] = mappings.map((m) => {
    const action: MessageActionRegistration = {
      actionId: `action-reaction-${m.choice}`,
      controlId: 'agent-permission-choices',
      targetMessageId: targetMessageId ?? null,
      kind: 'reaction',
      requires: ['reactions'],
      payload: { choice: m.choice },
      idempotencyKey: `reaction-perm-${m.choice}:${targetMessageId || 'root'}`,
      label: m.label || m.choice,
      emoji: m.emoji,
      aliases: m.aliases || [],
    };
    registry.registerAction(action);
    return action;
  });
  return registered;
}

/** Suggested reactions to attach on approval prompts when affordance is on. */
export function buildSuggestedPermissionReactions(
  mappings: SurfaceReactionMapping[] = DEFAULT_PERMISSION_REACTIONS,
  targetMessageId?: string | null,
): Array<{ emoji: string; choice: AgentPermissionChoice; label: string }> {
  registerPermissionReactionActions(targetMessageId, mappings);
  return mappings.map((m) => ({
    emoji: m.emoji,
    choice: m.choice,
    label: m.label || m.choice,
  }));
}

/**
 * Confirm a high-risk reaction: user replies "yes <id> once" or just "yes" with context.
 */
export function parseReactionConfirmation(
  raw: string,
  pending: { approvalId: string; choice: AgentPermissionChoice },
): boolean {
  const text = String(raw || '').trim();
  if (!text) return false;
  const lower = text.toLowerCase();
  if (/^(no|nope|cancel|stop|deny|reject|never)\b/.test(lower)) return false;
  if (text === pending.approvalId) return true;
  if (/^yes\b/.test(lower) || /^confirm\b/.test(lower)) {
    return true;
  }
  if (lower.includes(`yes ${pending.approvalId.toLowerCase()}`)) return true;
  return false;
}

export function isReactionDecisionReady(event: SemanticInteractionEvent): boolean {
  if (event.kind !== 'reaction') return false;
  if (event.metadata?.blocked || event.metadata?.unmatchedReaction) return false;
  if (event.metadata?.requiresConfirmation) return false;
  return Boolean(event.choice && (event.approvalId || event.metadata?.taskId));
}

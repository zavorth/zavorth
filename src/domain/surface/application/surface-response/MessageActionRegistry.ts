/**
 * Message Action Registry (Aditivo 2).
 *
 * Single owner for message action registration, affordance requirement checks,
 * budget enforcement, and execution deduplication.
 *
 * Strictly typed (Zero any), English-First, and agnostic of channel implementation details.
 */

import {
  ChannelCapabilityEvidenceStore,
} from '../../../channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  resolveSurfaceProfileForChannel,
  getAffordanceLimits,
} from '../surface-affordance/SurfaceProfileRegistry.js';
import type {
  MessageActionRegistration,
  MessageActionEvaluationResult,
  MessageActionBudgetResult,
  MessageActionKind,
} from './MessageActionContract.js';
import type { SurfaceAffordanceId } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import {
  isCoreMessageActionName,
  CORE_MESSAGE_ACTION_DEFINITIONS,
} from './MessageActionContract.js';

/**
 * Upper bound on live registrations; beyond it the oldest entries are pruned.
 * The registry serves a long-lived gateway process, so unbounded growth is a
 * slow memory leak (one entry per approval prompt otherwise lives forever).
 */
export interface MessageActionRegistryOptions {
  readonly maxRegisteredActions?: number;
  readonly defaultActionTtlMs?: number;
}

const DEFAULT_MAX_REGISTERED_ACTIONS = 5000;
const DEFAULT_ACTION_TTL_MS = 24 * 60 * 60 * 1000;

/** Composition root may override the startup defaults; the domain never reads env itself. */
let defaultOptions: MessageActionRegistryOptions = {};

export function configureMessageActionRegistryDefaults(options: MessageActionRegistryOptions): void {
  defaultOptions = { ...options };
}

export class MessageActionRegistry {
  private static instance: MessageActionRegistry | null = null;

  private readonly actions = new Map<string, MessageActionRegistration>();
  private readonly executions = new Map<string, number>();
  private readonly maxRegisteredActions: number;
  private readonly defaultActionTtlMs: number;

  constructor(options: MessageActionRegistryOptions = {}) {
    const merged = { ...defaultOptions, ...options };
    this.maxRegisteredActions = Math.max(10, merged.maxRegisteredActions ?? DEFAULT_MAX_REGISTERED_ACTIONS);
    this.defaultActionTtlMs = Math.max(1000, merged.defaultActionTtlMs ?? DEFAULT_ACTION_TTL_MS);
  }

  public static getInstance(options?: MessageActionRegistryOptions): MessageActionRegistry {
    if (!MessageActionRegistry.instance) {
      MessageActionRegistry.instance = new MessageActionRegistry(options);
    }
    return MessageActionRegistry.instance;
  }

  public static resetForTests(): void {
    MessageActionRegistry.instance = null;
  }

  /**
   * Drops registrations and execution marks older than ttlMs. Runs
   * automatically on registration past the cap; call explicitly in tests.
   */
  public pruneExpired(ttlMs: number = this.defaultActionTtlMs, nowMs: number = Date.now()): { actions: number; executions: number } {
    let actions = 0;
    const overCap = this.actions.size > this.maxRegisteredActions;
    for (const [actionId, action] of this.actions) {
      const registeredAt = action.registeredAt ? Date.parse(action.registeredAt) : NaN;
      if (Number.isFinite(registeredAt) ? nowMs - registeredAt > ttlMs : overCap) {
        this.actions.delete(actionId);
        actions += 1;
      }
    }
    let executions = 0;
    for (const [key, at] of this.executions) {
      if (nowMs - at > ttlMs) {
        this.executions.delete(key);
        executions += 1;
      }
    }
    return { actions, executions };
  }

  public registerAction(action: MessageActionRegistration): void {
    if (action.name && !isCoreMessageActionName(action.name)) {
      throw new Error(`Invalid message action name: "${action.name}". Must be one of CORE_MESSAGE_ACTION_NAMES.`);
    }
    const def = action.name ? CORE_MESSAGE_ACTION_DEFINITIONS[action.name] : undefined;
    const finalAction: MessageActionRegistration = {
      ...action,
      targetMode: action.targetMode ?? def?.targetMode ?? 'none',
      requires: action.requires && action.requires.length > 0 ? action.requires : (def?.requires ?? []),
      riskCategory: action.riskCategory ?? def?.riskCategory,
      registeredAt: action.registeredAt ?? new Date().toISOString(),
    };
    this.actions.set(action.actionId, finalAction);
    if (this.actions.size > this.maxRegisteredActions) {
      this.pruneExpired();
    }
  }

  public registerActions(actions: readonly MessageActionRegistration[]): void {
    for (const action of actions) {
      this.registerAction(action);
    }
  }

  public getAction(actionId: string): MessageActionRegistration | undefined {
    return this.actions.get(actionId);
  }

  public getActionsByTargetMessage(messageId: string): MessageActionRegistration[] {
    const list: MessageActionRegistration[] = [];
    for (const action of this.actions.values()) {
      if (action.targetMessageId === messageId) {
        list.push(action);
      }
    }
    return list;
  }

  public getActionsByControlId(controlId: string): MessageActionRegistration[] {
    const list: MessageActionRegistration[] = [];
    for (const action of this.actions.values()) {
      if (action.controlId === controlId) {
        list.push(action);
      }
    }
    return list;
  }

  /**
   * Finds a reaction action on a message by exact canonical emoji or alias match.
   * Compares strings with equality/canonicalization — no regex or heuristics.
   */
  public findActionByEmoji(targetMessageId: string, emoji: string): MessageActionRegistration | undefined {
    const normalizedEmoji = emoji.trim();
    for (const action of this.actions.values()) {
      if (action.kind !== 'reaction') continue;
      if (action.targetMessageId && action.targetMessageId !== targetMessageId) continue;

      if (action.emoji && action.emoji.trim() === normalizedEmoji) {
        return action;
      }
      if (action.aliases && action.aliases.some((a) => a.trim() === normalizedEmoji)) {
        return action;
      }
    }
    return undefined;
  }

  /**
   * Evaluates an action's requirements against ChannelCapabilityEvidenceStore.
   * Completely channel-agnostic: zero `if (channel === ...)`.
   */
  public evaluateAction(
    channelId: string,
    action: MessageActionRegistration,
    store: ChannelCapabilityEvidenceStore = ChannelCapabilityEvidenceStore.getInstance(),
    chatId?: string | null,
  ): MessageActionEvaluationResult {
    const missing: SurfaceAffordanceId[] = [];
    let evidenceSource = 'declared';
    let failureReason: string | null = null;

    for (const requiredAffordance of action.requires) {
      const resolution = store.resolveAffordance(channelId, requiredAffordance, chatId);
      evidenceSource = resolution.source;
      if (!resolution.available) {
        missing.push(requiredAffordance);
        // Name the missing affordance first; the declaration provenance is
        // appended so an operator can tell a declared "no" from an observed
        // degradation without losing the actionable part of the message.
        const unavailable = `Affordance '${requiredAffordance}' is not available on channel '${channelId}'`;
        failureReason = resolution.reason && resolution.reason !== 'Static channel profile default'
          ? `${unavailable} (${resolution.reason})`
          : unavailable;
      }
    }

    if (missing.length > 0) {
      return {
        actionId: action.actionId,
        name: action.name,
        controlId: action.controlId,
        kind: action.kind,
        decision: 'degraded',
        reason: failureReason,
        requiredAffordances: action.requires,
        missingAffordances: missing,
        capabilityEvidenceSource: evidenceSource,
      };
    }

    return {
      actionId: action.actionId,
      name: action.name,
      controlId: action.controlId,
      kind: action.kind,
      decision: 'executable',
      requiredAffordances: action.requires,
      missingAffordances: [],
      capabilityEvidenceSource: evidenceSource,
    };
  }

  public evaluateActions(
    channelId: string,
    actions: readonly MessageActionRegistration[],
    store?: ChannelCapabilityEvidenceStore,
  ): MessageActionEvaluationResult[] {
    return actions.map((action) => this.evaluateAction(channelId, action, store));
  }

  /**
   * Enforces message budget using SurfaceAffordanceLimit.maxTotal and maxActionsPerRow.
   */
  public validateActionBudget(
    channelId: string,
    actions: readonly MessageActionRegistration[],
  ): MessageActionBudgetResult {
    const profile = resolveSurfaceProfileForChannel(channelId);
    const limits = getAffordanceLimits(profile, 'inline_buttons');
    const maxAllowed = limits?.maxTotal ?? profile.limits.maxButtons;
    const maxPerRow = limits?.maxPerRow ?? profile.limits.maxActionsPerRow;

    if (actions.length <= maxAllowed) {
      return {
        withinBudget: true,
        totalActions: actions.length,
        maxAllowed,
        maxPerRow,
        droppedActions: [],
      };
    }

    const droppedActions = actions.slice(maxAllowed);
    return {
      withinBudget: false,
      totalActions: actions.length,
      maxAllowed,
      maxPerRow,
      droppedActions,
    };
  }

  /**
   * Atomically records an action execution for idempotency.
   * Returns false if this (chatId, messageId, actorId, actionId, kind) was already executed.
   */
  public recordExecution(
    chatId: string,
    messageId: string,
    actorId: string,
    actionId: string,
    kind: MessageActionKind,
  ): boolean {
    const key = this.buildExecutionKey(chatId, messageId, actorId, actionId, kind);
    if (this.executions.has(key)) {
      return false;
    }
    this.executions.set(key, Date.now());
    if (this.executions.size > this.maxRegisteredActions) {
      this.pruneExpired();
    }
    return true;
  }

  public isExecutionRecorded(
    chatId: string,
    messageId: string,
    actorId: string,
    actionId: string,
    kind: MessageActionKind,
  ): boolean {
    return this.executions.has(this.buildExecutionKey(chatId, messageId, actorId, actionId, kind));
  }

  public getStats(): {
    registeredActionsCount: number;
    recordedExecutionsCount: number;
    maxRegisteredActions: number;
    defaultActionTtlMs: number;
  } {
    return {
      registeredActionsCount: this.actions.size,
      recordedExecutionsCount: this.executions.size,
      maxRegisteredActions: this.maxRegisteredActions,
      defaultActionTtlMs: this.defaultActionTtlMs,
    };
  }

  private buildExecutionKey(
    chatId: string,
    messageId: string,
    actorId: string,
    actionId: string,
    kind: MessageActionKind,
  ): string {
    return `${chatId.trim()}:${messageId.trim()}:${actorId.trim()}:${actionId.trim()}:${kind}`;
  }
}

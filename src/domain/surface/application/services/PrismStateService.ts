import crypto from 'node:crypto';
import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus } from '../../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import type { GenerativeUIReliabilityService } from './GenerativeUIReliabilityService.js';
import {
  PRISM_STATE_CHANNEL,
  PRISM_MAX_PAYLOAD_BYTES,
  PrismInboundMessageSchema,
  type IPrismStateService,
  type PrismInboundMessage,
  type PrismMessageSender,
  type PrismPostMessageResult,
  type PrismOutboundMessage,
} from '../contracts/IPrismStateBridge.js';
import {
  SurfaceWidgetStore,
  WidgetStateVersionConflictError,
  WidgetStatePayloadTooLargeError,
  type WidgetStateRecord,
  type SetWidgetStateInput,
  type PatchWidgetStateInput,
} from '../../widgets/SurfaceWidgetStore.js';

export class WidgetStateRateLimitError extends Error {
  public readonly code = 'RATE_LIMIT_EXCEEDED';
  public constructor(message: string) {
    super(message);
    this.name = 'WidgetStateRateLimitError';
  }
}

export interface PrismRuntimeStateBusDispatcher {
  dispatch(action: {
    readonly domain: string;
    readonly action: string;
    readonly payload?: Record<string, unknown>;
    readonly source?: string;
  }): void | Promise<unknown>;
}

export interface PrismStateServiceOptions {
  readonly widgetStore?: SurfaceWidgetStore;
  readonly eventBus?: AgentRunRuntimeEventBus | null;
  readonly stateBusDispatcher?: PrismRuntimeStateBusDispatcher | null;
  readonly onPrompt?: (text: string, widgetId: string, sessionId: string) => void | Promise<void>;
  readonly onAction?: (action: string, payload: unknown, widgetId: string, sessionId: string) => void | Promise<unknown>;
  readonly sentinelValidator?: (action: string, payload: unknown, widgetId: string) => boolean | Promise<boolean>;
  readonly reliabilityService?: GenerativeUIReliabilityService;
  readonly maxMutationsPerWindow?: number;
  readonly rateLimitWindowMs?: number;
}

type WidgetSubscriber = (record: WidgetStateRecord) => void;

interface RateLimitTracker {
  timestamps: number[];
}

export class PrismStateService implements IPrismStateService {
  private static instance: PrismStateService | null = null;

  private readonly widgetStore: SurfaceWidgetStore;
  private readonly eventBus: AgentRunRuntimeEventBus | null;
  private readonly stateBusDispatcher: PrismRuntimeStateBusDispatcher | null;
  private readonly onPrompt?: (text: string, widgetId: string, sessionId: string) => void | Promise<void>;
  private readonly onAction?: (action: string, payload: unknown, widgetId: string, sessionId: string) => void | Promise<unknown>;
  private readonly sentinelValidator?: (action: string, payload: unknown, widgetId: string) => boolean | Promise<boolean>;
  private readonly reliabilityService?: GenerativeUIReliabilityService;

  private readonly subscribers = new Map<string, Set<WidgetSubscriber>>();
  private readonly remoteSubscribers = new Map<string, Set<PrismMessageSender>>();
  private readonly rateLimits = new Map<string, RateLimitTracker>();

  private readonly maxMutationsPerWindow: number;
  private readonly rateLimitWindowMs: number;

  public constructor(options: PrismStateServiceOptions = {}) {
    this.widgetStore = options.widgetStore ?? new SurfaceWidgetStore();
    this.eventBus = options.eventBus ?? null;
    this.stateBusDispatcher = options.stateBusDispatcher ?? null;
    this.onPrompt = options.onPrompt;
    this.onAction = options.onAction;
    this.sentinelValidator = options.sentinelValidator;
    this.reliabilityService = options.reliabilityService;
    this.maxMutationsPerWindow = options.maxMutationsPerWindow ?? 30;
    this.rateLimitWindowMs = options.rateLimitWindowMs ?? 10_000;
  }

  public static getInstance(options?: PrismStateServiceOptions): PrismStateService {
    if (!PrismStateService.instance) {
      PrismStateService.instance = new PrismStateService(options);
    }
    return PrismStateService.instance;
  }

  public static resetInstance(): void {
    if (PrismStateService.instance) {
      PrismStateService.instance.dispose();
      PrismStateService.instance = null;
    }
  }

  private buildKey(sessionId: string, widgetId: string): string {
    return `${sessionId}:${widgetId}`;
  }

  private checkRateLimit(widgetId: string): boolean {
    const now = Date.now();
    let tracker = this.rateLimits.get(widgetId);
    if (!tracker) {
      tracker = { timestamps: [] };
      this.rateLimits.set(widgetId, tracker);
    }

    tracker.timestamps = tracker.timestamps.filter((ts) => now - ts < this.rateLimitWindowMs);
    if (tracker.timestamps.length >= this.maxMutationsPerWindow) {
      return false;
    }

    tracker.timestamps.push(now);
    return true;
  }

  public async getState(
    widgetId: string,
    sessionId: string,
    tenantId = 'default',
  ): Promise<WidgetStateRecord | null> {
    return this.widgetStore.getWidgetState(widgetId, sessionId, tenantId);
  }

  public async setState(input: SetWidgetStateInput): Promise<WidgetStateRecord> {
    if (!this.checkRateLimit(input.widgetId)) {
      throw new WidgetStateRateLimitError(`Rate limit exceeded for widget '${input.widgetId}'`);
    }

    const record = await this.widgetStore.setWidgetState(input);
    await this.notifyStateChange(record);
    return record;
  }

  public async patchState(input: PatchWidgetStateInput): Promise<WidgetStateRecord> {
    if (!this.checkRateLimit(input.widgetId)) {
      throw new WidgetStateRateLimitError(`Rate limit exceeded for widget '${input.widgetId}'`);
    }

    const record = await this.widgetStore.patchWidgetState(input);
    await this.notifyStateChange(record);
    return record;
  }

  public async deleteState(
    widgetId: string,
    sessionId: string,
    tenantId = 'default',
  ): Promise<boolean> {
    const deleted = await this.widgetStore.deleteWidgetState(widgetId, sessionId, tenantId);
    if (deleted) {
      const key = this.buildKey(sessionId, widgetId);
      this.subscribers.delete(key);
      this.remoteSubscribers.delete(key);
      this.rateLimits.delete(widgetId);
    }
    return deleted;
  }

  public async deleteSessionStates(
    sessionId: string,
    tenantId = 'default',
  ): Promise<number> {
    const deletedCount = await this.widgetStore.deleteSessionStates(sessionId, tenantId);
    for (const key of Array.from(this.subscribers.keys())) {
      if (key.startsWith(`${sessionId}:`)) {
        this.subscribers.delete(key);
      }
    }
    for (const key of Array.from(this.remoteSubscribers.keys())) {
      if (key.startsWith(`${sessionId}:`)) {
        this.remoteSubscribers.delete(key);
      }
    }
    return deletedCount;
  }

  public async pruneExpiredStates(): Promise<number> {
    return this.widgetStore.pruneExpiredStates();
  }

  public async listStates(
    sessionId: string,
    tenantId = 'default',
  ): Promise<readonly WidgetStateRecord[]> {
    return this.widgetStore.listWidgetStates(sessionId, tenantId);
  }

  public subscribeToWidget(
    widgetId: string,
    sessionId: string,
    listener: WidgetSubscriber,
  ): () => void {
    const key = this.buildKey(sessionId, widgetId);
    let subs = this.subscribers.get(key);
    if (!subs) {
      subs = new Set();
      this.subscribers.set(key, subs);
    }
    subs.add(listener);

    return () => {
      const current = this.subscribers.get(key);
      if (current) {
        current.delete(listener);
        if (current.size === 0) {
          this.subscribers.delete(key);
        }
      }
    };
  }

  public getListenerCount(widgetId: string, sessionId: string): number {
    const key = this.buildKey(sessionId, widgetId);
    const local = this.subscribers.get(key)?.size ?? 0;
    const remote = this.remoteSubscribers.get(key)?.size ?? 0;
    return local + remote;
  }

  private async notifyStateChange(record: WidgetStateRecord): Promise<void> {
    const key = this.buildKey(record.sessionId, record.widgetId);

    // 1. Notify local subscribers
    const localSubs = this.subscribers.get(key);
    if (localSubs) {
      for (const listener of localSubs) {
        try {
          listener(record);
        } catch (err) {
          logger.warn('[PrismStateService] Error in local state subscriber', {
            widgetId: record.widgetId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // 2. Notify remote sandboxed frames over postMessage
    const remoteSubs = this.remoteSubscribers.get(key);
    if (remoteSubs) {
      const outboundUpdate: PrismOutboundMessage = {
        channel: PRISM_STATE_CHANNEL,
        type: 'state_update',
        widgetId: record.widgetId,
        sessionId: record.sessionId,
        tenantId: record.tenantId,
        state: record.state,
        version: record.version,
        updatedAt: record.updatedAt,
      };

      for (const sender of remoteSubs) {
        try {
          sender.postMessage(outboundUpdate, '*');
        } catch (err) {
          logger.warn('[PrismStateService] Error notifying remote subscriber', {
            widgetId: record.widgetId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // 3. Emit on AgentRunRuntimeEventBus (canonical agent runtime bus)
    if (this.eventBus) {
      try {
        await this.eventBus.emit('agent.widget.state_changed', {
          widgetId: record.widgetId,
          sessionId: record.sessionId,
          tenantId: record.tenantId,
          state: record.state,
          version: record.version,
          updatedAt: record.updatedAt,
          expiresAt: record.expiresAt,
        });
        await this.eventBus.emit('agent.widget.state', {
          widgetId: record.widgetId,
          sessionId: record.sessionId,
          tenantId: record.tenantId,
          state: record.state,
          version: record.version,
          updatedAt: record.updatedAt,
          expiresAt: record.expiresAt,
        });
      } catch (err) {
        logger.warn('[PrismStateService] Error emitting on AgentRunRuntimeEventBus', {
          widgetId: record.widgetId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // 4. Dispatch to ZavorthRuntimeStateBusService
    if (this.stateBusDispatcher) {
      try {
        await this.stateBusDispatcher.dispatch({
          domain: 'surface',
          action: 'widget.state.update',
          payload: {
            widgetId: record.widgetId,
            sessionId: record.sessionId,
            tenantId: record.tenantId,
            version: record.version,
            state: record.state,
          },
          source: 'prism-state-bridge',
        });
      } catch (err) {
        logger.warn('[PrismStateService] Error dispatching to runtime state bus', {
          widgetId: record.widgetId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  public async handlePostMessage(
    raw: unknown,
    sender?: PrismMessageSender,
  ): Promise<PrismPostMessageResult> {
    if (!raw || typeof raw !== 'object') {
      return { success: false, code: 'INVALID_PAYLOAD', error: 'Payload must be an object' };
    }

    const candidate = raw as Record<string, unknown>;
    if (candidate.channel !== PRISM_STATE_CHANNEL) {
      return { success: false, code: 'IGNORED_CHANNEL' };
    }

    const parsed = PrismInboundMessageSchema.safeParse(candidate);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
      return {
        success: false,
        code: 'VALIDATION_FAILED',
        error: errorMsg,
        response: candidate.widgetId && typeof candidate.widgetId === 'string'
          ? {
              channel: PRISM_STATE_CHANNEL,
              type: 'state_error',
              widgetId: candidate.widgetId,
              error: errorMsg,
              code: 'VALIDATION_FAILED',
            }
          : undefined,
      };
    }

    const message: PrismInboundMessage = parsed.data;

    try {
      switch (message.type) {
        case 'get': {
          const record = await this.getState(
            message.widgetId,
            message.sessionId,
            message.tenantId ?? 'default',
          );
          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'state_update',
            widgetId: message.widgetId,
            sessionId: message.sessionId,
            tenantId: message.tenantId ?? 'default',
            state: record?.state ?? {},
            version: record?.version ?? 0,
            updatedAt: record?.updatedAt ?? new Date().toISOString(),
          };
          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'STATE_GET_SUCCESS', response };
        }

        case 'set': {
          if (!message.userActivation) {
            const errorMsg = 'State mutations from sandboxed widgets require active user activation.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'state_error',
              widgetId: message.widgetId,
              error: errorMsg,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
              error: errorMsg,
              response,
            };
          }
          const record = await this.setState({
            widgetId: message.widgetId,
            sessionId: message.sessionId,
            tenantId: message.tenantId,
            state: message.state,
            expectedVersion: message.expectedVersion,
            ttlMs: message.ttlMs,
          });
          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'state_update',
            widgetId: record.widgetId,
            sessionId: record.sessionId,
            tenantId: record.tenantId,
            state: record.state,
            version: record.version,
            updatedAt: record.updatedAt,
          };
          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'STATE_SET_SUCCESS', response };
        }

        case 'patch': {
          if (!message.userActivation) {
            const errorMsg = 'State mutations from sandboxed widgets require active user activation.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'state_error',
              widgetId: message.widgetId,
              error: errorMsg,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
              error: errorMsg,
              response,
            };
          }
          const record = await this.patchState({
            widgetId: message.widgetId,
            sessionId: message.sessionId,
            tenantId: message.tenantId,
            patch: message.patch,
            expectedVersion: message.expectedVersion,
            ttlMs: message.ttlMs,
          });
          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'state_update',
            widgetId: record.widgetId,
            sessionId: record.sessionId,
            tenantId: record.tenantId,
            state: record.state,
            version: record.version,
            updatedAt: record.updatedAt,
          };
          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'STATE_PATCH_SUCCESS', response };
        }

        case 'subscribe': {
          if (sender) {
            const key = this.buildKey(message.sessionId, message.widgetId);
            let remotes = this.remoteSubscribers.get(key);
            if (!remotes) {
              remotes = new Set();
              this.remoteSubscribers.set(key, remotes);
            }
            remotes.add(sender);

            const record = await this.getState(
              message.widgetId,
              message.sessionId,
              message.tenantId ?? 'default',
            );
            if (record) {
              sender.postMessage(
                {
                  channel: PRISM_STATE_CHANNEL,
                  type: 'state_update',
                  widgetId: record.widgetId,
                  sessionId: record.sessionId,
                  tenantId: record.tenantId,
                  state: record.state,
                  version: record.version,
                  updatedAt: record.updatedAt,
                },
                '*',
              );
            }
          }
          return { success: true, code: 'SUBSCRIBE_SUCCESS' };
        }

        case 'unsubscribe': {
          if (sender) {
            const key = this.buildKey(message.sessionId, message.widgetId);
            const remotes = this.remoteSubscribers.get(key);
            if (remotes) {
              remotes.delete(sender);
              if (remotes.size === 0) {
                this.remoteSubscribers.delete(key);
              }
            }
          }
          return { success: true, code: 'UNSUBSCRIBE_SUCCESS' };
        }

        case 'prompt': {
          // Defense-in-depth: Active user activation gating
          if (!message.userActivation) {
            const errorMsg = 'Interactive prompts from sandboxed widgets require active user activation.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'prompt_ack',
              widgetId: message.widgetId,
              promptId: crypto.randomUUID(),
              status: 'rejected',
              error: errorMsg,
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
              error: errorMsg,
              response,
            };
          }

          // Anti-exploit: Prevent slash command execution from sandbox
          if (message.text.trim().startsWith('/')) {
            const errorMsg = 'Slash commands are forbidden from sandboxed widgets.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'prompt_ack',
              widgetId: message.widgetId,
              promptId: crypto.randomUUID(),
              status: 'rejected',
              error: errorMsg,
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_SLASH_COMMAND_FORBIDDEN',
              error: errorMsg,
              response,
            };
          }

          // Anti-exploit: System command and shell injection defense
          if (isSystemCommandOrInjection(message.text)) {
            const errorMsg = 'System commands and command injection patterns are strictly forbidden from sandboxed widgets.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'prompt_ack',
              widgetId: message.widgetId,
              promptId: crypto.randomUUID(),
              status: 'rejected',
              error: errorMsg,
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_SYSTEM_COMMAND_FORBIDDEN',
              error: errorMsg,
              response,
            };
          }

          // Anti-exploit: Sentinel security policy enforcement
          if (this.sentinelValidator) {
            const sentinelAllowed = await Promise.resolve(
              this.sentinelValidator('prompt', message.text.trim(), message.widgetId),
            );
            if (!sentinelAllowed) {
              const errorMsg = 'Widget prompt blocked by Sentinel security policy.';
              const response: PrismOutboundMessage = {
                channel: PRISM_STATE_CHANNEL,
                type: 'prompt_ack',
                widgetId: message.widgetId,
                promptId: crypto.randomUUID(),
                status: 'rejected',
                error: errorMsg,
              };
              if (sender) sender.postMessage(response, '*');
              return {
                success: false,
                code: 'SECURITY_SENTINEL_POLICY_VIOLATION',
                error: errorMsg,
                response,
              };
            }
          }

          const promptId = crypto.randomUUID();
          if (this.onPrompt) {
            await this.onPrompt(message.text.trim(), message.widgetId, message.sessionId);
          }

          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'prompt_ack',
            widgetId: message.widgetId,
            promptId,
            status: 'accepted',
          };
          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'PROMPT_ACCEPTED', response };
        }

        case 'action': {
          // Actions triggering side effects must carry user activation
          if (!message.userActivation) {
            const errorMsg = 'Widget actions require active user activation.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'action_ack',
              widgetId: message.widgetId,
              actionId: crypto.randomUUID(),
              status: 'rejected',
              error: errorMsg,
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_HUMAN_INTERACTION_REQUIRED',
              error: errorMsg,
              response,
            };
          }

          // Anti-exploit: System command and shell injection defense
          if (
            isSystemCommandOrInjection(message.action) ||
            (typeof message.payload === 'string' && isSystemCommandOrInjection(message.payload))
          ) {
            const errorMsg = 'System commands and command injection patterns are strictly forbidden from sandboxed widgets.';
            const response: PrismOutboundMessage = {
              channel: PRISM_STATE_CHANNEL,
              type: 'action_ack',
              widgetId: message.widgetId,
              actionId: crypto.randomUUID(),
              status: 'rejected',
              error: errorMsg,
            };
            if (sender) sender.postMessage(response, '*');
            return {
              success: false,
              code: 'SECURITY_SYSTEM_COMMAND_FORBIDDEN',
              error: errorMsg,
              response,
            };
          }

          // Anti-exploit: Sentinel security policy enforcement
          if (this.sentinelValidator) {
            const sentinelAllowed = await Promise.resolve(
              this.sentinelValidator(message.action.trim(), message.payload, message.widgetId),
            );
            if (!sentinelAllowed) {
              const errorMsg = 'Widget action blocked by Sentinel security policy.';
              const response: PrismOutboundMessage = {
                channel: PRISM_STATE_CHANNEL,
                type: 'action_ack',
                widgetId: message.widgetId,
                actionId: crypto.randomUUID(),
                status: 'rejected',
                error: errorMsg,
              };
              if (sender) sender.postMessage(response, '*');
              return {
                success: false,
                code: 'SECURITY_SENTINEL_POLICY_VIOLATION',
                error: errorMsg,
                response,
              };
            }
          }

          const actionId = crypto.randomUUID();
          if (this.onAction) {
            await this.onAction(message.action, message.payload, message.widgetId, message.sessionId);
          }

          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'action_ack',
            widgetId: message.widgetId,
            actionId,
            status: 'accepted',
          };
          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'ACTION_ACCEPTED', response };
        }

        case 'resource': {
          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'resource_response',
            widgetId: message.widgetId,
            resourceType: message.resourceType,
            uri: message.uri,
            error: 'Resource requests require an active provider adapter.',
          };
          if (sender) sender.postMessage(response, '*');
          return { success: false, code: 'RESOURCE_NOT_AVAILABLE', response };
        }

        case 'client_error': {
          logger.warn('[PrismStateService] Client runtime error reported from widget sandbox', {
            widgetId: message.widgetId,
            sessionId: message.sessionId,
            errorType: message.errorType,
            message: message.message,
            line: message.line,
            column: message.column,
          });

          // 1. Record in reliability telemetry
          if (this.reliabilityService) {
            this.reliabilityService.recordRender({
              widgetId: message.widgetId,
              template: 'custom',
              success: false,
              errorType: 'render_error',
              errorMessage: `[Client ${message.errorType}] ${message.message}`,
            });
          }

          // 2. Dispatch event on AgentRunRuntimeEventBus
          if (this.eventBus) {
            try {
              await this.eventBus.emit('agent.widget.error' as any, {
                widgetId: message.widgetId,
                sessionId: message.sessionId,
                tenantId: message.tenantId ?? 'default',
                errorType: message.errorType,
                message: message.message,
                stack: message.stack,
                line: message.line,
                column: message.column,
              });
            } catch (busErr) {
              logger.warn('[PrismStateService] Failed to emit agent.widget.error event', busErr);
            }
          }

          // 3. Proactive Self-Healing: Check if widget has stored report data for zero-token fallback
          const record = await this.getState(
            message.widgetId,
            message.sessionId,
            message.tenantId ?? 'default',
          );
          let selfHealingAction: 'morph_template' | 'reload' = 'reload';
          let suggestedTemplate: string | undefined;

          if (record && record.state && typeof record.state === 'object') {
            if (record.state.report || record.state.data) {
              selfHealingAction = 'morph_template';
              suggestedTemplate = 'card-view';
            }
          }

          const response: PrismOutboundMessage = {
            channel: PRISM_STATE_CHANNEL,
            type: 'self_healing',
            widgetId: message.widgetId,
            sessionId: message.sessionId,
            action: selfHealingAction,
            suggestedTemplate,
            message: `Runtime error captured: ${message.message}. Self-healing recommended: ${selfHealingAction}.`,
          };

          if (sender) sender.postMessage(response, '*');
          return { success: true, code: 'CLIENT_ERROR_HANDLED', response };
        }

        default:
          return { success: false, code: 'UNSUPPORTED_TYPE' };
      }
    } catch (err: unknown) {
      let code = 'INTERNAL_ERROR';
      let error = err instanceof Error ? err.message : String(err);

      if (err instanceof WidgetStateVersionConflictError) {
        code = err.code;
      } else if (err instanceof WidgetStatePayloadTooLargeError) {
        code = err.code;
      } else if (
        err instanceof WidgetStateRateLimitError ||
        (err instanceof Error && err.message.includes('Rate limit exceeded'))
      ) {
        code = 'RATE_LIMIT_EXCEEDED';
      }

      const response: PrismOutboundMessage = {
        channel: PRISM_STATE_CHANNEL,
        type: 'state_error',
        widgetId: candidate.widgetId as string,
        error,
        code,
      };

      if (sender) {
        try {
          sender.postMessage(response, '*');
        } catch (error) { logger.debug('Ignore secondary postMessage send error', error); }
      }

      return { success: false, code, error, response };
    }
  }

  public dispose(): void {
    this.subscribers.clear();
    this.remoteSubscribers.clear();
    this.rateLimits.clear();
  }
}

export function isSystemCommandOrInjection(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.startsWith('/')) return true;
  const lower = trimmed.toLowerCase();
  const dangerousPatterns = [
    /\b(cmd(\.exe)?|powershell(\.exe)?|bash|sh|zsh)\b/,
    /\b(rm\s+-rf|del\s+\/[fq]|rmdir\s+\/[sq])\b/,
    /\b(exec|spawn|fork)\s*\(/,
    /\b(curl|wget)\s+.*\|\s*(ba)?sh/,
    /\b(system_command|run_command|os\.system)\b/,
    /\b(cat\s+\/etc\/passwd|type\s+c:\\windows)\b/,
  ];
  return dangerousPatterns.some((pattern) => pattern.test(lower));
}


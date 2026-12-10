import { WorkspaceHookService } from './WorkspaceHookService.js';
import type { WorkspaceProfile } from './WorkspaceProfileService.js';
import { ZavorthAutomationHookService } from '../../../application/services/ZavorthAutomationHookService.js';
import { SystemLifecycleBus } from '../../governance/infrastructure/lifecycle/SystemLifecycleBus.js';

import {
  type ZavorthPluginRuntimeHookEvent,
} from '../../../contracts/core/PluginRuntimeContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export class HookVetoError extends Error {
  public readonly code = 'HOOK_VETO';
  public readonly event: string;
  public readonly reason: string;
  public readonly fatalAbort: boolean;

  constructor(event: string, reason: string, options?: { fatalAbort?: boolean }) {
    super(`Execution vetoed by hook "${event}": ${reason}`);
    this.name = 'HookVetoError';
    this.event = event;
    this.reason = reason;
    this.fatalAbort = options?.fatalAbort === true;
  }
}

export type HookListenerPayload<TContext = Record<string, unknown>> = {
  event: string;
  workspace: string | null;
  context: TContext;
};

export type HookListenerResult<TContext = Record<string, unknown>> =
  | void
  | TContext
  | {
      context?: TContext;
      veto?: boolean;
      abort?: boolean;
      fatalAbort?: boolean;
      vetoReason?: string;
    };

export type HookListener<TContext = Record<string, unknown>> = (
  payload: HookListenerPayload<TContext>,
) => Promise<HookListenerResult<TContext>> | HookListenerResult<TContext>;

export interface HookListenerOptions {
  readonly id?: string;
  readonly name?: string;
  readonly priority?: number;
}

export interface HookListenerRegistration {
  readonly id: string;
  readonly name?: string;
  readonly priority: number;
  readonly listener: HookListener;
}

type ToolHookPipelineRuntime = {
  now?: () => Date;
  workspaceHookService?: WorkspaceHookService;
  automationHookService?: Pick<ZavorthAutomationHookService, 'runEvent'>;
};

export type ToolHookPipelineSnapshot = {
  generatedAt: string;
  events: Array<{
    name: ZavorthPluginRuntimeHookEvent;
    label: string;
    scope: 'gateway' | 'session' | 'tool' | 'runtime' | 'integration' | 'plugin' | 'transport';
  }>;
};

export type ToolHookPipelineResult<TContext = Record<string, unknown>> = {
  event: string;
  workspace: string | null;
  listenerCount: number;
  workspaceHookCount: number;
  automationHookCount?: number;
  automationActionCount?: number;
  automationBlockedActionCount?: number;
  ok: boolean;
  vetoed?: boolean;
  vetoReason?: string;
  fatalAbort?: boolean;
  context: TContext;
};

const BUILTIN_EVENTS: readonly {
  name: ZavorthPluginRuntimeHookEvent;
  label: string;
  scope: 'gateway' | 'session' | 'tool' | 'runtime' | 'integration' | 'plugin' | 'transport';
}[] = [
  { name: 'gateway.before_dispatch', label: 'Before main dispatch', scope: 'gateway' },
  { name: 'gateway.after_dispatch', label: 'After main dispatch', scope: 'gateway' },
  { name: 'session.before_send', label: 'Before sending to a session', scope: 'session' },
  { name: 'session.after_send', label: 'After sending to a session', scope: 'session' },
  { name: 'session.before_spawn', label: 'Before opening a new session', scope: 'session' },
  { name: 'session.after_spawn', label: 'After opening a new session', scope: 'session' },
  { name: 'tool.before_execute', label: 'Before running a tool', scope: 'tool' },
  { name: 'tool.after_execute', label: 'After running a tool', scope: 'tool' },
  { name: 'runtime.before_execute', label: 'Before runtime execution', scope: 'runtime' },
  { name: 'runtime.after_execute', label: 'After runtime execution', scope: 'runtime' },
  { name: 'runtime.exec_failed', label: 'Runtime execution failure', scope: 'runtime' },
  { name: 'integration.before_action', label: 'Before invoking an integration', scope: 'integration' },
  { name: 'integration.after_action', label: 'After invoking an integration', scope: 'integration' },
  { name: 'plugin.before_action', label: 'Before invoking a plugin', scope: 'plugin' },
  { name: 'plugin.after_action', label: 'After invoking a plugin', scope: 'plugin' },
  { name: 'transport.before_action', label: 'Before invoking a remote transport', scope: 'transport' },
  { name: 'transport.after_action', label: 'After invoking a remote transport', scope: 'transport' },
  { name: 'llm.before_request', label: 'Before calling the LLM', scope: 'runtime' },
  { name: 'llm.after_request', label: 'After calling the LLM', scope: 'runtime' },
  { name: 'agent.before_turn', label: 'Before the agent turn', scope: 'runtime' },
  { name: 'agent.after_turn', label: 'After the agent turn', scope: 'runtime' },
  { name: 'memory.before_write', label: 'Before writing memory', scope: 'runtime' },
  { name: 'memory.after_write', label: 'After writing memory', scope: 'runtime' },
  { name: 'channel.before_send', label: 'Before sending to the channel', scope: 'session' },
  { name: 'channel.after_send', label: 'After sending to the channel', scope: 'session' },
  { name: 'shutdown.before', label: 'Before shutdown', scope: 'runtime' },
  { name: 'shutdown.after', label: 'After shutdown', scope: 'runtime' },
] as const;

export class ToolHookPipelineService {
  private static defaultInstance: ToolHookPipelineService | null = null;

  private readonly now: () => Date;
  private readonly workspaceHooks: WorkspaceHookService;
  private readonly automationHooks: Pick<ZavorthAutomationHookService, 'runEvent'>;
  private readonly listeners = new Map<string, Set<HookListenerRegistration>>();
  private readonly customEvents = new Map<
    string,
    { label: string; scope: 'gateway' | 'session' | 'tool' | 'runtime' | 'integration' | 'plugin' | 'transport' }
  >();

  public static getDefaultPipeline(): ToolHookPipelineService {
    if (!ToolHookPipelineService.defaultInstance) {
      ToolHookPipelineService.defaultInstance = new ToolHookPipelineService();
    }
    return ToolHookPipelineService.defaultInstance;
  }

  public static getInstance(): ToolHookPipelineService {
    return ToolHookPipelineService.getDefaultPipeline();
  }

  public static setDefaultPipelineForTesting(inst: ToolHookPipelineService | null): void {
    ToolHookPipelineService.defaultInstance = inst;
  }

  constructor(runtime: ToolHookPipelineRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.workspaceHooks = runtime.workspaceHookService || new WorkspaceHookService();
    this.automationHooks = runtime.automationHookService || new ZavorthAutomationHookService({ now: this.now });
  }

  public registerCustomHook(
    event: string,
    metadata?: {
      label?: string;
      scope?: 'gateway' | 'session' | 'tool' | 'runtime' | 'integration' | 'plugin' | 'transport';
    },
  ): void {
    const normalized = this.normalizeEvent(event);
    this.customEvents.set(normalized, {
      label: metadata?.label || `Custom dynamic hook: ${normalized}`,
      scope: metadata?.scope || 'runtime',
    });
  }

  public buildSnapshot(): ToolHookPipelineSnapshot {
    const combined = new Map<string, {
      name: ZavorthPluginRuntimeHookEvent;
      label: string;
      scope: 'gateway' | 'session' | 'tool' | 'runtime' | 'integration' | 'plugin' | 'transport';
    }>();

    for (const b of BUILTIN_EVENTS) {
      combined.set(b.name, { ...b });
    }
    for (const [evt, meta] of this.customEvents.entries()) {
      combined.set(evt, {
        name: evt as ZavorthPluginRuntimeHookEvent,
        label: meta.label,
        scope: meta.scope,
      });
    }
    for (const activeEvt of this.listActiveEvents()) {
      if (!combined.has(activeEvt)) {
        combined.set(activeEvt, {
          name: activeEvt as ZavorthPluginRuntimeHookEvent,
          label: `Active dynamic hook: ${activeEvt}`,
          scope: 'runtime',
        });
      }
    }

    return {
      generatedAt: this.now().toISOString(),
      events: Array.from(combined.values()),
    };
  }

  public registerListener<TContext = Record<string, unknown>>(
    event: string,
    listener: HookListener<TContext>,
    options?: HookListenerOptions,
  ): () => void {
    const normalizedEvent = this.normalizeEvent(event);
    const bucket = this.listeners.get(normalizedEvent) || new Set<HookListenerRegistration>();
    const registration: HookListenerRegistration = {
      id: options?.id || `listener-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: options?.name,
      priority: options?.priority ?? 100,
      listener: listener as HookListener,
    };
    bucket.add(registration);
    this.listeners.set(normalizedEvent, bucket);
    return () => {
      const current = this.listeners.get(normalizedEvent);
      current?.delete(registration);
    };
  }

  public getActiveListenersCount(event?: string): number {
    if (event) {
      return (this.listeners.get(this.normalizeEvent(event)) || new Set()).size;
    }
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.size;
    }
    return total;
  }

  public listActiveEvents(): readonly string[] {
    const active: string[] = [];
    for (const [evt, bucket] of this.listeners.entries()) {
      if (bucket.size > 0) {
        active.push(evt);
      }
    }
    return active;
  }

  public async run<TContext extends Record<string, unknown> = Record<string, unknown>>(input: {
    event: string;
    workspace?: string | null;
    workspaceProfile?: WorkspaceProfile | Record<string, unknown> | null;
    context?: TContext;
    dryRun?: boolean;
  }): Promise<ToolHookPipelineResult<TContext>> {
    const event = this.normalizeEvent(input.event);
    const workspace = String(input.workspace || '').trim() || null;
    let currentContext = { ...((input.context && typeof input.context === 'object' ? input.context : {}) as TContext) };
    const registered = Array.from(this.listeners.get(event) || []);
    registered.sort((a, b) => b.priority - a.priority);

    let ok = true;
    let vetoed = false;
    let vetoReason: string | undefined;
    let fatalAbort = false;

    for (const reg of registered) {
      try {
        let timeoutHandle: NodeJS.Timeout | undefined;
        let listenerResult: HookListenerResult<Record<string, unknown>> | undefined;
        try {
          listenerResult = await Promise.race([
            Promise.resolve(reg.listener({ event, workspace, context: currentContext })),
            new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(
                () => reject(new Error(`Hook listener "${reg.id}" for "${event}" timed out after 5000ms`)),
                5000,
              );
              timeoutHandle.unref?.();
            }),
          ]);
        } finally {
          if (timeoutHandle) {
            clearTimeout(timeoutHandle);
          }
        }

        if (listenerResult && typeof listenerResult === 'object') {
          const resObj = listenerResult as Record<string, unknown>;
          if ('context' in resObj && resObj.context && typeof resObj.context === 'object') {
            currentContext = { ...currentContext, ...(resObj.context as TContext) };
          } else if (!('veto' in resObj || 'abort' in resObj || 'vetoReason' in resObj)) {
            currentContext = { ...currentContext, ...(resObj as TContext) };
          }
          if (resObj.veto === true || resObj.abort === true) {
            vetoed = true;
            vetoReason = typeof resObj.vetoReason === 'string' ? resObj.vetoReason : 'Vetoed by hook listener';
            fatalAbort = resObj.fatalAbort === true;
            ok = false;
            break;
          }
        }

        const ctxAny = currentContext as Record<string, unknown>;
        if (ctxAny.veto === true || ctxAny.abort === true) {
          vetoed = true;
          vetoReason = typeof ctxAny.vetoReason === 'string' ? ctxAny.vetoReason : 'Vetoed by hook listener';
          fatalAbort = ctxAny.fatalAbort === true;
          ok = false;
          break;
        }
      } catch (err: unknown) {
        if (err instanceof HookVetoError) {
          vetoed = true;
          vetoReason = err.reason;
          fatalAbort = err.fatalAbort === true;
          ok = false;
          break;
        }
        const errorMsg = asErrorLike(err).message;
        logger.warn(`[ToolHookPipelineService] Hook listener "${reg.id}" threw error on "${event}"`, {
          error: errorMsg,
        });
        try {
          SystemLifecycleBus.getInstance().emit('mod:failure', {
            id: reg.id,
            event,
            error: errorMsg,
          });
        } catch (emitError) {
          logger.warn('[ToolHookPipelineService] failed to emit mod:failure', {
            error: asErrorLike(emitError).message,
          });
        }
      }
    }

    if (vetoed) {
      return {
        event,
        workspace,
        listenerCount: registered.length,
        workspaceHookCount: 0,
        ok: false,
        vetoed: true,
        vetoReason,
        fatalAbort,
        context: currentContext,
      };
    }

    let workspaceHookCount = 0;
    let automationHookCount = 0;
    let automationActionCount = 0;
    let automationBlockedActionCount = 0;
    if (workspace) {
      const execution = await this.workspaceHooks.runHooksForEvent({
        workspace,
        source: input.workspaceProfile || null,
        event,
        dryRun: input.dryRun === true,
      });
      workspaceHookCount = execution.hooks.length;
      ok = execution.ok;

      const automation = await this.automationHooks.runEvent({
        workspace,
        event,
        context: currentContext,
        dryRun: input.dryRun === true,
      });
      automationHookCount = automation.matchedHooks;
      automationActionCount = automation.executedActions;
      automationBlockedActionCount = automation.blockedActions;
      ok = ok && automation.ok;
    }

    return {
      event,
      workspace,
      listenerCount: registered.length,
      workspaceHookCount,
      automationHookCount,
      automationActionCount,
      automationBlockedActionCount,
      ok,
      vetoed: false,
      context: currentContext,
    };
  }

  public clear(): void {
    this.listeners.clear();
  }

  private normalizeEvent(value: string): string {
    return String(value || '').trim().toLowerCase();
  }
}

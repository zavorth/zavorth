import { WorkspaceHookService } from './WorkspaceHookService.js';
import type { WorkspaceProfile } from './WorkspaceProfileService.js';
import { ZavorthAutomationHookService } from './ZavorthAutomationHookService.js';

import {
  type ZavorthPluginRuntimeHookEvent,
} from '../contracts/core/PluginRuntimeContract.js';
import { logger } from '../logger.js';
import { asErrorLike } from '../utils/errorLike.js';

export class HookVetoError extends Error {
  public readonly code = 'HOOK_VETO';
  public readonly event: string;
  public readonly reason: string;

  constructor(event: string, reason: string) {
    super(`Execution vetoed by hook "${event}": ${reason}`);
    this.name = 'HookVetoError';
    this.event = event;
    this.reason = reason;
  }
}

type HookListener = (payload: {
  event: string;
  workspace: string | null;
  context: Record<string, unknown>;
}) => Promise<void> | void;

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

export type ToolHookPipelineResult = {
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
  private readonly listeners = new Map<string, Set<HookListener>>();

  public static getDefaultPipeline(): ToolHookPipelineService {
    if (!ToolHookPipelineService.defaultInstance) {
      ToolHookPipelineService.defaultInstance = new ToolHookPipelineService();
    }
    return ToolHookPipelineService.defaultInstance;
  }

  public static setDefaultPipelineForTesting(inst: ToolHookPipelineService | null): void {
    ToolHookPipelineService.defaultInstance = inst;
  }

  constructor(runtime: ToolHookPipelineRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.workspaceHooks = runtime.workspaceHookService || new WorkspaceHookService();
    this.automationHooks = runtime.automationHookService || new ZavorthAutomationHookService({ now: this.now });
  }

  public buildSnapshot(): ToolHookPipelineSnapshot {
    return {
      generatedAt: this.now().toISOString(),
      events: BUILTIN_EVENTS.map((entry) => ({ ...entry })),
    };
  }

  public registerListener(event: string, listener: HookListener): () => void {
    const normalizedEvent = this.normalizeEvent(event);
    const bucket = this.listeners.get(normalizedEvent) || new Set<HookListener>();
    bucket.add(listener);
    this.listeners.set(normalizedEvent, bucket);
    return () => {
      const current = this.listeners.get(normalizedEvent);
      current?.delete(listener);
    };
  }

  public async run(input: {
    event: string;
    workspace?: string | null;
    workspaceProfile?: WorkspaceProfile | Record<string, unknown> | null;
    context?: Record<string, unknown>;
    dryRun?: boolean;
  }): Promise<ToolHookPipelineResult> {
    const event = this.normalizeEvent(input.event);
    const workspace = String(input.workspace || '').trim() || null;
    const context = input.context && typeof input.context === 'object' ? input.context : {};
    const listeners = Array.from(this.listeners.get(event) || []);

    let ok = true;
    let vetoed = false;
    let vetoReason: string | undefined;

    for (const listener of listeners) {
      try {
        let timeoutHandle: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            Promise.resolve(listener({ event, workspace, context })),
            new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(
                () => reject(new Error(`Hook listener for "${event}" timed out after 5000ms`)),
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
        if (context.veto === true || context.abort === true) {
          vetoed = true;
          vetoReason = typeof context.vetoReason === 'string' ? context.vetoReason : 'Vetoed by hook listener';
          ok = false;
          break;
        }
      } catch (err: unknown) {
        if (err instanceof HookVetoError) {
          vetoed = true;
          vetoReason = err.reason;
          ok = false;
          break;
        }
        logger.warn(`[ToolHookPipelineService] Hook listener threw error on "${event}"`, {
          error: asErrorLike(err).message,
        });
      }
    }

    if (vetoed) {
      return {
        event,
        workspace,
        listenerCount: listeners.length,
        workspaceHookCount: 0,
        ok: false,
        vetoed: true,
        vetoReason,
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
        context,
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
      listenerCount: listeners.length,
      workspaceHookCount,
      automationHookCount,
      automationActionCount,
      automationBlockedActionCount,
      ok,
    };
  }

  private normalizeEvent(value: string): string {
    return String(value || '').trim().toLowerCase();
  }
}

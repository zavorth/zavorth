import {
  routeEffort,
  type EffortRouteDecision,
  type EffortRouteKind,
  type EffortRouterInput,
} from './EffortRouterService.js';
import { PlaywrightActionTool } from '../../ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';
import { AppScriptExecutionService } from './AppScriptExecutionService.js';
import type { IZavorthTool } from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export type EffortRouteExecutionStatus = 'completed' | 'blocked' | 'approval_required' | 'failed';

export interface EffortRouteExecutionContext {
  sessionId?: string;
  actorId?: string;
  actionPayload?: Record<string, unknown>;
  approvalId?: string | null;
  instanceProfile?: 'personal' | 'work' | string;
}

export interface EffortRouteExecutionReceipt {
  id: string;
  createdAt: string;
  routeId: string | null;
  routeKind: EffortRouteKind;
  status: EffortRouteExecutionStatus;
  sessionId: string | null;
  actorId: string | null;
  summary: string;
  durationMs: number;
}

export interface EffortRouteExecutionResult {
  ok: boolean;
  status: EffortRouteExecutionStatus;
  routeId: string | null;
  routeKind: EffortRouteKind;
  summary: string;
  data?: Record<string, unknown>;
  error?: string;
  receipt: EffortRouteExecutionReceipt;
}

export type ApiRouteExecutor = (
  routeId: string,
  payload: Record<string, unknown>,
  context: EffortRouteExecutionContext,
) => Promise<{ ok: boolean; summary: string; data?: Record<string, unknown>; error?: string }>;

export interface EffortRouteExecutorOptions {
  browserTool?: Pick<IZavorthTool, 'execute'>;
  appScriptService?: Pick<AppScriptExecutionService, 'run'>;
  apiExecutor?: ApiRouteExecutor;
}

export class EffortRouteExecutorService {
  private readonly browserTool: Pick<IZavorthTool, 'execute'>;
  private readonly appScriptService: Pick<AppScriptExecutionService, 'run'>;
  private readonly apiExecutor?: ApiRouteExecutor;

  constructor(options: EffortRouteExecutorOptions = {}) {
    this.browserTool = options.browserTool || new PlaywrightActionTool();
    this.appScriptService = options.appScriptService || new AppScriptExecutionService();
    this.apiExecutor = options.apiExecutor;
  }

  public async routeAndExecute(
    input: EffortRouterInput,
    context: EffortRouteExecutionContext = {},
  ): Promise<EffortRouteExecutionResult> {
    const decision = routeEffort(input);
    return await this.execute(decision, context);
  }

  public async execute(
    decision: EffortRouteDecision,
    context: EffortRouteExecutionContext = {},
  ): Promise<EffortRouteExecutionResult> {
    const startTime = Date.now();
    const sessionId = context.sessionId || null;
    const actorId = context.actorId || null;

    if (!decision.selected) {
      const durationMs = Date.now() - startTime;
      const receipt: EffortRouteExecutionReceipt = {
        id: `effort-exec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        routeId: null,
        routeKind: 'none',
        status: 'blocked',
        sessionId,
        actorId,
        summary: decision.explanation,
        durationMs,
      };
      return {
        ok: false,
        status: 'blocked',
        routeId: null,
        routeKind: 'none',
        summary: decision.explanation,
        receipt,
      };
    }

    const route = decision.selected;

    if (decision.policy.blocked) {
      const durationMs = Date.now() - startTime;
      const receipt: EffortRouteExecutionReceipt = {
        id: `effort-exec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        routeId: route.id,
        routeKind: route.kind,
        status: 'blocked',
        sessionId,
        actorId,
        summary: `Execution blocked by risk policy: ${decision.policy.action || 'denied'}.`,
        durationMs,
      };
      return {
        ok: false,
        status: 'blocked',
        routeId: route.id,
        routeKind: route.kind,
        summary: receipt.summary,
        receipt,
      };
    }

    if (decision.policy.approvalRequired && !context.approvalId) {
      const durationMs = Date.now() - startTime;
      const receipt: EffortRouteExecutionReceipt = {
        id: `effort-exec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        routeId: route.id,
        routeKind: route.kind,
        status: 'approval_required',
        sessionId,
        actorId,
        summary: `Route ${route.id} requires explicit operator approval before execution.`,
        durationMs,
      };
      return {
        ok: false,
        status: 'approval_required',
        routeId: route.id,
        routeKind: route.kind,
        summary: receipt.summary,
        receipt,
      };
    }

    try {
      switch (route.kind) {
        case 'browser':
          return await this.executeBrowserRoute(route.id, context, startTime);
        case 'script':
          return await this.executeScriptRoute(route.id, context, startTime);
        case 'api':
          return await this.executeApiRoute(route.id, context, startTime);
        default: {
          const durationMs = Date.now() - startTime;
          const summary = `Route kind '${route.kind}' does not have a live executor configured.`;
          const receipt: EffortRouteExecutionReceipt = {
            id: `effort-exec-${Date.now()}`,
            createdAt: new Date().toISOString(),
            routeId: route.id,
            routeKind: route.kind,
            status: 'failed',
            sessionId,
            actorId,
            summary,
            durationMs,
          };
          return {
            ok: false,
            status: 'failed',
            routeId: route.id,
            routeKind: route.kind,
            summary,
            receipt,
          };
        }
      }
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const errorMessage = error instanceof Error ? err.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`[EffortRouteExecutorService] Route execution failed: ${errorMessage}`);
      const receipt: EffortRouteExecutionReceipt = {
        id: `effort-exec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        routeId: route.id,
        routeKind: route.kind,
        status: 'failed',
        sessionId,
        actorId,
        summary: `Execution threw an unhandled error: ${errorMessage}`,
        durationMs,
      };
      return {
        ok: false,
        status: 'failed',
        routeId: route.id,
        routeKind: route.kind,
        summary: receipt.summary,
        error: errorMessage,
        receipt,
      };
    }
  }

  private async executeBrowserRoute(
    routeId: string,
    context: EffortRouteExecutionContext,
    startTime: number,
  ): Promise<EffortRouteExecutionResult> {
    const payload = context.actionPayload || {};
    const browserArgs: Record<string, unknown> = {
      action: payload.action || 'navigate',
      ...payload,
    };
    if (context.instanceProfile && !browserArgs.instanceProfile) {
      browserArgs.instanceProfile = context.instanceProfile;
    }

    const result = await this.browserTool.execute(browserArgs, {
      sessionId: context.sessionId || context.instanceProfile || 'effort_browser_session',
      approvalId: context.approvalId || null,
    });

    const durationMs = Date.now() - startTime;
    const ok = result.success === true;
    const status: EffortRouteExecutionStatus = ok ? 'completed' : 'failed';
    const summary = result.message || (ok ? 'Browser action completed successfully.' : result.error || 'Browser action failed.');

    const receipt: EffortRouteExecutionReceipt = {
      id: `effort-exec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      routeId,
      routeKind: 'browser',
      status,
      sessionId: context.sessionId || null,
      actorId: context.actorId || null,
      summary,
      durationMs,
    };

    const data = typeof result.data === 'object' && result.data !== null && !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : undefined;

    return {
      ok,
      status,
      routeId,
      routeKind: 'browser',
      summary,
      data,
      error: result.error,
      receipt,
    };
  }

  private async executeScriptRoute(
    routeId: string,
    context: EffortRouteExecutionContext,
    startTime: number,
  ): Promise<EffortRouteExecutionResult> {
    const payload = context.actionPayload || {};
    const script = typeof payload.script === 'string' ? payload.script : '';
    const adapterId = typeof payload.adapterId === 'string' ? payload.adapterId : routeId;

    const res = await this.appScriptService.run({
      adapterId,
      script,
      dryRun: false,
      approved: Boolean(context.approvalId),
      approvalId: context.approvalId || undefined,
    });

    const durationMs = Date.now() - startTime;
    const ok = res.ok && res.status === 'executed';
    const status: EffortRouteExecutionStatus =
      res.status === 'executed'
        ? 'completed'
        : res.status === 'approval_required'
          ? 'approval_required'
          : res.status === 'blocked'
            ? 'blocked'
            : 'failed';

    const summary = res.summary || (ok ? 'Script executed successfully.' : 'Script execution failed.');

    const receipt: EffortRouteExecutionReceipt = {
      id: `effort-exec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      routeId,
      routeKind: 'script',
      status,
      sessionId: context.sessionId || null,
      actorId: context.actorId || null,
      summary,
      durationMs,
    };

    return {
      ok,
      status,
      routeId,
      routeKind: 'script',
      summary,
      data: {
        stdout: res.stdout,
        stderr: res.stderr,
        executionId: res.executionId,
      },
      receipt,
    };
  }

  private async executeApiRoute(
    routeId: string,
    context: EffortRouteExecutionContext,
    startTime: number,
  ): Promise<EffortRouteExecutionResult> {
    const payload = context.actionPayload || {};

    if (this.apiExecutor) {
      const res = await this.apiExecutor(routeId, payload, context);
      const durationMs = Date.now() - startTime;
      const status: EffortRouteExecutionStatus = res.ok ? 'completed' : 'failed';
      const receipt: EffortRouteExecutionReceipt = {
        id: `effort-exec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        routeId,
        routeKind: 'api',
        status,
        sessionId: context.sessionId || null,
        actorId: context.actorId || null,
        summary: res.summary,
        durationMs,
      };
      return {
        ok: res.ok,
        status,
        routeId,
        routeKind: 'api',
        summary: res.summary,
        data: res.data,
        error: res.error,
        receipt,
      };
    }

    const durationMs = Date.now() - startTime;
    const summary = `API route '${routeId}' previewed and eligible.`;
    const receipt: EffortRouteExecutionReceipt = {
      id: `effort-exec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      routeId,
      routeKind: 'api',
      status: 'completed',
      sessionId: context.sessionId || null,
      actorId: context.actorId || null,
      summary,
      durationMs,
    };

    return {
      ok: true,
      status: 'completed',
      routeId,
      routeKind: 'api',
      summary,
      data: payload,
      receipt,
    };
  }
}

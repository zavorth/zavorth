import {
  isTaskRouteEffort,
  isTaskRouteRole,
  TASK_ROUTE_EFFORTS,
  TASK_ROUTE_ROLES,
} from '../../../../contracts/runtime/TaskRouteContract.js';
import {
  normalizeRoleSurface,
  resolveLlmRoleScopeId,
} from '../../../../contracts/runtime/LlmRoleRoutingContract.js';
import { ProviderFactory } from '../adapters/ProviderFactory.js';
import { TaskRouteService, type TaskRouteResolution } from './TaskRouteService.js';

export type TaskRouteSurfaceCommandContext = {
  userId?: string | null;
  surface?: string | null;
  roleScopeId?: string | null;
  isProviderUsable: (name: string) => boolean;
  defaultModelForProvider?: (provider: string) => string;
  resolveSelection?: (target: string) => {
    effectiveProviderName?: string | null;
    modelName?: string | null;
  } | null;
  usageTargets?: () => string[];
};

const USAGE =
  'Usage: /routes status | /routes set <kind[/subtype]> <provider[/model]> [effort <e>] [role <r>] | /routes remove <key>';

export class TaskRouteSurfaceCommands {
  constructor(private readonly routes = new TaskRouteService()) {}

  public resolveScope(ctx: TaskRouteSurfaceCommandContext): string {
    if (ctx.roleScopeId && String(ctx.roleScopeId).trim()) {
      return String(ctx.roleScopeId).trim();
    }
    return resolveLlmRoleScopeId({
      userId: ctx.userId,
      surface: normalizeRoleSurface(ctx.surface),
    });
  }

  public formatStatus(ctx: TaskRouteSurfaceCommandContext): string {
    const scopeId = this.resolveScope(ctx);
    const list = this.routes.listRoutes(scopeId);
    const lines = [
      `scope: ${scopeId}`,
      list.length === 0
        ? 'No task routes configured.'
        : 'Task routes:',
      ...list.map((entry) => {
        const effort = entry.effort || 'inherit';
        const role = entry.role || '-';
        const model = entry.model || '(provider default)';
        return `- ${entry.key}: ${entry.provider}/${model} effort=${effort} role=${role}`;
      }),
      '',
      USAGE,
    ];
    return lines.join('\n');
  }

  public handleRouteArgs(
    ctx: TaskRouteSurfaceCommandContext,
    args: string,
  ): { handled: boolean; text: string | null } {
    const raw = String(args || '').trim();
    const lower = raw.toLowerCase();

    if (!raw || lower === 'status' || lower === 'show' || lower === 'list') {
      return { handled: true, text: this.formatStatus(ctx) };
    }

    if (lower.startsWith('set ')) {
      return { handled: true, text: this.handleSet(ctx, raw.slice(4).trim()) };
    }

    if (lower.startsWith('remove ') || lower.startsWith('clear ')) {
      const key = raw.split(/\s+/).slice(1).join(' ').trim();
      if (!key) {
        return { handled: true, text: USAGE };
      }
      const scopeId = this.resolveScope(ctx);
      this.routes.removeRoute(scopeId, key, 'slash');
      return {
        handled: true,
        text: `Removed task route "${key}".\n${this.formatStatus(ctx)}`,
      };
    }

    return { handled: false, text: null };
  }

  private handleSet(ctx: TaskRouteSurfaceCommandContext, body: string): string {
    const tokens = body.split(/\s+/).filter(Boolean);
    if (tokens.length < 2) {
      return USAGE;
    }

    const key = tokens[0];
    const target = tokens[1];
    let effort: string | null = null;
    let role: string | null = null;

    for (let i = 2; i < tokens.length; i += 2) {
      const flag = tokens[i].toLowerCase();
      const value = tokens[i + 1];
      if (!value) return USAGE;
      if (flag === 'effort') {
        effort = value.toLowerCase();
        if (!isTaskRouteEffort(effort)) {
          return `Invalid effort "${value}". Allowed: ${TASK_ROUTE_EFFORTS.join(', ')}.`;
        }
      } else if (flag === 'role') {
        role = value.toLowerCase();
        if (!isTaskRouteRole(role)) {
          return `Invalid role "${value}". Allowed: ${TASK_ROUTE_ROLES.join(', ')}.`;
        }
      } else {
        return USAGE;
      }
    }

    const selection = ctx.resolveSelection?.(target) || null;
    const provider =
      selection?.effectiveProviderName ||
      ProviderFactory.normalizeProviderName(target.split(/[/\s]/)[0] || '');
    const model =
      selection?.modelName ||
      target.split(/[/\s]/).slice(1).join(' ') ||
      ctx.defaultModelForProvider?.(provider) ||
      '';

    if (!provider) {
      const targets = ctx.usageTargets?.() || [];
      return `Could not resolve provider from "${target}".${targets.length ? ` Try: ${targets.join(', ')}` : ''}`;
    }

    const scopeId = this.resolveScope(ctx);
    this.routes.setRoute(
      scopeId,
      key,
      {
        provider,
        model,
        effort: effort as TaskRouteResolution['binding']['effort'],
        role: role as TaskRouteResolution['binding']['role'],
      },
      'slash',
    );
    return `Task route saved.\n${this.formatStatus(ctx)}`;
  }
}

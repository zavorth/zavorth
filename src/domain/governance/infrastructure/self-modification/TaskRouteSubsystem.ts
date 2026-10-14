import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type {
  TaskRouteEffort,
  TaskRouteRole,
  TaskRouteBinding,
} from '../../../../contracts/runtime/TaskRouteContract.js';
import { TaskRouteService } from '../../../src/domain/providers/infrastructure/llm/TaskRouteService.js';
import { config } from '../../../../config/index.js';

const ALLOWED_OPERATIONS = ['set', 'remove'] as const;
const ALLOWED_EFFORTS: readonly TaskRouteEffort[] = ['none', 'low', 'medium', 'high', 'xhigh'];
const ALLOWED_ROLES: readonly TaskRouteRole[] = ['default', 'strong', 'background'];

type RouteChangeOperation = (typeof ALLOWED_OPERATIONS)[number];

type RouteChangeFields = {
  readonly operation: RouteChangeOperation;
  readonly taskKey: string;
  readonly provider?: string;
  readonly model?: string;
  readonly effort?: TaskRouteEffort;
  readonly role?: TaskRouteRole;
};

export class TaskRouteSubsystem implements SelfConfigSubsystem {
  public readonly id = 'llm-routes';
  public readonly sensitivity = 'normal' as const;

  private readonly routeService: TaskRouteService;
  private readonly scopeId: string;

  constructor(options: { routeService?: TaskRouteService; scopeId?: string } = {}) {
    this.routeService = options.routeService || new TaskRouteService();
    this.scopeId =
      options.scopeId || String(config.llmProvider || 'global').trim().toLowerCase() || 'global';
  }

  public describe(): SelfConfigDescription {
    const routes = this.routeService.listRoutes(this.scopeId);
    return {
      summary: `Per-task model routes for scope "${this.scopeId}" (provider/model/effort/role per task key).`,
      state: {
        scopeId: this.scopeId,
        routeCount: routes.length,
        routes,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'taskKey'],
        properties: {
          operation: {
            type: 'string',
            enum: [...ALLOWED_OPERATIONS],
            description: 'set creates or replaces a route; remove deletes it.',
          },
          taskKey: {
            type: 'string',
            description: 'Task route key. Examples: code, code/debugging, research/web_research, *.',
          },
          provider: {
            type: 'string',
            description: 'Provider id. Required for operation=set. Example: gemini, openai, opencode.',
          },
          model: {
            type: 'string',
            description: 'Model id. Required for operation=set.',
          },
          effort: {
            type: 'string',
            enum: [...ALLOWED_EFFORTS],
            description: 'Optional reasoning effort for operation=set.',
          },
          role: {
            type: 'string',
            enum: [...ALLOWED_ROLES],
            description: 'Optional LLM role binding for operation=set.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const fields = this.readFields(change, errors);
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    if (fields.operation === 'set' && (!fields.provider || !fields.model)) {
      errors.push('Fields "provider" and "model" are required for operation "set".');
    }
    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const errors: string[] = [];
    const fields = this.readFields(change, errors);
    if (errors.length > 0 || (fields.operation === 'set' && (!fields.provider || !fields.model))) {
      throw new Error(
        `Route change rejected: ${errors.join(' ') || 'Fields "provider" and "model" are required for operation "set".'}`,
      );
    }
    const taskKey = fields.taskKey || '';
    if (fields.operation === 'remove') {
      const table = this.routeService.removeRoute(this.scopeId, taskKey, 'chat');
      return {
        status: 'applied',
        operation: fields.operation,
        taskKey,
        scopeId: this.scopeId,
        routes: table.routes,
      };
    }
    const table = this.routeService.setRoute(
      this.scopeId,
      taskKey,
      {
        provider: fields.provider,
        model: fields.model,
        effort: fields.effort ?? null,
        role: fields.role ?? null,
      },
      'chat',
    );
    return {
      status: 'applied',
      operation: fields.operation,
      taskKey,
      scopeId: this.scopeId,
      routes: table.routes,
    };
  }

  private readFields(
    change: Record<string, unknown>,
    errors: string[],
  ): Partial<RouteChangeFields> {
    const operation = String(change.operation || '').trim().toLowerCase();
    if (!ALLOWED_OPERATIONS.includes(operation as RouteChangeOperation)) {
      errors.push(`Field "operation" must be one of: ${ALLOWED_OPERATIONS.join(', ')}.`);
    }
    const taskKey = String(change.taskKey || '').trim();
    if (!taskKey) {
      errors.push('Field "taskKey" is required.');
    }
    const provider = change.provider !== undefined ? String(change.provider).trim() : undefined;
    const model = change.model !== undefined ? String(change.model).trim() : undefined;
    let effort: TaskRouteEffort | undefined;
    if (change.effort !== undefined && change.effort !== null) {
      const raw = String(change.effort).trim().toLowerCase();
      if (!ALLOWED_EFFORTS.includes(raw as TaskRouteEffort)) {
        errors.push(`Field "effort" must be one of: ${ALLOWED_EFFORTS.join(', ')}.`);
      } else {
        effort = raw as TaskRouteEffort;
      }
    }
    let role: TaskRouteRole | undefined;
    if (change.role !== undefined && change.role !== null) {
      const raw = String(change.role).trim().toLowerCase();
      if (!ALLOWED_ROLES.includes(raw as TaskRouteRole)) {
        errors.push(`Field "role" must be one of: ${ALLOWED_ROLES.join(', ')}.`);
      } else {
        role = raw as TaskRouteRole;
      }
    }
    return {
      operation: operation as RouteChangeOperation,
      taskKey,
      ...(provider !== undefined ? { provider } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(effort !== undefined ? { effort } : {}),
      ...(role !== undefined ? { role } : {}),
    };
  }

  public snapshot(): Record<string, unknown> {
    const table = this.routeService.load(this.scopeId);
    return {
      scopeId: this.scopeId,
      routes: { ...table.routes },
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (snapshot && typeof snapshot.routes === 'object' && snapshot.routes !== null) {
      const routes = snapshot.routes as Record<string, TaskRouteBinding>;
      this.routeService.save(this.scopeId, {
        version: 1,
        routes,
        updatedAt: new Date().toISOString(),
        source: 'system',
      });
    }
  }

  public healthcheck(): boolean {
    return true;
  }
}

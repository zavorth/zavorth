import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { SystemIntrospectionService } from '../../../domain/observability/introspection/SystemIntrospectionService.js';
import type {
  CapabilityReadinessState,
  IntrospectableCategory,
  SystemIntrospectionFilter,
} from '../../../contracts/introspection/SystemIntrospectionContract.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export class SystemIntrospectTool extends BaseTool {
  public readonly name = 'system_introspect';
  public readonly description =
    'Introspects Zavorth runtime capabilities, readiness states (operational, unconfigured, partial_stub, disabled_by_policy, degraded), task routes, channels, tools, mods, UI extensions, visual components (desktop/dashboard screens), and governance posture. Returns live ground-truth evidence.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'system-runtime',
      requiredTrustLevel: 'read_only',
      tags: ['system', 'introspection'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      category: {
        type: 'string',
        enum: [
          'all',
          'provider',
          'model',
          'task_route',
          'channel',
          'skill',
          'tool',
          'mod',
          'subsystem',
          'surface',
          'ui_extension',
          'visual_component',
          'path_grant',
          'connector',
        ],
        description: 'Category of resources to introspect. Defaults to "all".',
      },
      targetId: {
        type: 'string',
        description:
          'Optional specific resource identifier to inspect in detail (e.g. "telegram", "code", "llm-routes").',
      },
      state: {
        type: 'string',
        enum: ['operational', 'unconfigured', 'partial_stub', 'disabled_by_policy', 'degraded'],
        description: 'Optional filter by readiness state.',
      },
      includeSchemas: {
        type: 'boolean',
        description: 'Whether to include configuration schemas for resources.',
      },
    },
  };

  private readonly service: SystemIntrospectionService;

  constructor(service?: SystemIntrospectionService) {
    super();
    this.service = service || SystemIntrospectionService.getInstance();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const rawCategory = typeof args.category === 'string' ? args.category.trim() : undefined;
    const category: IntrospectableCategory | undefined =
      rawCategory && rawCategory !== 'all' ? (rawCategory as IntrospectableCategory) : undefined;

    const targetId = typeof args.targetId === 'string' && args.targetId.trim().length > 0
      ? args.targetId.trim()
      : undefined;

    const state = typeof args.state === 'string'
      ? (args.state.trim() as CapabilityReadinessState)
      : undefined;

    const includeSchemas = args.includeSchemas === true;

    const filter: SystemIntrospectionFilter = {
      category,
      targetId,
      state,
      includeSchemas,
    };

    const view = await this.service.introspect(filter);
    return JSON.stringify(view, null, 2);
  }
}

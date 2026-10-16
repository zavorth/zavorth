/**
 * ActivateCapabilitiesTool — runtime adapter for the canonical
 * `activate_capabilities` meta-tool descriptor defined by
 * NaturalCapabilityDiscoveryService.
 *
 * The descriptor stays the single source of discovery semantics; this adapter
 * only bridges it into the BaseTool ecosystem consumed by the bootstrap
 * ToolRegistry. It enforces the F1 tool execution failure contract: every
 * failure is returned as a serialized ToolExecutionFailure payload, never a
 * silent empty string.
 *
 * Mid-turn materialization is owned by the native tool loop
 * (AgentRunToolCallRepair.handleActivateCapabilitiesCall), which intercepts
 * activate_capabilities calls and pushes the recommended governed tools into
 * the run tool list for the next native round — the same mechanism the
 * compact tool catalog uses today.
 */

import { BaseTool } from './BaseTool.js';
import {
  NaturalCapabilityDiscoveryService,
  resolveActivateCapabilitiesCall,
} from '../../execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import {
  buildToolExecutionFailure,
  serializeToolFailure,
} from './ToolExecutionFailure.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export class ActivateCapabilitiesTool extends BaseTool {
  public readonly name = 'activate_capabilities';
  public readonly description =
    'Dynamically discover and activate tools or MCP capabilities mid-turn based on semantic intent, a capability family, or explicit tool names.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'agent-runtime',
      requiredTrustLevel: 'read_only',
      tags: ['capability', 'activation', 'discovery'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string',
        description:
          'Natural language intent or capability name to discover and pull mid-turn into active agent context.',
      },
      family: {
        type: 'string',
        description:
          'Optional capability family or intent category (e.g. web-research, memory-recall, shell-execution). Alternative to query for machine-style activation.',
      },
      tools: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of specific tool names to activate immediately.',
      },
      limit: {
        type: 'number',
        description:
          'Optional maximum number of governed tools to materialize for the next native round (1-4, default 4).',
      },
    },
    required: ['query'],
  };

  private readonly discoveryService: NaturalCapabilityDiscoveryService;

  constructor(discoveryService: NaturalCapabilityDiscoveryService) {
    super();
    this.discoveryService = discoveryService;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const resolution = resolveActivateCapabilitiesCall(this.discoveryService, args);
      if (resolution.status === 'failed') {
        return serializeToolFailure(resolution.failure);
      }
      return JSON.stringify({
        activatedTools: resolution.activatedTools,
        recommendations: resolution.recommendations,
        intentCategory: resolution.intentCategory,
        summary: resolution.summary,
      });
    } catch (err: unknown) {
      return serializeToolFailure(
        buildToolExecutionFailure({
          error: err,
          operation: 'capability activation',
        }),
      );
    }
  }
}

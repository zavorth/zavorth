import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import {
  TOOL_DECLARATIVE_METADATA_KEY,
  type ToolDeclarativeMetadata,
  type ToolTrustLevel,
} from './ToolDeclarativeMetadata.js';

const DEFAULT_PARAMETERS: ToolDefinition['parameters'] = {
  type: 'object',
  properties: {
    input: {
      type: 'object',
      description: 'Capability input payload',
    },
  },
};

/**
 * Capability-verb vocabulary for trust classification of dynamic plugin tools
 * (capability semantics, never tool-name lists). Write-like capability verbs
 * require a workspace-level session; system-level verbs require admin trust.
 */
const WRITE_CAPABILITY_VERBS = new Set([
  'write', 'add', 'create', 'move', 'complete', 'update', 'delete', 'remove',
  'deploy', 'install', 'send', 'apply', 'draft',
]);
const SYSTEM_CAPABILITY_VERBS = new Set(['forge', 'admin', 'shell', 'exec', 'selfmod']);

function slugToken(value: string): string | null {
  const slug = value.replace(/[^a-z0-9-]/g, '');
  return /^[a-z0-9][a-z0-9-]*$/.test(slug) ? slug : null;
}

/**
 * Derives the declarative self-description of a dynamic plugin capability
 * tool from its own identity segments (`plugin.<pluginId>.<capability...>`).
 * Deterministic, offline, and free of tool-name lists.
 */
export function derivePluginCapabilityDeclarativeMetadata(
  toolName: string,
  trustOverride?: ToolTrustLevel,
): ToolDeclarativeMetadata {
  const segments = toolName.toLowerCase().split(/[._:-]/).filter(Boolean);
  const pluginSegment = (segments[0] === 'plugin' ? segments[1] : segments[0]) || 'plugin';
  const capabilitySegments = (segments[0] === 'plugin' ? segments.slice(2) : segments.slice(1))
    .map(slugToken)
    .filter((token): token is string => token !== null);

  const requiredTrustLevel: ToolTrustLevel = trustOverride
    ?? (segments.some((segment) => SYSTEM_CAPABILITY_VERBS.has(segment)) ? 'system_admin'
      : segments.some((segment) => WRITE_CAPABILITY_VERBS.has(segment)) ? 'workspace_write'
        : 'read_only');

  const tags = Array.from(new Set(['plugin', pluginSegment, ...capabilitySegments])).slice(0, 8);
  if (tags.length === 0) tags.push('plugin');

  return {
    category: `plugin-${pluginSegment}`,
    requiredTrustLevel,
    tags,
    exposure: 'on-demand',
  };
}

export class PluginCapabilityTool extends BaseTool {
  readonly name: string;
  readonly description: string;
  readonly parameters: ToolDefinition['parameters'];
  declare readonly metadata: ToolDefinition['metadata'];
  private readonly run: (args: Record<string, unknown>) => Promise<unknown>;

  constructor(options: {
    name: string;
    description: string;
    execute: (args: Record<string, unknown>) => Promise<unknown>;
    parameters?: ToolDefinition['parameters'];
    requiredTrustLevel?: ToolTrustLevel;
  }) {
    super();
    this.name = String(options.name || '').trim();
    this.description = String(options.description || '').trim() || this.name;
    this.parameters = options.parameters || DEFAULT_PARAMETERS;
    this.metadata = {
      [TOOL_DECLARATIVE_METADATA_KEY]: derivePluginCapabilityDeclarativeMetadata(
        this.name,
        options.requiredTrustLevel,
      ),
    };
    this.run = options.execute;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const result = await this.run(args || {});
    if (typeof result === 'string') {
      return result;
    }
    if (result === undefined || result === null) {
      return serializeToolFailure(
        buildToolExecutionFailure({
          error: 'Plugin capability completed without observable output.',
          code: 'UNKNOWN',
          operation: 'plugin capability execution',
          recoverable: true,
        }),
      );
    }
    try {
      return JSON.stringify(result);
    } catch {
      return serializeToolFailure(
        buildToolExecutionFailure({
          error: 'Plugin capability output is not serializable.',
          code: 'PARSE_ERROR',
          operation: 'plugin capability execution',
        }),
      );
    }
  }
}

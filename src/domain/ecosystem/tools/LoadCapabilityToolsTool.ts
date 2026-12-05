import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from './BaseTool.js';
import type { ToolRegistry } from './ToolRegistry.js';

/**
 * Unified on-demand capability loader across MCP tools, plugins, skills, and
 * deferred runtime tools. Returns full parameter schemas for matching tools
 * without dumping every tool schema into the initial prompt.
 */
export class LoadCapabilityToolsTool extends BaseTool {
  public readonly name = 'load_capability_tools';

  public readonly description =
    'Search and load full parameter schemas for deferred MCP, plugin, skill, or runtime tools on demand.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      names: {
        type: 'array',
        items: { type: 'string' },
        description: 'Exact tool names to load full schemas for.',
      },
      query: {
        type: 'string',
        description: 'Keyword to search across tool names, descriptions, and categories (mcp, plugin, skill).',
      },
      group: {
        type: 'string',
        description: 'Optional namespace prefix or category (e.g. "mcp", "plugin", "skill").',
      },
      limit: {
        type: 'number',
        description: 'Maximum number of matching tools to return (default 15).',
      },
    },
  };

  constructor(
    private readonly registry: Pick<ToolRegistry, 'getTool' | 'getAllTools'>,
    private readonly onActivate?: (toolNames: readonly string[]) => void,
  ) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const requestedNames = Array.isArray(args.names)
      ? args.names.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const query = String(args.query || '').trim().toLowerCase();
    const group = String(args.group || '').trim().toLowerCase();
    const rawLimit = Number(args.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(50, Math.floor(rawLimit)) : 15;

    const matched: BaseTool[] = [];
    const seen = new Set<string>();

    for (const name of requestedNames) {
      const found = this.registry.getTool(name);
      if (found && !seen.has(found.name)) {
        matched.push(found);
        seen.add(found.name);
      }
    }

    if (matched.length < limit && (query || group || requestedNames.length === 0)) {
      for (const tool of this.registry.getAllTools()) {
        if (seen.has(tool.name) || tool.name === this.name) continue;
        const nameLower = tool.name.toLowerCase();
        const descLower = String(tool.description || '').toLowerCase();
        const rawCategory = 'category' in tool && typeof tool.category === 'string' ? tool.category : '';
        const catLower = rawCategory.toLowerCase();
        if (group && !nameLower.startsWith(group) && !catLower.includes(group)) {
          continue;
        }
        if (query && !nameLower.includes(query) && !descLower.includes(query) && !catLower.includes(query)) {
          continue;
        }
        matched.push(tool);
        seen.add(tool.name);
        if (matched.length >= limit) break;
      }
    }

    if (matched.length === 0) {
      return JSON.stringify({ ok: true, count: 0, tools: [] });
    }

    const activatedNames = matched.map((tool) => tool.name);
    this.onActivate?.(activatedNames);

    return JSON.stringify({
      ok: true,
      count: matched.length,
      activated: activatedNames,
      tools: matched.map((tool) => tool.getDefinition()),
    });
  }
}

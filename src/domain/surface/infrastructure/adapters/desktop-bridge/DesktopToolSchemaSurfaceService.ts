import type { ToolCatalogService, RuntimeToolCatalogEntry } from '../../../../../domain/ecosystem/tools/tools/ToolCatalogService.js';
import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { logger } from '../../../../../logger.js';

export interface DesktopToolParameterProperty {
  readonly type: string;
  readonly description?: string;
  readonly enum?: readonly string[];
  readonly default?: unknown;
}

export interface DesktopToolSchemaEntry {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly group: 'workspace' | 'general' | 'system' | 'custom';
  readonly parameters: {
    readonly type: 'object';
    readonly properties: Readonly<Record<string, DesktopToolParameterProperty>>;
    readonly required: readonly string[];
  };
  readonly securityRisk: string;
  readonly requiresConfirmation: boolean;
}

export interface DesktopToolsetInfo {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly tools: readonly string[];
}

export interface DesktopToolProvider {
  readonly name: string;
  readonly badge: string;
  readonly tag: string;
  readonly env_vars: readonly {
    readonly key: string;
    readonly prompt: string;
    readonly url: string | null;
    readonly default: string | null;
    readonly is_set: boolean;
  }[];
  readonly post_setup: string | null;
  readonly requires_zavorth_auth?: boolean;
  readonly requires_nous_auth?: boolean;
  readonly is_active: boolean;
  readonly status?: 'ready' | 'needs_setup' | 'needs_auth' | 'needs_keys';
}

export interface DesktopToolsetConfig {
  readonly name: string;
  readonly has_category: boolean;
  readonly providers: readonly DesktopToolProvider[];
  readonly active_provider: string | null;
}

export class DesktopToolSchemaSurfaceService {
  private readonly disabledTools = new Set<string>();

  constructor(private readonly toolCatalog?: ToolCatalogService | null) {}

  public getToolSchemas(): readonly DesktopToolSchemaEntry[] {
    try {
      if (!this.toolCatalog) {
        return [];
      }

      const catalogEntries = this.toolCatalog.listTools();
      const definitions = this.toolCatalog.getToolDefinitions();
      const defMap = new Map<string, ToolDefinition>();
      for (const def of definitions) {
        defMap.set(def.name.toLowerCase(), def);
      }

      return catalogEntries.map((entry: RuntimeToolCatalogEntry): DesktopToolSchemaEntry => {
        const def = defMap.get(entry.id.toLowerCase());
        const properties: Record<string, DesktopToolParameterProperty> = {};
        const rawProps = (def?.parameters?.properties || {}) as Record<string, { type?: string; description?: string; enum?: string[]; default?: unknown }>;

        for (const [key, value] of Object.entries(rawProps)) {
          properties[key] = {
            type: typeof value?.type === 'string' ? value.type : 'string',
            description: typeof value?.description === 'string' ? value.description : undefined,
            enum: Array.isArray(value?.enum) ? value.enum.map(String) : undefined,
            default: value?.default,
          };
        }

        const required = Array.isArray(def?.parameters?.required)
          ? def.parameters.required.map(String)
          : [];

        return {
          id: entry.id,
          name: entry.label,
          description: entry.description,
          group: entry.group,
          parameters: {
            type: 'object',
            properties,
            required,
          },
          securityRisk: entry.securityRisk,
          requiresConfirmation: entry.requiresConfirmation,
        };
      });
    } catch (err: unknown) {
      logger.error('[DesktopToolSchemaSurfaceService] Failed to generate tool schemas:', err);
      return [];
    }
  }

  public getToolSchema(name: string): DesktopToolSchemaEntry | null {
    const schemas = this.getToolSchemas();
    const normalized = name.trim().toLowerCase();
    return schemas.find((s) => s.id.toLowerCase() === normalized || s.name.toLowerCase() === normalized) || null;
  }

  public getToolsets(): readonly DesktopToolsetInfo[] {
    const schemas = this.getToolSchemas();
    const groups = new Map<string, string[]>();

    for (const schema of schemas) {
      const groupName = schema.group || 'general';
      const existing = groups.get(groupName) || [];
      existing.push(schema.id);
      groups.set(groupName, existing);
    }

    const toolsets: DesktopToolsetInfo[] = [];
    for (const [groupName, tools] of groups.entries()) {
      const isEnabled = !tools.every((tool) => this.disabledTools.has(tool));
      toolsets.push({
        name: groupName,
        label: groupName.charAt(0).toUpperCase() + groupName.slice(1),
        description: `Zavorth ${groupName} tools and execution surface`,
        enabled: isEnabled,
        configured: true,
        tools,
      });
    }

    return toolsets;
  }

  public setToolsetEnabled(name: string, enabled: boolean): { ok: boolean; name: string; enabled: boolean } {
    const normalized = name.trim().toLowerCase();
    if (enabled) {
      this.disabledTools.delete(normalized);
    } else {
      this.disabledTools.add(normalized);
    }
    return { ok: true, name, enabled };
  }

  public getToolsetConfig(name: string): DesktopToolsetConfig {
    return {
      name,
      has_category: false,
      providers: [],
      active_provider: null,
    };
  }
}

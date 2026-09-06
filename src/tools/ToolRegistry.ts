import { BaseTool } from './BaseTool.js';
import { ToolDefinition } from '../providers/ILlmProvider.js';
import type { AgentToolSecurityDefinition } from '../security/AgentSecurityPolicyEngine.js';
import { normalizeAgentToolSecurityDefinition } from '../security/AgentSecurityPolicyEngine.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../security/AgentToolSecurityCatalog.js';
import { logger } from '../logger.js';

export type ToolDisposer = () => void | Promise<void>;

/** Registry for runtime tools. */
export class ToolRegistry {
  private tools: Map<string, BaseTool> = new Map();
  private toolSecurityDefinitions: Map<string, AgentToolSecurityDefinition> = new Map();
  private disposers: Map<string, ToolDisposer> = new Map();
  private generationValue = 0;

  /**
   * Monotonic version of registry contents. Bumps on register/unregister/clear.
   * Consumers caching tool definitions compare this to invalidate safely.
   */
  public get generation(): number {
    return this.generationValue;
  }

  /** Registers a tool with optional security definition and disposer hook. */
  public register(
    tool: BaseTool,
    securityDefinition?: AgentToolSecurityDefinition,
    disposer?: ToolDisposer,
  ): void {
    if (this.tools.has(tool.name)) {
      logger.warn('Tool already registered, replacing', { toolName: tool.name });
      void this.unregister(tool.name);
    }
    this.tools.set(tool.name, tool);
    this.toolSecurityDefinitions.set(
      tool.name.toLowerCase(),
      normalizeAgentToolSecurityDefinition(
        securityDefinition || resolveDefaultAgentToolSecurityDefinition(tool.name, tool.description),
      ),
    );

    if (disposer) {
      this.disposers.set(tool.name, disposer);
    } else if (typeof tool.dispose === 'function') {
      this.disposers.set(tool.name, () => tool.dispose!());
    }

      this.generationValue += 1;
      // Module-scope tool registration logs can fire after Jest has torn down the
      // active test environment, producing "Cannot log after tests are done" noise
      // for runs that passed. Silence them under tests; keep them for production.
      if (process.env.NODE_ENV !== 'test') {
        logger.info('Tool registered', { toolName: tool.name });
      }
    }

  /** Returns a tool by name. */
  public getTool(name: string): BaseTool | undefined {
    return this.tools.get(name);
  }

/** Returns all registered tools. */
  public getAllTools(): BaseTool[] {
    return Array.from(this.tools.values());
  }

  public getToolSecurityDefinition(name: string): AgentToolSecurityDefinition | undefined {
    const definition = this.toolSecurityDefinitions.get(String(name || '').trim().toLowerCase());
    return definition
      ? {
          ...definition,
          capabilities: [...definition.capabilities],
        }
      : undefined;
  }

  public getAllToolSecurityDefinitions(): AgentToolSecurityDefinition[] {
    return Array.from(this.toolSecurityDefinitions.values()).map((definition) => ({
      ...definition,
      capabilities: [...definition.capabilities],
    }));
  }

  /**
   * Returns all tool definitions in JSON Schema format for the LLM.
   */
  public getSecurityCatalogAudit(): {
    totalTools: number;
    explicitDefinitions: AgentToolSecurityDefinition[];
    fallbackDefinitions: AgentToolSecurityDefinition[];
    inferredDefinitions: AgentToolSecurityDefinition[];
  } {
    const definitions = this.getAllToolSecurityDefinitions();
    return {
      totalTools: this.tools.size,
      explicitDefinitions: definitions.filter((definition) => definition.source === 'explicit'),
      fallbackDefinitions: definitions.filter((definition) => definition.source === 'fallback'),
      inferredDefinitions: definitions.filter((definition) => definition.source === 'inferred'),
    };
  }

  public assertNoFallbackSecurityDefinitions(): void {
    const audit = this.getSecurityCatalogAudit();
    if (audit.fallbackDefinitions.length === 0) {
      return;
    }

    const missing = audit.fallbackDefinitions
      .map((definition) => definition.toolName)
      .sort()
      .join(', ');
    throw new Error(
      `Tool security catalog is incomplete. Fallback-denied tool(s): ${missing}. `
      + 'Add explicit security metadata before exposing these tools.',
    );
  }

  public getToolDefinitions(): ToolDefinition[] {
    return this.getAllTools().map((tool) => tool.getDefinition());
  }

  /**
   * Unregisters a tool by name and executes its disposer or lifecycle teardown hook.
   */
  public async unregister(name: string): Promise<boolean> {
    const existing = this.tools.get(name);
    if (!existing) {
      return false;
    }

    this.tools.delete(name);
    this.toolSecurityDefinitions.delete(name.toLowerCase());

    const disposer = this.disposers.get(name);
    if (disposer) {
      this.disposers.delete(name);
      try {
        await disposer();
      } catch (err: unknown) {
        logger.warn('Error during tool disposer execution', {
          toolName: name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } else if (typeof existing.dispose === 'function') {
      try {
        await existing.dispose();
      } catch (err: unknown) {
        logger.warn('Error during tool dispose execution', {
          toolName: name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.info('Tool unregistered', { toolName: name });
    this.generationValue += 1;
    return true;
  }

  /**
   * Unregisters and executes teardown for all registered tools.
   */
  public async clear(): Promise<void> {
    const names = Array.from(this.tools.keys());
    for (const name of names) {
      await this.unregister(name);
    }
  }

  /**
   * Number of registered tools.
   */
  public get size(): number {
    return this.tools.size;
  }
}

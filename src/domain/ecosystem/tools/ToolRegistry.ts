import { BaseTool } from './BaseTool.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { AgentToolSecurityDefinition } from '../../../domain/security/AgentSecurityPolicyEngine.js';
import { normalizeAgentToolSecurityDefinition } from '../../../domain/security/AgentSecurityPolicyEngine.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../domain/security/AgentToolSecurityCatalog.js';
import { logger } from '../../../logger.js';

export type ToolDisposer = () => void | Promise<void>;

export type ToolRegistrationOutcome =
  | { ok: true; status: 'registered'; detectedAt: string; toolName: string }
  | { ok: false; status: 'collision'; detectedAt: string; toolName: string; message: string };

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return typeof value === 'object'
    && value !== null
    && typeof (value as PromiseLike<unknown>).then === 'function';
}

/** Registry for runtime tools. */
export class ToolRegistry {
  private tools: Map<string, BaseTool> = new Map();
  private toolSecurityDefinitions: Map<string, AgentToolSecurityDefinition> = new Map();
  private disposers: Map<string, ToolDisposer> = new Map();
  private generationValue = 0;
  /**
   * Per-name replacement chains: a successor is exposed only after its
   * predecessor finished disposing, so rapid A→B→C replacements stay ordered
   * and an async teardown never overlaps with a live instance of the same name.
   */
  private pendingReplacements: Map<string, Promise<void>> = new Map();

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
  ): void;
  /** Registers a tool; fail-loud collision detection for runtime surfaces that need determinism. */
  public register(
    tool: BaseTool,
    securityDefinition: AgentToolSecurityDefinition | undefined,
    disposer: ToolDisposer | undefined,
    strictCollision: true,
  ): ToolRegistrationOutcome;
  public register(
    tool: BaseTool,
    securityDefinition?: AgentToolSecurityDefinition,
    disposer?: ToolDisposer,
    strictCollision?: boolean,
  ): void | ToolRegistrationOutcome {
    if (this.tools.has(tool.name) || this.pendingReplacements.has(tool.name)) {
      if (strictCollision) {
        // F26.4: never silently overwrite a tool; surfaces need determinism.
        return {
          ok: false,
          status: 'collision',
          detectedAt: new Date().toISOString(),
          toolName: tool.name,
          message: `Tool "${tool.name}" is already registered and would have been silently overwritten; choose another name or call unregister() first.`,
        };
      }
      logger.warn('Tool already registered, replacing', { toolName: tool.name });
      this.replaceTool(tool, securityDefinition, disposer);
      return;
    }
    this.commitRegistration(tool, securityDefinition, disposer);
    if (strictCollision) {
      return {
        ok: true,
        status: 'registered',
        detectedAt: new Date().toISOString(),
        toolName: tool.name,
      };
    }
  }

  /** Returns a tool by name. */
  public getTool(name: string): BaseTool | undefined {
    return this.tools.get(name);
  }

  /** True when a tool is registered under this exact name. */
  public has(name: string): boolean {
    return this.tools.has(name);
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
   * Returns tool definitions with large capability groups (MCP, plugins, skills,
   * or explicitly deferred tools) compacted to name + description unless already
   * activated, saving prompt tokens across agents, subagents, and swarm workers.
   */
  public getDeferredCompactToolDefinitions(options: {
    readonly activatedToolNames?: ReadonlySet<string>;
    readonly alwaysActiveNames?: ReadonlySet<string>;
    readonly deferGroupAbove?: number;
  } = {}): ToolDefinition[] {
    const threshold = options.deferGroupAbove ?? 8;
    const allTools = this.getAllTools();
    const groupCounts = new Map<string, number>();

    const resolveGroup = (tool: BaseTool): string | null => {
      const lower = tool.name.toLowerCase();
      if (lower.startsWith('mcp__') || lower.startsWith('mcp.')) {
        const sep = lower.includes('__') ? '__' : '.';
        return lower.split(sep).slice(0, 2).join(sep);
      }
      if (lower.startsWith('plugin.') || lower.startsWith('plugin_')) {
        return lower.split(/[._]/).slice(0, 2).join('.');
      }
      if (lower.startsWith('skill.') || lower.startsWith('skill_')) {
        return 'skill';
      }
      return null;
    };

    for (const tool of allTools) {
      const group = resolveGroup(tool);
      if (group) {
        groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
      }
    }

    return allTools.map((tool) => {
      const def = tool.getDefinition();
      if (
        tool.name === 'load_capability_tools' ||
        options.activatedToolNames?.has(tool.name) ||
        options.alwaysActiveNames?.has(tool.name)
      ) {
        return def;
      }
      const group = resolveGroup(tool);
      const isDeferredGroup = group !== null && (groupCounts.get(group) ?? 0) > threshold;
      const isExplicitDeferred = def.metadata?.deferred === true;
      if (!isDeferredGroup && !isExplicitDeferred) {
        return def;
      }
      return {
        ...def,
        metadata: {
          ...(def.metadata || {}),
          __zavorthLazyCompact: true,
        },
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
      };
    });
  }

  /**
   * Unregisters a tool by name and executes its disposer or lifecycle teardown hook.
   */
  public async unregister(name: string): Promise<boolean> {
    const pending = this.pendingReplacements.get(name);
    if (pending) {
      // Let an in-flight replacement commit first so it cannot resurrect the name afterwards.
      await pending;
    }
    const detached = this.detachRegistration(name);
    if (!detached) {
      return false;
    }
    this.generationValue += 1;
    logger.info('Tool unregistered', { toolName: name });
    await this.runTeardown(name, detached.teardown);
    return true;
  }

  /**
   * Unregisters and executes teardown for all registered tools.
   */
  public async clear(): Promise<void> {
    // Drain in-flight replacements first so a late commit cannot resurrect a tool after clear.
    while (this.pendingReplacements.size > 0) {
      const pending = Array.from(this.pendingReplacements.values());
      await Promise.all(pending);
    }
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

  private commitRegistration(
    tool: BaseTool,
    securityDefinition: AgentToolSecurityDefinition | undefined,
    disposer: ToolDisposer | undefined,
  ): void {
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

  private detachRegistration(name: string): { tool: BaseTool; teardown: ToolDisposer | null } | null {
    const tool = this.tools.get(name);
    if (!tool) {
      return null;
    }
    this.tools.delete(name);
    this.toolSecurityDefinitions.delete(name.toLowerCase());
    const disposer = this.disposers.get(name);
    if (disposer) {
      this.disposers.delete(name);
      return { tool, teardown: disposer };
    }
    if (typeof tool.dispose === 'function') {
      return { tool, teardown: () => tool.dispose!() };
    }
    return { tool, teardown: null };
  }

  private async runTeardown(name: string, teardown: ToolDisposer | null): Promise<void> {
    if (!teardown) {
      return;
    }
    try {
      await teardown();
    } catch (err: unknown) {
      logger.warn('Error during tool disposer execution', {
        toolName: name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Replaces the tool registered under `tool.name`: the outgoing instance is
   * detached synchronously (no new calls reach it), and the successor is
   * exposed only after the outgoing teardown completes — synchronous teardowns
   * finish the swap inside register(), async teardowns chain through
   * `pendingReplacements` so the disposed instance never serves again.
   */
  private replaceTool(
    tool: BaseTool,
    securityDefinition: AgentToolSecurityDefinition | undefined,
    disposer: ToolDisposer | undefined,
  ): void {
    const pending = this.pendingReplacements.get(tool.name);
    if (pending) {
      this.enqueueReplacement(pending, tool, securityDefinition, disposer);
      return;
    }
    const detached = this.detachRegistration(tool.name);
    if (!detached) {
      this.commitRegistration(tool, securityDefinition, disposer);
      return;
    }
    this.generationValue += 1;
    logger.info('Tool unregistered', { toolName: tool.name });
    if (!detached.teardown) {
      this.commitRegistration(tool, securityDefinition, disposer);
      return;
    }
    let teardownResult: void | Promise<void>;
    try {
      teardownResult = detached.teardown();
    } catch (err: unknown) {
      logger.warn('Error during tool disposer execution', {
        toolName: tool.name,
        error: err instanceof Error ? err.message : String(err),
      });
      this.commitRegistration(tool, securityDefinition, disposer);
      return;
    }
    if (!isPromiseLike(teardownResult)) {
      this.commitRegistration(tool, securityDefinition, disposer);
      return;
    }
    const drained = Promise.resolve(teardownResult).catch((err: unknown) => {
      logger.warn('Error during tool disposer execution', {
        toolName: tool.name,
        error: err instanceof Error ? err.message : String(err),
      });
    });
    this.enqueueReplacement(drained, tool, securityDefinition, disposer);
  }

  private enqueueReplacement(
    predecessor: PromiseLike<unknown>,
    tool: BaseTool,
    securityDefinition: AgentToolSecurityDefinition | undefined,
    disposer: ToolDisposer | undefined,
  ): void {
    const swap = (async (): Promise<void> => {
      await predecessor;
      const detached = this.detachRegistration(tool.name);
      if (detached) {
        this.generationValue += 1;
        logger.info('Tool unregistered', { toolName: tool.name });
        await this.runTeardown(tool.name, detached.teardown);
      }
      this.commitRegistration(tool, securityDefinition, disposer);
    })()
      .catch((err: unknown): void => {
        logger.warn('Tool replacement failed', {
          toolName: tool.name,
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (this.pendingReplacements.get(tool.name) === swap) {
          this.pendingReplacements.delete(tool.name);
        }
      });
    this.pendingReplacements.set(tool.name, swap);
  }
}

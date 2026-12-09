import type {
  PrismComponentAuditEntry,
  PrismCustomComponentDefinition,
  PrismDataFunctionContext,
  PrismDataFunctionDescriptor,
  PrismHeadlessCallResult,
} from '../contracts/PrismGovernanceContracts.js';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Universal, provider-agnostic PrismUI runtime service providing:
 * 1. Model-blind server-filled data functions (LLM picks args, never sees raw figures)
 * 2. Browser-authored custom sandboxed component registry (`custom_<slug>`) with draft/publish
 * 3. Per-agent component exclusions & execution audit trail
 * 4. Headless server-side execution parity for background/scheduled routines
 */
export class PrismRuntimeGovernanceService {
  private readonly components = new Map<string, PrismCustomComponentDefinition>();
  private readonly dataFunctions = new Map<string, PrismDataFunctionDescriptor>();
  private readonly agentExclusions = new Map<string, Set<string>>();
  private readonly agentDataFunctionGrants = new Map<string, Set<string>>();
  private readonly descriptionOverrides = new Map<string, string>();
  private readonly auditLog: PrismComponentAuditEntry[] = [];

  public registerDataFunction(descriptor: PrismDataFunctionDescriptor): void {
    const id = descriptor.id.trim();
    if (!id) {
      throw new Error('Data function id is required.');
    }
    this.dataFunctions.set(id, { ...descriptor, id });
  }

  public grantDataFunctionToAgent(agentId: string, functionId: string): void {
    const key = agentId.trim();
    if (!key) return;
    let set = this.agentDataFunctionGrants.get(key);
    if (!set) {
      set = new Set<string>();
      this.agentDataFunctionGrants.set(key, set);
    }
    set.add(functionId.trim());
  }

  public async invokeDataFunction(
    functionId: string,
    args: Readonly<Record<string, unknown>>,
    ctx: PrismDataFunctionContext,
  ): Promise<
    | { readonly ok: true; readonly data: Readonly<Record<string, unknown>> }
    | { readonly ok: false; readonly error: string }
  > {
    const descriptor = this.dataFunctions.get(functionId.trim());
    if (!descriptor) {
      return { ok: false, error: `Unknown Prism data function: ${functionId}` };
    }
    if (ctx.agentId) {
      const grants = this.agentDataFunctionGrants.get(ctx.agentId);
      if (grants && grants.size > 0 && !grants.has(descriptor.id)) {
        this.recordAudit(ctx.agentId, `data:${descriptor.id}`, 'deny', 'data_function_not_granted', 'interactive');
        return { ok: false, error: `Agent "${ctx.agentId}" is not granted data function "${descriptor.id}".` };
      }
    }
    try {
      const data = await descriptor.handler(args, ctx);
      if (ctx.agentId) {
        this.recordAudit(ctx.agentId, `data:${descriptor.id}`, 'allow', 'data_function_executed', 'interactive');
      }
      return { ok: true, data };
    } catch (error: unknown) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  public saveDraftComponent(input: {
    readonly slug: string;
    readonly title: string;
    readonly description: string;
    readonly html: string;
    readonly css?: string;
    readonly jsFunctions?: string;
    readonly inputSchema?: Readonly<Record<string, unknown>>;
    readonly sampleArgs?: Readonly<Record<string, unknown>>;
  }): PrismCustomComponentDefinition {
    const slug = input.slug.trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new Error(`Invalid component slug "${input.slug}". Expected lowercase alphanumeric/hyphen/underscore.`);
    }
    const toolName = `custom_${slug.replace(/-/g, '_')}`;
    const existing = this.components.get(toolName);
    const definition: PrismCustomComponentDefinition = {
      slug,
      toolName,
      title: input.title.trim() || slug,
      description: input.description.trim(),
      html: input.html,
      css: input.css ?? '',
      jsFunctions: input.jsFunctions ?? '',
      inputSchema: input.inputSchema ?? { type: 'object', properties: {} },
      sampleArgs: input.sampleArgs ?? {},
      status: 'draft',
      version: existing ? existing.version + 1 : 1,
      updatedAt: new Date().toISOString(),
    };
    this.components.set(toolName, definition);
    return definition;
  }

  public publishComponent(toolName: string): PrismCustomComponentDefinition | null {
    const existing = this.components.get(toolName);
    if (!existing) return null;
    const published: PrismCustomComponentDefinition = {
      ...existing,
      status: 'published',
      updatedAt: new Date().toISOString(),
    };
    this.components.set(toolName, published);
    return published;
  }

  public unpublishComponent(toolName: string): PrismCustomComponentDefinition | null {
    const existing = this.components.get(toolName);
    if (!existing) return null;
    const draft: PrismCustomComponentDefinition = {
      ...existing,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };
    this.components.set(toolName, draft);
    return draft;
  }

  public setAgentExclusions(agentId: string, excludedToolNames: readonly string[]): void {
    this.agentExclusions.set(agentId.trim(), new Set(excludedToolNames.map((n) => n.trim())));
  }

  public setDescriptionOverride(toolName: string, description: string): void {
    this.descriptionOverrides.set(toolName.trim(), description.trim());
  }

  public decideComponentAccess(
    agentId: string,
    componentName: string,
    executionMode: 'interactive' | 'headless' = 'interactive',
  ): { readonly allowed: boolean; readonly reason: string } {
    const exclusions = this.agentExclusions.get(agentId.trim());
    if (exclusions?.has(componentName)) {
      this.recordAudit(agentId, componentName, 'deny', 'excluded_for_agent', executionMode);
      return { allowed: false, reason: 'excluded_for_agent' };
    }
    const custom = this.components.get(componentName);
    if (custom && custom.status !== 'published') {
      this.recordAudit(agentId, componentName, 'deny', 'component_not_published', executionMode);
      return { allowed: false, reason: 'component_not_published' };
    }
    this.recordAudit(agentId, componentName, 'allow', 'policy_allowed', executionMode);
    return { allowed: true, reason: 'policy_allowed' };
  }

  public listComponentsForAgent(agentId: string): readonly PrismCustomComponentDefinition[] {
    const exclusions = this.agentExclusions.get(agentId.trim());
    const out: PrismCustomComponentDefinition[] = [];
    for (const def of this.components.values()) {
      if (def.status !== 'published') continue;
      if (exclusions?.has(def.toolName)) continue;
      const override = this.descriptionOverrides.get(def.toolName);
      out.push(override ? { ...def, description: override } : def);
    }
    return out;
  }

  public listAllComponents(): readonly PrismCustomComponentDefinition[] {
    return Array.from(this.components.values());
  }

  public listAuditEntries(): readonly PrismComponentAuditEntry[] {
    return [...this.auditLog];
  }

  public async executeHeadlessComponentCall(params: {
    readonly agentId: string;
    readonly componentName: string;
    readonly args: unknown;
    readonly dataFunctionId?: string;
    readonly ctx: PrismDataFunctionContext;
  }): Promise<PrismHeadlessCallResult> {
    const access = this.decideComponentAccess(params.agentId, params.componentName, 'headless');
    if (!access.allowed) {
      return {
        ok: false,
        componentName: params.componentName,
        error: `Component call denied (${access.reason})`,
      };
    }

    if (!isRecord(params.args)) {
      return {
        ok: false,
        componentName: params.componentName,
        error: 'Component arguments must be a JSON object.',
      };
    }

    const custom = this.components.get(params.componentName);
    if (custom && Array.isArray(custom.inputSchema.required)) {
      for (const reqField of custom.inputSchema.required) {
        if (typeof reqField === 'string' && !(reqField in params.args)) {
          return {
            ok: false,
            componentName: params.componentName,
            error: `Missing required argument "${reqField}" for ${params.componentName}.`,
          };
        }
      }
    }

    if (params.dataFunctionId) {
      const fnRes = await this.invokeDataFunction(params.dataFunctionId, params.args, params.ctx);
      if (!fnRes.ok) {
        return { ok: false, componentName: params.componentName, error: fnRes.error };
      }
      return {
        ok: true,
        componentName: params.componentName,
        normalizedArgs: params.args,
        serverData: fnRes.data,
      };
    }

    return {
      ok: true,
      componentName: params.componentName,
      normalizedArgs: params.args,
    };
  }

  private recordAudit(
    agentId: string,
    componentName: string,
    decision: 'allow' | 'deny',
    reason: string,
    executionMode: 'interactive' | 'headless',
  ): void {
    this.auditLog.push({
      timestamp: new Date().toISOString(),
      agentId,
      componentName,
      decision,
      reason,
      executionMode,
    });
    if (this.auditLog.length > 500) {
      this.auditLog.splice(0, this.auditLog.length - 500);
    }
  }
}

let sharedPrismGovernance: PrismRuntimeGovernanceService | null = null;

export function getSharedPrismRuntimeGovernance(): PrismRuntimeGovernanceService {
  if (!sharedPrismGovernance) {
    sharedPrismGovernance = new PrismRuntimeGovernanceService();
  }
  return sharedPrismGovernance;
}

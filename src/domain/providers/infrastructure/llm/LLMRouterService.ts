import { ZavorthPredictiveCostService } from '../../../../services/ZavorthPredictiveCostService.js';

export type RoutingStrategy = 'priority' | 'least-used' | 'cost-optimized' | 'round-robin';

export type QualityTier = 'basic' | 'standard' | 'premium' | 'frontier';
export type LatencyTier = 'fast' | 'medium' | 'slow';

const QUALITY_RANK: Record<QualityTier, number> = {
  basic: 0,
  standard: 1,
  premium: 2,
  frontier: 3,
};

export interface ModelProfile {
  id: string;
  provider: string;
  model: string;
  capabilities: string[];
  cost_per_1k_input: number;
  cost_per_1k_output: number;
  max_context_tokens: number;
  supports_streaming: boolean;
  supports_vision: boolean;
  supports_function_calling: boolean;
  reasoning_effort: 'low' | 'medium' | 'high';
  latency_tier: LatencyTier;
  quality_tier: QualityTier;
}

/**
 * Routing rules select models by characteristics (tiers/capabilities), never by
 * model name. Model names churn monthly; tiers are stable contracts.
 * Order within preferred/fallback tiers matters: earlier tiers are tried first.
 */
export interface TaskRoutingRule {
  task_pattern: string;
  preferred_tiers: QualityTier[];
  fallback_tiers: QualityTier[];
  required_capabilities?: string[];
  max_tokens: number;
  temperature: number;
  reasoning_effort: 'low' | 'medium' | 'high';
  cost_budget_per_call: number;
}

export interface RoutingDecision {
  provider: string;
  model: string;
  max_tokens: number;
  temperature: number;
  reasoning_effort: string;
  estimated_cost: number;
  reason: string;
  fallback_chain: string[];
}

export class LLMRouterService {
  private modelProfiles: Map<string, ModelProfile> = new Map();
  private routingRules: Map<string, TaskRoutingRule> = new Map();
  private usageStats: Map<string, { calls: number; tokens: number; cost: number; errors: number }> = new Map();
  private costBudgetDaily: number;
  private costUsedToday: number = 0;
  private readonly strategy: RoutingStrategy;
  private roundRobinIndex: number = 0;

  constructor(options?: { costBudgetDaily?: number; strategy?: RoutingStrategy }) {
    this.costBudgetDaily = options?.costBudgetDaily || 10.0;
    this.strategy = options?.strategy || 'priority';
    this.initDefaultRoutingRules();
  }

  /**
   * No default model profiles: models come exclusively from the dynamic catalog
   * (via importFromDynamicCatalog) or explicit addModelProfile calls. Model names
   * churn monthly and must never live in code.
   */
  private initDefaultRoutingRules(): void {
    const rules: TaskRoutingRule[] = [
      { task_pattern: 'chat', preferred_tiers: ['standard'], fallback_tiers: ['premium', 'basic'], max_tokens: 4096, temperature: 0.7, reasoning_effort: 'low', cost_budget_per_call: 0.01 },
      { task_pattern: 'code_generation', preferred_tiers: ['frontier'], fallback_tiers: ['premium'], required_capabilities: ['code'], max_tokens: 8192, temperature: 0.3, reasoning_effort: 'high', cost_budget_per_call: 0.10 },
      { task_pattern: 'code_review', preferred_tiers: ['premium'], fallback_tiers: ['standard'], required_capabilities: ['code'], max_tokens: 4096, temperature: 0.2, reasoning_effort: 'medium', cost_budget_per_call: 0.05 },
      { task_pattern: 'reasoning', preferred_tiers: ['frontier'], fallback_tiers: ['premium'], required_capabilities: ['reasoning'], max_tokens: 8192, temperature: 0.1, reasoning_effort: 'high', cost_budget_per_call: 0.15 },
      { task_pattern: 'summarization', preferred_tiers: ['standard', 'basic'], fallback_tiers: ['premium'], max_tokens: 2048, temperature: 0.3, reasoning_effort: 'low', cost_budget_per_call: 0.005 },
      { task_pattern: 'translation', preferred_tiers: ['standard'], fallback_tiers: ['premium', 'basic'], max_tokens: 4096, temperature: 0.3, reasoning_effort: 'low', cost_budget_per_call: 0.01 },
      { task_pattern: 'research', preferred_tiers: ['frontier'], fallback_tiers: ['premium'], max_tokens: 16384, temperature: 0.5, reasoning_effort: 'high', cost_budget_per_call: 0.20 },
      { task_pattern: 'data_analysis', preferred_tiers: ['premium'], fallback_tiers: ['standard', 'frontier'], max_tokens: 8192, temperature: 0.2, reasoning_effort: 'medium', cost_budget_per_call: 0.05 },
      { task_pattern: 'creative_writing', preferred_tiers: ['frontier', 'premium'], fallback_tiers: ['standard'], max_tokens: 16384, temperature: 0.9, reasoning_effort: 'medium', cost_budget_per_call: 0.10 },
      { task_pattern: 'tool_planning', preferred_tiers: ['premium'], fallback_tiers: ['standard'], required_capabilities: ['code'], max_tokens: 2048, temperature: 0.1, reasoning_effort: 'medium', cost_budget_per_call: 0.03 },
      { task_pattern: 'embedding', preferred_tiers: ['basic', 'standard'], fallback_tiers: ['premium'], max_tokens: 0, temperature: 0, reasoning_effort: 'low', cost_budget_per_call: 0.001 },
      { task_pattern: 'vision', preferred_tiers: ['frontier', 'premium'], fallback_tiers: ['standard'], required_capabilities: ['vision'], max_tokens: 4096, temperature: 0.5, reasoning_effort: 'medium', cost_budget_per_call: 0.05 },
      { task_pattern: 'audio', preferred_tiers: ['frontier', 'premium'], fallback_tiers: ['standard'], required_capabilities: ['audio'], max_tokens: 4096, temperature: 0.5, reasoning_effort: 'medium', cost_budget_per_call: 0.05 },
      { task_pattern: 'fast_answer', preferred_tiers: ['basic', 'standard'], fallback_tiers: ['premium'], max_tokens: 1024, temperature: 0.5, reasoning_effort: 'low', cost_budget_per_call: 0.001 },
    ];

    for (const r of rules) this.routingRules.set(r.task_pattern, r);
  }

  private selectByStrategy(candidates: string[]): string[] {
    switch (this.strategy) {
      case 'least-used':
        return this.selectLeastUsed(candidates);
      case 'cost-optimized':
        return this.selectCostOptimized(candidates);
      case 'round-robin':
        return this.selectRoundRobin(candidates);
      default:
        return candidates;
    }
  }

  private selectLeastUsed(candidates: string[]): string[] {
    return [...candidates].sort((a, b) => {
      const statsA = this.usageStats.get(a);
      const statsB = this.usageStats.get(b);
      return (statsA?.calls ?? 0) - (statsB?.calls ?? 0);
    });
  }

  private selectCostOptimized(candidates: string[]): string[] {
    return [...candidates].sort((a, b) => {
      const profileA = this.modelProfiles.get(a);
      const profileB = this.modelProfiles.get(b);
      if (!profileA || !profileB) return 0;
      const costA = profileA.cost_per_1k_input + profileA.cost_per_1k_output;
      const costB = profileB.cost_per_1k_input + profileB.cost_per_1k_output;
      return costA - costB;
    });
  }

  private selectRoundRobin(candidates: string[]): string[] {
    if (candidates.length === 0) return [];
    const offset = this.roundRobinIndex % candidates.length;
    this.roundRobinIndex = (this.roundRobinIndex + 1) % candidates.length;
    return [...candidates.slice(offset), ...candidates.slice(0, offset)];
  }

  public route(taskType: string, options?: {
    required_capabilities?: string[];
    max_cost?: number;
    prefer_speed?: boolean;
    prefer_quality?: boolean;
    exclude_providers?: string[];
    context_tokens_needed?: number;
  }): RoutingDecision {
    const predictiveService = new ZavorthPredictiveCostService();
    const prediction = predictiveService.predictCost(taskType);

    const rule = this.routingRules.get(taskType) || this.routingRules.get('chat');
    if (!rule) {
      throw new Error(`No routing rule available for task "${taskType}" (no "chat" default either). Register one via addRoutingRule().`);
    }

    const excludeSet = new Set(options?.exclude_providers || []);
    const requiredCapabilities = options?.required_capabilities || rule.required_capabilities || [];

    const satisfiesConstraints = (profile: ModelProfile): boolean => {
      if (excludeSet.has(profile.provider)) return false;
      for (const cap of requiredCapabilities) {
        if (!profile.capabilities.includes(cap)) return false;
      }
      if (options?.context_tokens_needed && profile.max_context_tokens < options.context_tokens_needed) return false;
      return true;
    };

    const eligible = Array.from(this.modelProfiles.values()).filter(satisfiesConstraints);
    if (eligible.length === 0) {
      throw new Error(
        `No model satisfies the routing constraints for task "${taskType}" ` +
        `(required capabilities: ${requiredCapabilities.join(', ') || 'none'}; ` +
        `excluded providers: ${options?.exclude_providers?.join(', ') || 'none'}). ` +
        'Import the dynamic catalog via importFromDynamicCatalog(), register a profile via addModelProfile(), or relax the constraints.',
      );
    }

    const tierOrder = (tiers: QualityTier[]): number[] => tiers.map((t) => QUALITY_RANK[t]);
    const tierPreference = prediction.historyCount > 0
      ? [prediction.recommendedTier, ...rule.preferred_tiers, ...rule.fallback_tiers]
      : [...rule.preferred_tiers, ...rule.fallback_tiers];
    let candidates: string[] = [];
    for (const tierRank of tierOrder(tierPreference)) {
      const tierMatches = eligible
        .filter((p) => QUALITY_RANK[p.quality_tier] === tierRank && !candidates.includes(p.id))
        .map((p) => p.id);
      candidates.push(...tierMatches);
    }
    const remaining = eligible.filter((p) => !candidates.includes(p.id)).map((p) => p.id);
    candidates.push(...remaining);

    candidates = this.selectByStrategy(candidates);

    if (options?.prefer_speed) {
      candidates = expandCandidatesByPreference(candidates, Array.from(this.modelProfiles.values()), 'speed');
      candidates.sort((a, b) => {
        const pa = this.modelProfiles.get(a)!;
        const pb = this.modelProfiles.get(b)!;
        const order: Record<string, number> = { fast: 0, medium: 1, slow: 2 };
        return (order[pa.latency_tier] || 1) - (order[pb.latency_tier] || 1);
      });
    } else if (options?.prefer_quality) {
      candidates = expandCandidatesByPreference(candidates, Array.from(this.modelProfiles.values()), 'quality');
      candidates.sort((a, b) => {
        const pa = this.modelProfiles.get(a)!;
        const pb = this.modelProfiles.get(b)!;
        const order: Record<string, number> = { frontier: 0, premium: 1, standard: 2, basic: 3 };
        return (order[pa.quality_tier] || 2) - (order[pb.quality_tier] || 2);
      });
    }

    const selected = candidates[0];
    const profile = this.modelProfiles.get(selected)!;

    const estimatedOutputTokens = prediction.historyCount > 0 ? prediction.avgOutputTokens : rule.max_tokens;
    const estimatedCost = (estimatedOutputTokens / 1000) * profile.cost_per_1k_output;

    const stats = this.usageStats.get(selected) || { calls: 0, tokens: 0, cost: 0, errors: 0 };
    stats.calls++;
    stats.tokens += rule.max_tokens;
    stats.cost += estimatedCost;
    this.usageStats.set(selected, stats);
    this.costUsedToday += estimatedCost;

    return {
      provider: profile.provider,
      model: profile.model,
      max_tokens: rule.max_tokens,
      temperature: rule.temperature,
      reasoning_effort: rule.reasoning_effort,
      estimated_cost: estimatedCost,
      reason: `Task "${taskType}" routed to ${profile.model} (${profile.quality_tier} tier, ${profile.latency_tier} latency, preference order: ${[...rule.preferred_tiers, ...rule.fallback_tiers].join(' > ')})`,
      fallback_chain: candidates.slice(1),
    };
  }

  public routeForTask(taskDescription: string, options?: {
    required_capabilities?: string[];
    max_cost?: number;
    prefer_speed?: boolean;
    prefer_quality?: boolean;
  }): RoutingDecision {
    return this.route(this.normalizeTaskType(taskDescription), options);
  }

  public routeForStructuredTask(input: {
    taskType?: string | null;
    requiredCapabilities?: string[] | null;
    preferSpeed?: boolean | null;
    preferQuality?: boolean | null;
    maxCost?: number | null;
  }): RoutingDecision {
    return this.route(this.normalizeTaskType(input.taskType || 'chat'), {
      required_capabilities: input.requiredCapabilities || undefined,
      max_cost: input.maxCost || undefined,
      prefer_speed: Boolean(input.preferSpeed),
      prefer_quality: Boolean(input.preferQuality),
    });
  }

  public addModelProfile(profile: ModelProfile): void {
    this.modelProfiles.set(profile.id, profile);
  }

  public importFromDynamicCatalog(
    catalog: Map<string, import('../../../../services/providers/catalog/DynamicModelCatalogService.js').ProviderDefinition>,
  ): { imported: number; skipped: number } {
    let imported = 0;
    let skipped = 0;
    for (const providerDef of catalog.values()) {
      for (const [modelKey, rawModel] of Object.entries(providerDef.models)) {
        const model: import('../../../../services/providers/catalog/DynamicModelCatalogService.js').ModelDefinition = {
          ...rawModel,
          providerId: providerDef.id,
          providerName: providerDef.name,
        };
        const profileId = `${providerDef.id}:${modelKey}`;
        if (this.modelProfiles.has(profileId)) {
          skipped++;
          continue;
        }
        this.addModelProfile({
          id: profileId,
          provider: providerDef.id,
          model: modelKey,
          capabilities: this.capabilitiesFromModelDefinition(model),
          cost_per_1k_input: model.cost?.input ?? 0,
          cost_per_1k_output: model.cost?.output ?? 0,
          max_context_tokens: model.limit?.context ?? 32768,
          supports_streaming: true,
          supports_vision: model.attachment === true,
          supports_function_calling: model.tool_call === true,
          reasoning_effort: model.reasoning ? 'high' : 'medium',
          latency_tier: 'medium',
          quality_tier: model.reasoning ? 'premium' : 'standard',
        });
        imported++;
      }
    }
    return { imported, skipped };
  }

  private capabilitiesFromModelDefinition(
    model: import('../../../../services/providers/catalog/DynamicModelCatalogService.js').ModelDefinition,
  ): string[] {
    const capabilities = ['chat'];
    if (model.tool_call === true) capabilities.push('code');
    if (model.reasoning === true) capabilities.push('reasoning');
    if (model.attachment === true) {
      capabilities.push('vision');
      capabilities.push('audio');
    }
    if (model.structured_output === true) capabilities.push('structured_output');
    return capabilities;
  }

  public addRoutingRule(rule: TaskRoutingRule): void {
    this.routingRules.set(rule.task_pattern, rule);
  }

  private normalizeTaskType(value: string | null | undefined): string {
    const raw = String(value || '').trim().toLowerCase();
    if (this.routingRules.has(raw)) {
      return raw;
    }
    const keywordMap: Array<[string, string[]]> = [
      ['code_generation', ['function', 'write code', 'implement', 'parse', 'algorithm', 'class', 'module', 'api', 'endpoint', 'debug']],
      ['code_review', ['review', 'bugs', 'refactor', 'code quality', 'lint', 'smell']],
      ['reasoning', ['analyze', 'reason', 'logic', 'argument', 'proof', 'deduce', 'evaluate']],
      ['summarization', ['summarize', 'summary', 'tldr', 'brief', 'overview']],
      ['translation', ['translate', 'translation', 'localize', 'internationalization']],
      ['research', ['research', 'investigate', 'explore', 'survey', 'trends', 'state of the art']],
      ['data_analysis', ['data', 'csv', 'statistics', 'patterns', 'correlation', 'metrics', 'dashboard']],
      ['creative_writing', ['story', 'poem', 'creative', 'fiction', 'narrative', 'write about']],
      ['vision', ['image', 'photo', 'picture', 'describe this', 'screenshot', 'diagram']],
      ['audio', ['audio', 'transcribe', 'speech', 'voice', 'podcast', 'recording']],
      ['fast_answer', ['quick', 'what is', 'how do', 'define', 'short answer', 'briefly']],
    ];
    for (const [taskType, keywords] of keywordMap) {
      if (this.routingRules.has(taskType)) {
        for (const keyword of keywords) {
          if (raw.includes(keyword)) {
            return taskType;
          }
        }
      }
    }
    return 'chat';
  }

  public getModelProfile(modelId: string): string {
    const profile = this.modelProfiles.get(modelId);
    if (!profile) return `Model "${modelId}" not found.`;
    return [
      `Model Profile: ${profile.id}`,
      `  Provider: ${profile.provider}`,
      `  Model: ${profile.model}`,
      `  Capabilities: ${profile.capabilities.join(', ')}`,
      `  Context: ${profile.max_context_tokens}`,
      `  Quality: ${profile.quality_tier}`,
      `  Latency: ${profile.latency_tier}`,
    ].join('\n');
  }

  public resolveModelProfile(modelId: string): ModelProfile | null {
    const id = String(modelId || '').trim();
    if (!id) return null;
    return this.modelProfiles.get(id) || null;
  }

  public recordUsage(modelId: string, inputTokens: number, outputTokens: number, cost: number): void {
    const stats = this.usageStats.get(modelId) || { calls: 0, tokens: 0, cost: 0, errors: 0 };
    stats.calls++;
    stats.tokens += inputTokens + outputTokens;
    stats.cost += cost;
    this.usageStats.set(modelId, stats);
    this.costUsedToday += cost;
  }

  public getStats(): string {
    return this.getUsageStats();
  }

  public getDailyCostSummary(): string {
    return [
      'Daily LLM cost summary:',
      `  Budget: $${this.costBudgetDaily.toFixed(2)}`,
      `  Used: $${this.costUsedToday.toFixed(4)}`,
      `  Remaining: $${Math.max(0, this.costBudgetDaily - this.costUsedToday).toFixed(4)}`,
    ].join('\n');
  }

  public getUsageStats(): string {
    const lines: string[] = [
      'LLM Router Usage Stats:',
      `  Daily budget: $${this.costBudgetDaily.toFixed(2)}`,
      `  Used today: $${this.costUsedToday.toFixed(4)}`,
      `  Remaining: $${(this.costBudgetDaily - this.costUsedToday).toFixed(4)}`,
      '',
      'Per Model:',
    ];

    const sorted = Array.from(this.usageStats.entries()).sort((a, b) => b[1].cost - a[1].cost);
    for (const [model, stats] of sorted) {
      lines.push(`  ${model}: ${stats.calls} calls, ${stats.tokens} tokens, $${stats.cost.toFixed(4)}, ${stats.errors} errors`);
    }

    return lines.join('\n');
  }

  public listModels(): string {
    const lines: string[] = ['Available Models:'];
    for (const [id, p] of this.modelProfiles) {
      lines.push(`  ${id}: ${p.provider}/${p.model} [${p.quality_tier}/${p.latency_tier}] ctx:${p.max_context_tokens} $${p.cost_per_1k_input}/$${p.cost_per_1k_output}/1k`);
    }
    return lines.join('\n');
  }

  public listRoutingRules(): string {
    const lines: string[] = ['Routing Rules:'];
    for (const [pattern, rule] of this.routingRules) {
      lines.push(`  ${pattern}: tiers ${rule.preferred_tiers.join(' > ')} (fallback: ${rule.fallback_tiers.join(', ')}) tokens:${rule.max_tokens} temp:${rule.temperature} reasoning:${rule.reasoning_effort}`);
    }
    return lines.join('\n');
  }
}

function expandCandidatesByPreference(
  candidates: string[],
  profiles: ModelProfile[],
  preference: 'speed' | 'quality',
): string[] {
  const seen = new Set(candidates);
  const extra = profiles
    .filter((profile) => preference === 'speed' ? profile.latency_tier === 'fast' : profile.quality_tier === 'frontier')
    .map((profile) => profile.id)
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  return [...candidates, ...extra];
}

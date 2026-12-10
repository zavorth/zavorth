import type { IMessageContext } from '@zavorth/contracts/core/IMessageBroker.js';
import { SparkRegistryService } from '@zavorth/domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import { DynamicPersonaCompilerService } from '@zavorth/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import { PeerReviewAdvisoryService } from '@zavorth/domain/execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js';
import type { PersonaTaskRunner } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import { LivingPersonaEntity } from '@zavorth/domain/execution/infrastructure/agent/roster/LivingPersonaEntity.js';
import { PersonaDiskMemoryProvider } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaMemoryProvider.js';
import type { Persona } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { GatewayAgentSummary, GatewayAgentCreateInput } from '@zavorth/domain/gateway/application/GatewayAgentDirectoryService.js';
import { PersonaRegistryAgentClient, type SurfaceAgentGatewayClient } from './PersonaRegistryAgentClient.js';
import { PersonaRegistryService } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import {
  parsePipelineCommand,
  parsePipelineChainWithPrompts,
} from '@zavorth/domain/surface/application/surface-projection/interaction/OmniMentionRouter.js';
import { PersonaPipelineExecutor } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';
import { createSparkExecutor } from '@zavorth/domain/ecosystem/sparks/application/services/SparkExecutor.js';
import { createLegacyAwareLocalizationService } from '@zavorth/i18n/localization/legacySupport.js';
import type { ZavorthLocalizationService } from '@zavorth/i18n/localization/ZavorthLocalizationService.js';

export interface SharedSurfaceBotCommandPackDeps {
  gatewayClient?: SurfaceAgentGatewayClient;
  personaRegistryService?: PersonaRegistryService;
  personaService?: import('../../../../application/personas/PersonaService.js').PersonaService;
  personaPipeline?: import('../../../../application/personas/PersonaPipelineService.js').PersonaPipelineService | null;
  personasDir?: string;
  dynamicCompilerService?: DynamicPersonaCompilerService;
  peerReviewService?: PeerReviewAdvisoryService;
  personaRunner?: PersonaTaskRunner | null;
  pipelineExecutor?: PersonaPipelineExecutor | null;
  sparkRegistry?: SparkRegistryService;
  livingPersonaEntities?: Map<string, LivingPersonaEntity>;
  livingPersonaRegistry?: Map<string, LivingPersonaEntity>;
  localizationService?: ZavorthLocalizationService;
}

export class SharedSurfaceBotCommandPack {
  private readonly gatewayClient: SurfaceAgentGatewayClient;
  private readonly personaRegistry: PersonaRegistryService | null;
  private readonly personas: import('../../../../application/personas/PersonaService.js').PersonaService | null;
  private readonly canonicalPipelineService: import('../../../../application/personas/PersonaPipelineService.js').PersonaPipelineService | null;
  private readonly personasDir: string | null;
  private readonly compiler: DynamicPersonaCompilerService;
  private readonly peerReviewService: PeerReviewAdvisoryService;
  private readonly personaRunner: PersonaTaskRunner | null;
  private readonly pipelineExecutor: PersonaPipelineExecutor | null;
  private readonly sparkRegistry: SparkRegistryService | null;
  private readonly livingEntities: Map<string, LivingPersonaEntity>;
  private readonly localizationService: ZavorthLocalizationService;
  private readonly agentCache: Map<string, GatewayAgentSummary> = new Map();
  private cacheTimestamp: number = 0;
  private readonly CACHE_TTL = 30000;

  constructor(deps: SharedSurfaceBotCommandPackDeps) {
    const resolvedRegistry = deps.personaRegistryService ?? (deps.gatewayClient ? null : new PersonaRegistryService());
    const gatewayClient = deps.gatewayClient
      ?? (resolvedRegistry ? new PersonaRegistryAgentClient(resolvedRegistry) : null);
    if (!gatewayClient) {
      throw new Error('SharedSurfaceBotCommandPack requires a gatewayClient or a personaRegistryService.');
    }
    this.gatewayClient = gatewayClient;
    this.personaRegistry = resolvedRegistry;
    this.personas = deps.personaService ?? null;
    this.canonicalPipelineService = deps.personaPipeline ?? null;
    this.personasDir = deps.personasDir ?? null;
    this.compiler = deps.dynamicCompilerService || new DynamicPersonaCompilerService();
    this.peerReviewService = deps.peerReviewService || new PeerReviewAdvisoryService();
    this.personaRunner = deps.personaRunner || null;
    this.pipelineExecutor =
      deps.pipelineExecutor !== undefined
        ? deps.pipelineExecutor
        : deps.personaRunner && this.personaRegistry
        ? new PersonaPipelineExecutor(this.personaRegistry, deps.personaRunner)
        : null;
    this.sparkRegistry = deps.sparkRegistry || null;
    this.livingEntities = deps.livingPersonaEntities || deps.livingPersonaRegistry || new Map();
    this.localizationService = deps.localizationService || createLegacyAwareLocalizationService();
  }

  private async refreshAgentCache(): Promise<void> {
    const now = Date.now();
    if (now - this.cacheTimestamp < this.CACHE_TTL && this.agentCache.size > 0) {
      return;
    }
    const agents = await this.gatewayClient.agents.list();
    this.agentCache.clear();
    for (const agent of agents) {
      this.agentCache.set(agent.id.toLowerCase(), agent);
    }
    this.cacheTimestamp = now;
  }

  private async getAgentFromCache(id: string): Promise<GatewayAgentSummary | undefined> {
    await this.refreshAgentCache();
    return this.agentCache.get(id.toLowerCase());
  }

  private invalidateAgentCache(): void {
    this.agentCache.clear();
    this.cacheTimestamp = 0;
  }

  public registerLivingPersona(entity: LivingPersonaEntity): void {
    this.livingEntities.set(entity.getId().toLowerCase(), entity);
  }

  public getLivingPersona(id: string): LivingPersonaEntity | undefined {
    return this.livingEntities.get(id.toLowerCase());
  }

  public getOrCreateLivingEntity(persona: Persona): LivingPersonaEntity {
    const id = persona.id.toLowerCase();
    const existing = this.livingEntities.get(id);
    if (existing) {
      return existing;
    }
    const entity = new LivingPersonaEntity(
      {
        id: persona.id,
        name: persona.name,
        posture: persona.posture || { caution: 0.5, directness: 0.8 },
        memoryNamespace: `persona:${persona.id}`,
        isolationMode: persona.isolationMode || 'direct',
        allowedTools: persona.allowedTools || [],
      },
      new PersonaDiskMemoryProvider(),
      this.compiler,
    );
    this.registerLivingPersona(entity);
    return entity;
  }

  private t(key: string, params: Record<string, string | number> = {}, locale?: string | null): string {
    return this.localizationService.t(key, params, locale || undefined);
  }

  public async maybeHandle(ctx: IMessageContext, commandType: string, args: string): Promise<boolean> {
    if (this.personas) {
      const canonical = await this.handleCanonical(ctx, commandType, args);
      if (canonical !== undefined) return canonical;
    }
    if (commandType === '/review') {
      await this.handleReview(ctx, String(args || '').trim());
      return true;
    }

    if (commandType.startsWith('@')) {
      const fullText = `${commandType} ${args}`.trim();
      return this.handleNaturalMentionOrPipeline(ctx, fullText);
    }

    if (commandType !== '/bot') {
      return false;
    }

    const trimmedArgs = String(args || '').trim();
    const parts = trimmedArgs.split(/\s+/);
    const subCommand = (parts[0] || '').toLowerCase();
    const subArgs = parts.slice(1).join(' ').trim();

    switch (subCommand) {
      case 'list':
      case '':
        await this.handleList(ctx);
        return true;
      case 'create':
        await this.handleCreate(ctx, subArgs);
        return true;
      case 'inspect':
        await this.handleInspect(ctx, subArgs);
        return true;
      case 'delete':
        await this.handleDelete(ctx, subArgs);
        return true;
      case 'chat':
        await this.handleChat(ctx, subArgs);
        return true;
      case 'review':
        await this.handleReview(ctx, subArgs);
        return true;
      case 'posture':
      case 'tone':
        await this.handlePosture(ctx, subArgs);
        return true;
      case 'memory':
        await this.handleMemory(ctx, subArgs);
        return true;
      case 'memory-clear':
        await this.handleMemory(ctx, `${subArgs} clear`);
        return true;
      case 'pipeline':
        await this.handlePipeline(ctx, subArgs);
        return true;
      default:
        await this.handleHelp(ctx);
        return true;
    }
  }

  private async handleCanonical(ctx: IMessageContext, commandType: string, args: string): Promise<boolean | undefined> {
    const personas = this.personas;
    if (!personas) return undefined;
    if (commandType !== '/bot' && !commandType.startsWith('@') && commandType !== '/persona' && commandType !== '/bots' && commandType !== '/circle') {
      if (commandType === '/review') {
        await this.handleReview(ctx, String(args || '').trim());
        return true;
      }
      return undefined;
    }
    const cleanArgs = String(args || '').trim();
    if (commandType.startsWith('@')) {
      return this.handleCanonicalMention(ctx, `${commandType} ${cleanArgs}`.trim());
    }
    if (commandType === '/circle') {
      return this.canonicalCircle(ctx, personas, cleanArgs);
    }
    const parts = cleanArgs.split(/\s+/).filter(Boolean);
    const sub = (parts[0] || 'list').toLowerCase();
    const subArgs = parts.slice(1).join(' ').trim();
    switch (sub) {
      case 'list':
      case '':
        return this.canonicalList(ctx, personas);
      case 'create':
        return this.canonicalCreate(ctx, personas, subArgs);
      case 'inspect':
        return this.canonicalInspect(ctx, personas, subArgs);
      case 'delete':
        return this.canonicalDelete(ctx, personas, subArgs);
      case 'chat':
        return this.canonicalChat(ctx, personas, subArgs);
      case 'review':
        await this.handleReview(ctx, subArgs);
        return true;
      case 'posture':
      case 'tone':
        return this.canonicalPosture(ctx, personas, subArgs);
      case 'memory':
        return this.canonicalMemory(ctx, personas, subArgs);
      case 'memory-clear':
        return this.canonicalMemory(ctx, personas, `${subArgs} clear`);
      case 'pipeline':
        return this.canonicalPipeline(ctx, personas, subArgs);
      default:
        await this.handleHelp(ctx);
        return true;
    }
  }

  private async canonicalCircle(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, args: string): Promise<boolean> {
    const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
    const sub = (parts[0] || 'list').toLowerCase();
    if (sub === 'create') {
      const seats = parts.slice(1).map((part) => part.replace(/^@+/, '').toLowerCase()).filter(Boolean);
      if (seats.length < 2) {
        await ctx.reply('Usage: `/circle create @a @b`');
        return true;
      }
      try {
        const circle = await personas.createCircle({ id: `circle-${Date.now().toString(36)}`, displayName: seats.join(' + '), seatPersonaIds: seats });
        await ctx.reply(`✅ **Circle created: ${circle.displayName}** (${circle.seatPersonaIds.map((id) => `@${id}`).join(', ')})`);
      } catch (error: unknown) {
        await ctx.reply(`❌ Circle could not be created: ${error instanceof Error ? error.message : String(error)}`);
      }
      return true;
    }
    if (sub === 'deliberate') {
      const circleId = (parts[1] || '').trim();
      const topic = parts.slice(2).join(' ').trim();
      if (!circleId || !topic) {
        await ctx.reply('Usage: `/circle deliberate <id> <topic>`');
        return true;
      }
      try {
        const result = await personas.deliberateCircle(circleId, { topic });
        await ctx.reply(result.needsHuman ? `⏸️ **Circle paused for you** (${result.receipts.length} turns)` : `✅ **Circle deliberated** (${result.receipts.length} turns, settled=${result.settled})`);
      } catch (error: unknown) {
        await ctx.reply(`❌ Circle could not deliberate: ${error instanceof Error ? error.message : String(error)}`);
      }
      return true;
    }
    const circles = await personas.listCircles();
    if (circles.length === 0) {
      await ctx.reply('No circles yet. Create one with `/circle create @a @b`.');
      return true;
    }
    await ctx.reply(`⭕ **Circles**\n\n${circles.map((circle) => `• **${circle.displayName}** (${circle.id}) — ${circle.seatPersonaIds.map((id) => `@${id}`).join(', ')}`).join('\n')}`);
    return true;
  }

  private async canonicalList(ctx: IMessageContext, personas: NonNullable<typeof this.personas>): Promise<boolean> {
    const roster = await personas.listPersonas();
    if (roster.length === 0) {
      await ctx.reply('No personas currently registered. Create one using `/bot create <description>`.');
      return true;
    }
    const lines = [
      '📋 **Zavorth Autonomous Personas Roster**',
      '',
      ...roster.map((p) => `• **@${p.id}** (${p.displayName}) — _${p.vocation}_\n  Mode: \`${p.isolationMode}\` | Tools: ${p.allowedTools?.length ?? 'all'}`),
      '',
      'Use `/bot inspect <id>` for details or mention `@<id>` to invoke.',
    ];
    await ctx.reply(lines.join('\n'));
    return true;
  }

  private async canonicalCreate(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, intent: string): Promise<boolean> {
    if (!intent) {
      await ctx.reply('Usage: `/bot create <description>`');
      return true;
    }
    try {
      const { legacyCreateToCanonical } = await import('../../../../infrastructure/personas/LegacyPersonaAdapter.js');
      const compiled = await this.compiler.compileFromIntent({ userIntent: intent });
      const persona = await personas.bringIntoBeing(legacyCreateToCanonical(compiled));
      await ctx.reply(`✨ **Persona Created: @${persona.id}**\n\n- **Name**: ${persona.displayName}\n- **Role**: ${persona.vocation}\n- **Isolation Mode**: \`${persona.isolationMode}\``);
    } catch (error: unknown) {
      await ctx.reply(`❌ Failed to create persona: ${error instanceof Error ? error.message : String(error)}`);
    }
    return true;
  }

  private async canonicalInspect(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, rawId: string): Promise<boolean> {
    if (!rawId) {
      await ctx.reply('Usage: `/bot inspect <id>`');
      return true;
    }
    try {
      const persona = await personas.describe(rawId.replace(/^@+/, '').toLowerCase());
      await ctx.reply(`🔍- **Persona Details: @${persona.id}**\n\n- **Name**: ${persona.displayName}\n- **Role**: ${persona.vocation}\n- **Isolation Mode**: \`${persona.isolationMode}\`\n\n**System Prompt Instructions:**\n\`\`\`markdown\n${persona.systemPrompt}\n\`\`\``);
    } catch {
      await ctx.reply(`❌ Persona @${rawId} not found in the roster.`);
    }
    return true;
  }

  private async canonicalDelete(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, rawId: string): Promise<boolean> {
    if (!rawId) {
      await ctx.reply('Usage: `/bot delete <id>`');
      return true;
    }
    try {
      await personas.dismiss(rawId.replace(/^@+/, '').toLowerCase());
      await ctx.reply(`✅ Persona @${rawId} successfully deleted.`);
    } catch (error: unknown) {
      await ctx.reply(`❌ Persona @${rawId} could not be deleted: ${error instanceof Error ? error.message : String(error)}`);
    }
    return true;
  }

  private async canonicalChat(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, args: string): Promise<boolean> {
    const parts = args.split(/\s+/).filter(Boolean);
    const targetId = (parts[0] || '').replace(/^@+/, '').toLowerCase();
    const prompt = parts.slice(1).join(' ').trim();
    if (!targetId || !prompt) {
      await ctx.reply('Usage: `/bot chat <id> <prompt>`');
      return true;
    }
    try {
      const result = await personas.invokePersona(targetId, prompt);
      await ctx.reply(`✅- [Persona: **@${result.personaId}**]\n${result.output}`);
    } catch (error: unknown) {
      await ctx.reply(`❌ Persona @${targetId} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return true;
  }

  private async canonicalPosture(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, subArgs: string): Promise<boolean> {
    const parts = subArgs.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      await ctx.reply('Usage: `/bot posture <id> <trait> <value>`');
      return true;
    }
    const id = (parts[0] || '').replace(/^@+/, '').toLowerCase();
    const persona = await personas.describe(id).catch(() => null);
    if (!persona) {
      await ctx.reply(this.t('bot.personaNotFound', { id: parts[0] || '' }, ctx.locale));
      return true;
    }
    const entity = new LivingPersonaEntity(
      { id: persona.id, name: persona.displayName, posture: persona.posture && Object.keys(persona.posture).length > 0 ? { ...persona.posture } : { caution: 0.5, directness: 0.8 }, memoryNamespace: `persona:${persona.id}`, isolationMode: (persona.isolationMode === 'desktop' || persona.isolationMode === 'microvm' ? 'direct' : persona.isolationMode) as 'direct', allowedTools: persona.allowedTools ? [...persona.allowedTools] : [] },
      new PersonaDiskMemoryProvider(this.personasDir ?? undefined),
    );
    const trait = parts[1] || '';
    const value = Number(parts[2] || '');
    if (!trait || Number.isNaN(value)) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return true;
    }
    entity.updatePosture({ [trait]: value });
    await personas.revise(id, { posture: entity.getPosture() });
    await ctx.reply(this.t('bot.toneUpdated', { id: parts[0] || '' }, ctx.locale));
    return true;
  }

  private async canonicalMemory(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, subArgs: string): Promise<boolean> {
    const trimmed = subArgs.trim();
    if (!trimmed) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return true;
    }
    const parts = trimmed.split(/\s+/).filter(Boolean);
    const id = (parts[0] || '').replace(/^@+/, '').toLowerCase();
    const action = (parts[1] || '').toLowerCase();
    const persona = await personas.describe(id).catch(() => null);
    if (!persona) {
      await ctx.reply(this.t('bot.personaNotFound', { id: parts[0] || '' }, ctx.locale));
      return true;
    }
    const provider = new PersonaDiskMemoryProvider(this.personasDir ?? undefined);
    if (action === 'clear') {
      await provider.clear(`persona:${id}`);
      await ctx.reply(this.t('bot.memoryCleared', { id: parts[0] || '' }, ctx.locale));
      return true;
    }
    const query = parts.slice(1).join(' ');
    if (action === 'store' && query) {
      await provider.store(`persona:${id}`, query);
    }
    const matches = await provider.query(`persona:${id}`, action === 'query' || action === 'search' ? query : '', 10);
    await ctx.reply(this.t('bot.memoryInspected', { id: parts[0] || '', count: matches.length }, ctx.locale));
    return true;
  }

  private async canonicalPipeline(ctx: IMessageContext, personas: NonNullable<typeof this.personas>, subArgs: string): Promise<boolean> {
    if (!subArgs.trim()) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return true;
    }
    const validIds = new Set((await personas.listPersonas()).map((p) => p.id.toLowerCase()));
    const parsedStages = parsePipelineChainWithPrompts(subArgs);
    const chain = parsedStages ? parsedStages.map((s) => s.personaId) : parsePipelineCommand(subArgs);
    if (!chain || chain.length < 2) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return true;
    }
    for (const segment of chain) {
      if (!validIds.has(segment.toLowerCase())) {
        await ctx.reply(this.t('bot.personaNotFound', { id: segment }, ctx.locale));
        return true;
      }
    }
    const formatted = chain.join(' -> ');
    await ctx.reply(this.t('bot.pipelineStarted', { chain: formatted }, ctx.locale));
    if (this.canonicalPipelineService) {
      const result = await this.canonicalPipelineService.execute({ chain: parsedStages ?? chain, initialPrompt: 'Execute pipeline sequence' });
      await ctx.reply(result.ok ? `✅ **Pipeline Completed** (${formatted})\n\n${result.finalOutput}` : `❌ **Pipeline Failed** (${formatted})\n\n${result.error || 'Execution failed'}`);
    }
    return true;
  }

  private async handleCanonicalMention(ctx: IMessageContext, fullText: string): Promise<boolean> {
    const personas = this.personas;
    if (!personas) return false;
    const roster = await personas.listPersonas();
    const validIds = new Set(roster.map((p) => p.id.toLowerCase()));
    for (const key of this.livingEntities.keys()) validIds.add(key.toLowerCase());
    const pipelineStages = parsePipelineChainWithPrompts(fullText, validIds);
    if (pipelineStages && pipelineStages.length >= 2) {
      const formatted = pipelineStages.map((s) => `@${s.personaId}`).join(' -> ');
      await ctx.reply(this.t('bot.pipelineStarted', { chain: formatted }, ctx.locale));
      if (this.canonicalPipelineService) {
        const result = await this.canonicalPipelineService.execute({ chain: pipelineStages });
        await ctx.reply(result.ok ? `✅ **Pipeline Completed** (${formatted})\n\n${result.finalOutput}` : `❌ **Pipeline Failed** (${formatted})\n\n${result.error || 'Execution failed'}`);
      }
      return true;
    }
    if (this.sparkRegistry) {
      const sparkMention = this.sparkRegistry.resolveMention(fullText);
      if (sparkMention) {
        const executor = await createSparkExecutor();
        const result = await executor.executeSparkTask(sparkMention.spark.id, sparkMention.spark.name, sparkMention.spark.isolationMode, sparkMention.strippedPrompt || 'Continue the task.', { allowedTools: sparkMention.spark.allowedTools, allowedDomains: sparkMention.spark.allowedDomains, timeoutMs: 300000, allowMutatingTools: true });
        await ctx.reply(result.error ? `❌ [Spark @${sparkMention.spark.id} error: ${result.error}]` : result.output);
        return true;
      }
    }
    const atIndex = fullText.indexOf('@');
    if (atIndex === -1) return false;
    const rest = fullText.slice(atIndex + 1).trim();
    const candidate = rest.split(/\s+/)[0]?.replace(/^@+/, '').toLowerCase() || '';
    const prompt = rest.split(/\s+/).slice(1).join(' ').trim();
    if (!validIds.has(candidate)) return false;
    if (!prompt) {
      await ctx.reply(`Usage: @${candidate} <prompt>`);
      return true;
    }
    try {
      const result = await personas.invokePersona(candidate, prompt);
      await ctx.reply(result.output);
    } catch (error: unknown) {
      await ctx.reply(`❌ [Persona @${candidate}] ${error instanceof Error ? error.message : String(error)}`);
    }
    return true;
  }

  private async handleList(ctx: IMessageContext): Promise<void> {
    await this.refreshAgentCache();
    const agents = Array.from(this.agentCache.values());

    if (agents.length === 0) {
      await ctx.reply('No personas currently registered. Create one using `/bot create <description>`.');
      return;
    }

    const lines = [
      '📋 **Zavorth Autonomous Personas Roster**',
      '',
      ...agents.map((p) => {
        const modeBadge = p.isolationMode === 'docker' ? '🐳 docker' : '⚡ direct';
        const passiveBadge = p.mayAddress && p.mayAddress.length > 0 ? '🔗 connected' : '🎯 task';
        return `• **@${p.id}** (${p.name}) — _${p.role}_\n  Mode: \`${modeBadge}\` | \`${passiveBadge}\` | Model: ${p.modelProfile || 'default'}`;
      }),
      '',
      'Use `/bot inspect <id>` for details or mention `@<id>` to invoke.',
    ];

    await ctx.reply(lines.join('\n'));
  }

  private async handleCreate(ctx: IMessageContext, intentDescription: string): Promise<void> {
    if (!intentDescription) {
      await ctx.reply('Usage: `/bot create <description>`\nExample: `/bot create SQL database optimizer for slow postgres queries`');
      return;
    }

    try {
      const compiled = await this.compiler.compileFromIntent({
        userIntent: intentDescription,
      });

      const createInput: GatewayAgentCreateInput = {
        id: compiled.id,
        name: compiled.name,
        role: compiled.role,
        modelProfile: compiled.modelPreference,
        isolationMode: compiled.isolationMode,
        mayAddress: compiled.mayAddress,
        avatar: compiled.avatar,
        systemPrompt: compiled.systemPrompt,
        allowedTools: compiled.allowedTools,
      };
      const agent = await this.gatewayClient.agents.create(createInput);
      this.invalidateAgentCache();

      const persona: Persona = {
        id: agent.id,
        name: agent.name,
        role: agent.role,
        avatar: compiled.avatar || '🤖',
        systemPrompt: compiled.systemPrompt || `You are ${agent.name}. ${agent.role || ''}`.trim(),
        modelPreference: agent.modelProfile ?? compiled.modelPreference ?? null,
        isolationMode: agent.isolationMode as 'direct' | 'docker',
        posture: compiled.posture ?? { caution: 0.5, directness: 0.8 },
        allowedTools: compiled.allowedTools ? [...compiled.allowedTools] : [],
        mayAddress: agent.mayAddress,
        passiveInspectionEnabled: compiled.passiveInspectionEnabled ?? false,
        allowedDomains: compiled.allowedDomains ?? [],
        createdAt: agent.createdAt,
        updatedAt: agent.updatedAt,
      };
      this.getOrCreateLivingEntity(persona);
      if (this.personaRegistry) {
        await this.personaRegistry.registerPersona(persona);
      }

      const lines = [
        `✨ **Persona Created: @${agent.id}**`,
        '',
        `- **Name**: ${agent.name}`,
        `- **Role**: ${agent.role}`,
        `- **Isolation Mode**: \`${agent.isolationMode}\``,
        `- **Model**: ${agent.modelProfile || 'default'}`,
        `- **Allowed Tools**: ${(agent.allowedTools ?? []).length > 0 ? (agent.allowedTools ?? []).map((tool) => `\`${tool}\``).join(', ') : 'none'}`,
        `- **May Address**: ${agent.mayAddress.length > 0 ? agent.mayAddress.map((a: string) => `\`@${a}\``).join(', ') : 'none'}`,
        '',
        `_Invoke by typing: \`@${agent.id} <your task>\` or \`/bot chat ${agent.id} <your task>\`_`,
      ];

      await ctx.reply(lines.join('\n'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await ctx.reply(`❌ Failed to create persona: ${message}`);
    }
  }

  private async handleInspect(ctx: IMessageContext, rawId: string): Promise<void> {
    if (!rawId) {
      await ctx.reply('Usage: `/bot inspect <id>`');
      return;
    }

    const agent = await this.getAgentFromCache(rawId);
    if (!agent) {
      const direct = await this.gatewayClient.agents.get(rawId);
      if (!direct) {
        await ctx.reply(`❌ Persona @${rawId} not found in the roster.`);
        return;
      }
    }

    const targetAgent = agent || (await this.gatewayClient.agents.get(rawId))!;
    const lines = [
      `🤖 **Persona Details: @${targetAgent.id}**`,
      '',
      `- **Name**: ${targetAgent.name}`,
      `- **Role**: ${targetAgent.role}`,
      `- **Isolation Mode**: \`${targetAgent.isolationMode}\``,
      `- **Model Profile**: ${targetAgent.modelProfile || 'default'}`,
      `- **May Address**: ${targetAgent.mayAddress.length > 0 ? targetAgent.mayAddress.map((a) => `\`@${a}\``).join(', ') : 'none'}`,
      `- **Allowed Tools**: ${(targetAgent.allowedTools ?? []).length > 0 ? (targetAgent.allowedTools ?? []).map((tool) => `\`${tool}\``).join(', ') : 'none'}`,
      `- **Created**: ${targetAgent.createdAt}`,
      `- **Updated**: ${targetAgent.updatedAt}`,
      '',
      '**System Prompt Instructions:**',
      '```markdown',
      `You are ${targetAgent.name}. ${targetAgent.role || ''}`.trim(),
      '```',
    ];

    await ctx.reply(lines.join('\n'));
  }

  private async handleDelete(ctx: IMessageContext, rawId: string): Promise<void> {
    if (!rawId) {
      await ctx.reply('Usage: `/bot delete <id>`');
      return;
    }

    const deleted = await this.gatewayClient.agents.delete(rawId);
    if (deleted.ok) {
      this.invalidateAgentCache();
      this.livingEntities.delete(rawId.toLowerCase());
      if (this.personaRegistry) {
        await this.personaRegistry.deletePersona(rawId);
      }
      await ctx.reply(`🗑️ Persona @${rawId} successfully deleted.`);
    } else {
      await ctx.reply(`❌ Persona @${rawId} could not be deleted (not found or system protected).`);
    }
  }

  private async handleChat(ctx: IMessageContext, args: string): Promise<void> {
    const parts = args.split(/\s+/);
    const targetId = (parts[0] || '').toLowerCase();
    const prompt = parts.slice(1).join(' ').trim();

    if (!targetId || !prompt) {
      await ctx.reply('Usage: `/bot chat <id> <prompt>`\nExample: `/bot chat executor write tests for auth module`');
      return;
    }

    const agent = await this.getAgentFromCache(targetId);
    if (!agent) {
      await ctx.reply(`❌ Persona @${targetId} not found.`);
      return;
    }

    if (!this.personaRunner) {
      await ctx.reply(`⚠️ Persona @${agent.id} exists, but no execution backend is configured on this surface. Use \`/bot inspect ${agent.id}\` to review it, or wire a persona task runner to enable dispatch.`);
      return;
    }

    const persona: Persona = {
      id: agent.id,
      name: agent.name,
      role: agent.role,
      avatar: '🤖',
      systemPrompt: `You are ${agent.name}. ${agent.role || ''}`.trim(),
      modelPreference: agent.modelProfile,
      isolationMode: agent.isolationMode as 'direct' | 'docker',
      posture: { caution: 0.5, directness: 0.8 },
      allowedTools: [],
      mayAddress: agent.mayAddress,
      passiveInspectionEnabled: false,
      allowedDomains: [],
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    };

    const result = await this.personaRunner.runPersonaTask({
      persona,
      prompt,
      sessionId: ctx.chatId || null,
    });

    if (result.ok) {
      await ctx.reply(`🤖 [Persona: **@${persona.id}** (${persona.role})]\n${result.output}`);
      return;
    }

    await ctx.reply(`❌ Persona @${persona.id} failed to dispatch: ${result.error || 'unknown error'}`);
  }

  private async handleReview(ctx: IMessageContext, topic: string): Promise<void> {
    if (!topic) {
      await ctx.reply('Usage: `/review <topic>` or `/bot review <topic>`\nExample: `/review Migrate auth session tokens to HTTP-only cookies`');
      return;
    }

    const debate = await this.peerReviewService.conductDialecticDebate(topic);
    const modeBadge = debate.mode === 'deterministic_framework' ? ' [deterministic framework]' : '';
    const lines = [
      `🏛️ **Peer Review Dialectic Deliberation: "${debate.topic}"${modeBadge}**`,
      '',
      `### 💡 Thesis: ${debate.thesis.name}`,
      `> **Position**: ${debate.thesis.position}`,
      ...debate.thesis.arguments.map((a) => `- ${a}`),
      '',
      `### 🛡️ Antithesis: ${debate.antithesis.name}`,
      `> **Position**: ${debate.antithesis.position}`,
      ...debate.antithesis.counterArguments.map((a) => `- ${a}`),
      '',
      `### ⚖️ Council Synthesis & Recommendation`,
      `**Consensus Points**:`,
      ...debate.synthesis.consensusPoints.map((c) => `✅ ${c}`),
      '',
      `**Actionable Recommendation**:`,
      `> ${debate.synthesis.actionableRecommendation}`,
    ];

    await ctx.reply(lines.join('\n'));
  }

  private async handlePosture(ctx: IMessageContext, subArgs: string): Promise<void> {
    const trimmed = subArgs.trim();
    if (!trimmed) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    const parts = trimmed.split(/\s+/);
    const rawId = parts[0] || '';
    const id = rawId.replace(/^@+/, '').toLowerCase();
    const rest = parts.slice(1).join(' ').trim();

    await this.refreshAgentCache();
    let entity = this.livingEntities.get(id);
    const baseAgent = this.agentCache.get(id);

    if (!entity && !baseAgent) {
      await ctx.reply(this.t('bot.personaNotFound', { id: rawId }, ctx.locale));
      return;
    }

    if (!entity && baseAgent) {
      const persona: Persona = {
        id: baseAgent.id,
        name: baseAgent.name,
        role: baseAgent.role,
        avatar: '🤖',
        systemPrompt: `You are ${baseAgent.name}. ${baseAgent.role || ''}`.trim(),
        modelPreference: baseAgent.modelProfile,
        isolationMode: baseAgent.isolationMode as 'direct' | 'docker',
        posture: { caution: 0.5, directness: 0.8 },
        allowedTools: [],
        mayAddress: baseAgent.mayAddress,
        passiveInspectionEnabled: false,
        allowedDomains: [],
        createdAt: baseAgent.createdAt,
        updatedAt: baseAgent.updatedAt,
      };
      entity = this.getOrCreateLivingEntity(persona);
    }

    if (!rest) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    const delta: Record<string, number> = {};
    if (rest.startsWith('{')) {
      try {
        const parsed = JSON.parse(rest);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
          return;
        }
        for (const [k, v] of Object.entries(parsed)) {
          const num = Number(v);
          if (isNaN(num)) {
            await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
            return;
          }
          delta[k] = num;
        }
      } catch {
        await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
        return;
      }
    } else {
      const subParts = rest.split(/\s+/);
      const trait = subParts[0] || '';
      const val = subParts[1] || '';
      const numVal = Number(val);
      if (!trait || isNaN(numVal)) {
        await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
        return;
      }
      delta[trait] = numVal;
    }

    try {
      entity!.updatePosture(delta);
      const updatedPosture = entity!.getPosture();
      if (this.personaRegistry) {
        await this.personaRegistry.updatePersona(id, { posture: updatedPosture });
      }
      await this.gatewayClient.agents.update({
        agentId: id,
        posture: updatedPosture,
      });
    } catch {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    await ctx.reply(this.t('bot.toneUpdated', { id: rawId }, ctx.locale));
  }

  private async handleMemory(ctx: IMessageContext, subArgs: string): Promise<void> {
    const trimmed = subArgs.trim();
    if (!trimmed) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    const parts = trimmed.split(/\s+/);
    const rawId = parts[0] || '';
    const id = rawId.replace(/^@+/, '').toLowerCase();
    const actionOrQuery = parts.slice(1).join(' ').trim();

    await this.refreshAgentCache();
    let entity = this.livingEntities.get(id);
    const baseAgent = this.agentCache.get(id);

    if (!entity && !baseAgent) {
      await ctx.reply(this.t('bot.personaNotFound', { id: rawId }, ctx.locale));
      return;
    }

    if (!entity && baseAgent) {
      const persona: Persona = {
        id: baseAgent.id,
        name: baseAgent.name,
        role: baseAgent.role,
        avatar: '🤖',
        systemPrompt: `You are ${baseAgent.name}. ${baseAgent.role || ''}`.trim(),
        modelPreference: baseAgent.modelProfile,
        isolationMode: baseAgent.isolationMode as 'direct' | 'docker',
        posture: { caution: 0.5, directness: 0.8 },
        allowedTools: [],
        mayAddress: baseAgent.mayAddress,
        passiveInspectionEnabled: false,
        allowedDomains: [],
        createdAt: baseAgent.createdAt,
        updatedAt: baseAgent.updatedAt,
      };
      entity = this.getOrCreateLivingEntity(persona);
    }

    if (actionOrQuery.toLowerCase() === 'clear') {
      await entity!.clearMemories();
      await ctx.reply(this.t('bot.memoryCleared', { id: rawId }, ctx.locale));
      return;
    }

    if (!actionOrQuery || actionOrQuery.toLowerCase() === 'list' || actionOrQuery.toLowerCase() === 'inspect') {
      const memories = await entity!.queryMemories('', 10);
      await ctx.reply(this.t('bot.memoryInspected', { id: rawId, count: memories.length }, ctx.locale));
      return;
    }

    if (actionOrQuery.toLowerCase().startsWith('query ') || actionOrQuery.toLowerCase().startsWith('search ')) {
      const searchTerm = actionOrQuery.replace(/^(?:query|search)\s+/i, '').trim();
      const memories = await entity!.queryMemories(searchTerm, 10);
      await ctx.reply(this.t('bot.memoryInspected', { id: rawId, count: memories.length }, ctx.locale));
      return;
    }

    await entity!.storeMemory(actionOrQuery);
    const memories = await entity!.queryMemories(actionOrQuery, 10);
    await ctx.reply(this.t('bot.memoryInspected', { id: rawId, count: memories.length }, ctx.locale));
  }

  private async handleNaturalMentionOrPipeline(ctx: IMessageContext, fullText: string): Promise<boolean> {
    await this.refreshAgentCache();
    const validPersonaIds = new Set<string>();
    for (const agent of this.agentCache.values()) {
      validPersonaIds.add(agent.id.toLowerCase());
    }
    for (const key of this.livingEntities.keys()) {
      validPersonaIds.add(key.toLowerCase());
    }

    // 1. Pipeline check (@stage1 -> @stage2)
    const pipelineStages = parsePipelineChainWithPrompts(fullText, validPersonaIds);
    if (pipelineStages && pipelineStages.length >= 2) {
      const formattedChain = pipelineStages.map((s) => `@${s.personaId}`).join(' -> ');
      await ctx.reply(this.t('bot.pipelineStarted', { chain: formattedChain }, ctx.locale));

      if (this.pipelineExecutor) {
        const result = await this.pipelineExecutor.executePipeline({ chain: pipelineStages });
        if (result.ok) {
          await ctx.reply(`✅ **Pipeline Completed** (${formattedChain})\n\n${result.finalOutput}`);
        } else {
          await ctx.reply(`❌ **Pipeline Failed** (${formattedChain})\n\n${result.error || 'Execution failed'}`);
        }
      }
      return true;
    }

    // 2. Single Spark mention (@thea, @coder, etc.)
    if (this.sparkRegistry) {
      const sparkMention = this.sparkRegistry.resolveMention(fullText);
      if (sparkMention) {
        const executor = await createSparkExecutor();

        const result = await executor.executeSparkTask(
          sparkMention.spark.id,
          sparkMention.spark.name,
          sparkMention.spark.isolationMode,
          sparkMention.strippedPrompt || 'Continue the task.',
          {
            allowedTools: sparkMention.spark.allowedTools,
            allowedDomains: sparkMention.spark.allowedDomains,
            timeoutMs: 300000,
            allowMutatingTools: true,
          }
        );

        const responseText = result.error
          ? `❌ [Spark @${sparkMention.spark.id} error: ${result.error}]`
          : result.output;

        await ctx.reply(responseText);
        return true;
      }
    }

    // 3. Single persona mention (@persona <prompt>)
    const mention = await this.resolveMention(fullText, validPersonaIds);
    if (mention) {
      if (!this.personaRunner) {
        await ctx.reply(this.t('bot.backendNotConfigured', {}, ctx.locale));
        return true;
      }
      const result = await this.personaRunner.runPersonaTask({
        persona: mention.persona,
        prompt: mention.strippedPrompt,
      });
      if (result.ok) {
        await ctx.reply(result.output);
      } else {
        await ctx.reply(`❌ [Persona @${mention.persona.id}] ${result.error || 'Execution failed'}`);
      }
      return true;
    }

    return false;
  }

  private async resolveMention(fullText: string, validPersonaIds: Set<string>): Promise<{ persona: Persona; strippedPrompt: string } | null> {
    const mentionMatch = fullText.match(/^@(\S+)\s+(.+)$/);
    if (!mentionMatch) {
      return null;
    }
    const personaId = mentionMatch[1].toLowerCase();
    const prompt = mentionMatch[2].trim();

    if (!validPersonaIds.has(personaId)) {
      return null;
    }

    let agent: GatewayAgentSummary | null | undefined = this.agentCache.get(personaId);
    if (!agent) {
      await this.refreshAgentCache();
      agent = this.agentCache.get(personaId);
    }
    if (!agent) {
      agent = await this.gatewayClient.agents.get(personaId);
    }
    if (!agent) {
      return null;
    }

    const persona: Persona = {
      id: agent.id,
      name: agent.name,
      role: agent.role,
      avatar: '🤖',
      systemPrompt: `You are ${agent.name}. ${agent.role || ''}`.trim(),
      modelPreference: agent.modelProfile,
      isolationMode: agent.isolationMode as 'direct' | 'docker',
      posture: { caution: 0.5, directness: 0.8 },
      allowedTools: [],
      mayAddress: agent.mayAddress,
      passiveInspectionEnabled: false,
      allowedDomains: [],
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    };

    return { persona, strippedPrompt: prompt };
  }

  private async handlePipeline(ctx: IMessageContext, subArgs: string): Promise<void> {
    const trimmed = subArgs.trim();
    if (!trimmed) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    await this.refreshAgentCache();
    const validPersonaIds = new Set<string>();
    for (const agent of this.agentCache.values()) {
      validPersonaIds.add(agent.id.toLowerCase());
    }
    for (const key of this.livingEntities.keys()) {
      validPersonaIds.add(key.toLowerCase());
    }

    const parsedStages = parsePipelineChainWithPrompts(trimmed);
    const rawChain = parsedStages ? parsedStages.map((s) => s.personaId) : parsePipelineCommand(trimmed);
    if (!rawChain || rawChain.length < 2) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    for (const segment of rawChain) {
      if (!validPersonaIds.has(segment.toLowerCase())) {
        await ctx.reply(this.t('bot.personaNotFound', { id: segment }, ctx.locale));
        return;
      }
    }

    const formattedChain = rawChain.join(' -> ');
    await ctx.reply(this.t('bot.pipelineStarted', { chain: formattedChain }, ctx.locale));

    if (this.pipelineExecutor) {
      const pipelineInput = parsedStages && parsedStages.some((s) => Boolean(s.stagePrompt))
        ? { chain: parsedStages }
        : { chain: rawChain, initialPrompt: 'Execute pipeline sequence' };

      const result = await this.pipelineExecutor.executePipeline(pipelineInput);
      if (result.ok) {
        await ctx.reply(`✅ **Pipeline Completed** (${formattedChain})\n\n${result.finalOutput}`);
      } else {
        await ctx.reply(`❌ **Pipeline Failed** (${formattedChain})\n\n${result.error || 'Execution failed'}`);
      }
    }
  }

  private async handleHelp(ctx: IMessageContext): Promise<void> {
    const lines = [
      '📖 **Zavorth Bot Command Reference**',
      '',
      '`/bot list` — List all registered personas in the roster',
      '`/bot create <intent>` — Synthesize and register a new persona from natural language',
      '`/bot inspect <id>` — View detailed configuration and system prompt of a persona',
      '`/bot delete <id>` — Remove a persona from the roster',
      '`/bot chat <id> <prompt>` — Dispatch a prompt directly to a specialized persona',
      '`/bot review <topic>` or `/review <topic>` — Trigger a dialectic multi-persona peer review deliberation',
      '`/bot posture <id> <trait> <val>` — Adjust behavioral posture traits for a persona',
      '`/bot memory <id> [query|clear]` — Inspect or purge persona memory graph',
      '`/bot pipeline <bot1> -> <bot2>` — Chain multiple autonomous personas into a sequential pipeline',
    ];
    await ctx.reply(lines.join('\n'));
  }
}
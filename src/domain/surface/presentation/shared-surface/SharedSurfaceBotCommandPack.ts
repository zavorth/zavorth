import type { IMessageContext } from '../../../../contracts/IMessageBroker.js';
import { PersonaRegistryService } from '../../../../runtime/agent/roster/PersonaRegistryService.js';
import { DynamicPersonaCompilerService } from '../../../../runtime/agent/roster/DynamicPersonaCompilerService.js';
import { PeerReviewAdvisoryService } from '../../../../runtime/agent/advisory/PeerReviewAdvisoryService.js';
import type { PersonaTaskRunner } from '../../../../runtime/agent/roster/PersonaTaskRunnerContract.js';
import { LivingPersonaEntity } from '../../../../runtime/agent/roster/LivingPersonaEntity.js';
import { PersonaDiskMemoryProvider } from '../../../../runtime/agent/roster/PersonaMemoryProvider.js';
import type { Persona } from '../../../../runtime/agent/roster/PersonaContract.js';
import {
  parsePipelineCommand,
  parsePipelineChainWithPrompts,
} from '../../application/surface-projection/interaction/OmniMentionRouter.js';
import { PersonaPipelineExecutor } from '../../../../runtime/agent/roster/PersonaPipelineExecutor.js';
import { createLegacyAwareLocalizationService } from '../../../../services/localization/legacySupport.js';
import type { ZavorthLocalizationService } from '../../../../services/localization/ZavorthLocalizationService.js';
import { SparkRegistryService } from '../../../../domain/sparks/application/services/SparkRegistryService.js';
import { SparkCommandDescriptor } from '../../../../domain/execution/infrastructure/commands/builtin/SparkCommandDescriptor.js';

export interface SharedSurfaceBotCommandPackDeps {
  personaRegistryService: PersonaRegistryService;
  dynamicCompilerService?: DynamicPersonaCompilerService;
  peerReviewService?: PeerReviewAdvisoryService;
  personaRunner?: PersonaTaskRunner | null;
  pipelineExecutor?: PersonaPipelineExecutor | null;
  livingPersonaEntities?: Map<string, LivingPersonaEntity>;
  livingPersonaRegistry?: Map<string, LivingPersonaEntity>;
  localizationService?: ZavorthLocalizationService;
}

export class SharedSurfaceBotCommandPack {
  private readonly registry: PersonaRegistryService;
  private readonly compiler: DynamicPersonaCompilerService;
  private readonly peerReviewService: PeerReviewAdvisoryService;
  private readonly personaRunner: PersonaTaskRunner | null;
  private readonly pipelineExecutor: PersonaPipelineExecutor | null;
  private readonly livingEntities: Map<string, LivingPersonaEntity>;
  private readonly localizationService: ZavorthLocalizationService;

  constructor(deps: SharedSurfaceBotCommandPackDeps) {
    this.registry = deps.personaRegistryService;
    this.compiler = deps.dynamicCompilerService || new DynamicPersonaCompilerService();
    this.peerReviewService = deps.peerReviewService || new PeerReviewAdvisoryService();
    this.personaRunner = deps.personaRunner || null;
    this.pipelineExecutor =
      deps.pipelineExecutor !== undefined
        ? deps.pipelineExecutor
        : deps.personaRunner
          ? new PersonaPipelineExecutor(this.registry, deps.personaRunner)
          : null;
    this.livingEntities = deps.livingPersonaEntities || deps.livingPersonaRegistry || new Map();
    this.localizationService = deps.localizationService || createLegacyAwareLocalizationService();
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
    if (commandType === '/review') {
      await this.handleReview(ctx, String(args || '').trim());
      return true;
    }

    if (commandType.startsWith('@')) {
      const fullText = `${commandType} ${args}`.trim();
      return this.handleNaturalMentionOrPipeline(ctx, fullText);
    }

    if (commandType === '/spark' || commandType === '/sparks') {
      const descriptor = new SparkCommandDescriptor();
      const tokens = args ? args.split(/\s+/).filter(Boolean) : [];
      const result = await descriptor.execute({
        _: tokens,
      });
      await ctx.reply(result.formattedOutput || result.message);
      return true;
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

  private async handleList(ctx: IMessageContext): Promise<void> {
    await this.registry.initialize();
    const personas = this.registry.listPersonas();

    if (personas.length === 0) {
      await ctx.reply('No personas currently registered. Create one using `/bot create <description>`.');
      return;
    }

    const lines = [
      '📋 **Zavorth Autonomous Personas Roster**',
      '',
      ...personas.map((p) => {
        const modeBadge = p.isolationMode === 'docker' ? '🐳 docker' : '⚡ direct';
        const passiveBadge = p.passiveInspectionEnabled ? '🛡️ observer' : '🎯 task';
        return `• **@${p.id}** (${p.name}) — _${p.role}_\n  Mode: \`${modeBadge}\` | \`${passiveBadge}\` | Tools: ${p.allowedTools?.length ?? 'all'}`;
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

    await this.registry.initialize();
    try {
      const compiled = await this.compiler.compileFromIntent({
        userIntent: intentDescription,
      });

      const persona = await this.registry.registerPersona(compiled);
      this.getOrCreateLivingEntity(persona);

      const lines = [
        `✨ **Persona Created: @${persona.id}**`,
        '',
        `- **Name**: ${persona.name}`,
        `- **Role**: ${persona.role}`,
        `- **Isolation Mode**: \`${persona.isolationMode}\``,
        `- **Allowed Tools**: ${persona.allowedTools ? persona.allowedTools.map((t) => `\`${t}\``).join(', ') : 'All Workspace Tools'}`,
        '',
        `_Invoke by typing: \`@${persona.id} <your task>\` or \`/bot chat ${persona.id} <your task>\`_`,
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

    await this.registry.initialize();
    const persona = this.registry.getPersona(rawId);
    if (!persona) {
      await ctx.reply(`❌ Persona @${rawId} not found in the roster.`);
      return;
    }

    const lines = [
      `🤖 **Persona Details: @${persona.id}**`,
      '',
      `- **Name**: ${persona.name}`,
      `- **Role**: ${persona.role}`,
      `- **Avatar**: ${persona.avatar}`,
      `- **Isolation Mode**: \`${persona.isolationMode}\``,
      `- **Passive Inspection**: \`${persona.passiveInspectionEnabled ? 'Active' : 'Disabled'}\``,
      `- **Allowed Domains**: ${persona.allowedDomains && persona.allowedDomains.length > 0 ? persona.allowedDomains.map((d) => `\`${d}\``).join(', ') : 'None'}`,
      `- **Allowed Tools**: ${persona.allowedTools && persona.allowedTools.length > 0 ? persona.allowedTools.map((t) => `\`${t}\``).join(', ') : 'Default Workspace Tools'}`,
      '',
      '**System Prompt Instructions:**',
      '```markdown',
      persona.systemPrompt,
      '```',
    ];

    await ctx.reply(lines.join('\n'));
  }

  private async handleDelete(ctx: IMessageContext, rawId: string): Promise<void> {
    if (!rawId) {
      await ctx.reply('Usage: `/bot delete <id>`');
      return;
    }

    await this.registry.initialize();
    const deleted = await this.registry.deletePersona(rawId);
    if (deleted) {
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

    await this.registry.initialize();
    const persona = this.registry.getPersona(targetId);
    if (!persona) {
      await ctx.reply(`❌ Persona @${targetId} not found.`);
      return;
    }

    if (!this.personaRunner) {
      await ctx.reply(`⚠️ Persona @${persona.id} exists, but no execution backend is configured on this surface. Use \`/bot inspect ${persona.id}\` to review it, or wire a persona task runner to enable dispatch.`);
      return;
    }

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

    await this.registry.initialize();
    let entity = this.livingEntities.get(id);
    const basePersona = this.registry.getPersona(id);

    if (!entity && !basePersona) {
      await ctx.reply(this.t('bot.personaNotFound', { id: rawId }, ctx.locale));
      return;
    }

    if (!entity && basePersona) {
      entity = this.getOrCreateLivingEntity(basePersona);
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
      await this.registry.updatePersona(id, {
        posture: entity!.getPosture(),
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

    await this.registry.initialize();
    let entity = this.livingEntities.get(id);
    const basePersona = this.registry.getPersona(id);

    if (!entity && !basePersona) {
      await ctx.reply(this.t('bot.personaNotFound', { id: rawId }, ctx.locale));
      return;
    }

    if (!entity && basePersona) {
      entity = this.getOrCreateLivingEntity(basePersona);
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
    await this.registry.initialize();
    const validPersonaIds = new Set<string>();
    for (const p of this.registry.listPersonas()) {
      validPersonaIds.add(p.id.toLowerCase());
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

    // 2. Autonomous Zavorth Spark mention (@spark <prompt>) - Unified primary domain entity
    const sparkMention = new SparkRegistryService().resolveMention(fullText);
    if (sparkMention) {
      if (this.personaRunner) {
        const result = await this.personaRunner.runPersonaTask({
          persona: {
            id: sparkMention.spark.id,
            name: sparkMention.spark.name,
            role: sparkMention.spark.role,
            avatar: sparkMention.spark.avatar,
            systemPrompt: sparkMention.spark.systemPrompt,
            isolationMode: sparkMention.spark.isolationMode,
            // Sparks do not declare passive inspection: fail closed to false.
            passiveInspectionEnabled: false,
            allowedTools: sparkMention.spark.allowedTools
              ? [...sparkMention.spark.allowedTools]
              : null,
            allowedDomains: sparkMention.spark.allowedDomains
              ? [...sparkMention.spark.allowedDomains]
              : null,
            createdAt: sparkMention.spark.createdAt,
            updatedAt: sparkMention.spark.updatedAt,
          },
          prompt: sparkMention.strippedPrompt,
        });
        if (result.ok) {
          await ctx.reply(result.output);
        } else {
          await ctx.reply(`❌ [Spark @${sparkMention.spark.id}] ${result.error || 'Execution failed'}`);
        }
      } else {
        await ctx.reply(`⚡ [Target: ${sparkMention.spark.name} (@${sparkMention.spark.id})] -> ${sparkMention.strippedPrompt || 'Standby for instructions.'}\nRole: ${sparkMention.spark.role}\nStatus: Active & ready.`);
      }
      return true;
    }

    // 3. Legacy Persona fallback mention (@persona <prompt>)
    const mention = this.registry.resolveMention(fullText);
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

  private async handlePipeline(ctx: IMessageContext, subArgs: string): Promise<void> {
    const trimmed = subArgs.trim();
    if (!trimmed) {
      await ctx.reply(this.t('bot.invalidSyntax', {}, ctx.locale));
      return;
    }

    await this.registry.initialize();
    const validPersonaIds = new Set<string>();
    for (const p of this.registry.listPersonas()) {
      validPersonaIds.add(p.id.toLowerCase());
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

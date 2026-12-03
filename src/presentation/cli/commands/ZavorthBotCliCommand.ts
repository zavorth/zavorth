import { DynamicPersonaCompilerService } from '@zavorth/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import { EnsemblePersonaTaskRunner } from '@zavorth/domain/execution/infrastructure/agent/roster/EnsemblePersonaTaskRunner.js';
import { getRuntimeCompositionRoot } from '@zavorth/domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { PeerReviewAdvisoryService } from '@zavorth/domain/execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js';
import { LivingPersonaEntity } from '@zavorth/domain/execution/infrastructure/agent/roster/LivingPersonaEntity.js';
import { PersonaDiskMemoryProvider } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaMemoryProvider.js';
import { PersonaPipelineExecutor } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';
import { PersonaRegistryService } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import {
  parsePipelineCommand,
  parsePipelineChainWithPrompts,
} from '@zavorth/domain/surface/application/surface-projection/interaction/OmniMentionRouter.js';
import type { PersonaTaskRunner } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { Persona } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { GatewayAgentSummary } from '@zavorth/domain/gateway/application/GatewayAgentDirectoryService.js';
import type { SurfaceAgentGatewayClient } from '@zavorth/domain/surface/presentation/shared-surface/PersonaRegistryAgentClient.js';
import type { CliExecutionResult, CliWriter, ZavorthCliFlags } from '../ZavorthCliContract.js';
import { logger } from '../../../logger.js';

export interface ZavorthBotCliCommandDeps {
  gatewayClient: SurfaceAgentGatewayClient;
  dynamicCompilerService?: DynamicPersonaCompilerService;
  personaRunner?: PersonaTaskRunner;
  peerReviewService?: PeerReviewAdvisoryService;
  pipelineExecutor?: PersonaPipelineExecutor;
  livingPersonaEntities?: Map<string, LivingPersonaEntity>;
}

export async function handleZavorthBotCliCommand(input: {
  commandName: string | null;
  args: string;
  flags: ZavorthCliFlags;
  writer: CliWriter;
  deps?: ZavorthBotCliCommandDeps;
}): Promise<CliExecutionResult | null> {
  if (String(input.commandName || '').trim().toLowerCase() !== 'bot') {
    return null;
  }

  if (!input.deps?.gatewayClient) {
    throw new Error('ZavorthBotCliCommand requires gatewayClient in deps');
  }

  const gatewayClient = input.deps.gatewayClient;
  const compiler = input.deps?.dynamicCompilerService || new DynamicPersonaCompilerService();
  const runner =
    input.deps?.personaRunner ||
    new EnsemblePersonaTaskRunner(null, getRuntimeCompositionRoot('cli').getLlmRuntimeService());
  const peerReview = input.deps?.peerReviewService || new PeerReviewAdvisoryService();
  const pipelineExecutor =
    input.deps?.pipelineExecutor || new PersonaPipelineExecutor(new PersonaRegistryService(), runner);
  const livingEntities = input.deps?.livingPersonaEntities || new Map<string, LivingPersonaEntity>();

  const tokens = String(input.args || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const subcommand = String(tokens[0] || '').trim().toLowerCase();
  const subArgs = tokens.slice(1).join(' ').trim();

  switch (subcommand) {
    case 'list':
      return handleList(gatewayClient, input.flags, input.writer);
    case 'create':
      return handleCreate(gatewayClient, compiler, subArgs, input.flags, input.writer);
    case 'inspect':
      return handleInspect(gatewayClient, subArgs, input.flags, input.writer);
    case 'delete':
      return handleDelete(gatewayClient, subArgs, input.flags, input.writer);
    case 'chat':
      return handleChat(gatewayClient, runner, subArgs, input.flags.sessionId, input.flags, input.writer);
    case 'review':
      return handleReview(peerReview, subArgs, input.flags, input.writer);
    case 'posture':
    case 'tone':
      return handlePosture(gatewayClient, livingEntities, subArgs, input.flags, input.writer);
    case 'memory':
      return handleMemory(gatewayClient, livingEntities, subArgs, input.flags, input.writer);
    case 'pipeline':
      return handlePipeline(gatewayClient, pipelineExecutor, subArgs, input.flags, input.writer);
    default:
      return printUsage(input.writer);
  }
}

async function getOrCreateLivingEntity(
  personaId: string,
  gatewayClient: SurfaceAgentGatewayClient,
  livingEntities: Map<string, LivingPersonaEntity>,
): Promise<LivingPersonaEntity | null> {
  const normalizedId = personaId.replace(/^@+/, '').toLowerCase();
  const existing = livingEntities.get(normalizedId);
  if (existing) {
    return existing;
  }
  const agent = await gatewayClient.agents.get(normalizedId);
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
  const storageDir = '/tmp/gateway-cli-adapter';
  const memoryProvider = new PersonaDiskMemoryProvider(storageDir);
  const entity = new LivingPersonaEntity(
    {
      id: persona.id,
      name: persona.name,
      posture: persona.posture || { caution: 0.5, directness: 0.8 },
      memoryNamespace: `persona:${persona.id}`,
      isolationMode: persona.isolationMode || 'direct',
      allowedTools: persona.allowedTools || [],
    },
    memoryProvider,
  );
  livingEntities.set(normalizedId, entity);
  return entity;
}

async function handleList(
  gatewayClient: SurfaceAgentGatewayClient,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const agents = await gatewayClient.agents.list();

  if (flags.json) {
    const jsonStr = JSON.stringify(agents, null, 2);
    writer.line(jsonStr);
    return { ok: true, handled: true, output: [jsonStr], error: null };
  }

  if (agents.length === 0) {
    const body = 'No personas currently registered. Create one using: zavorth bot create <intent>';
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const lines = [
    'Zavorth Autonomous Personas Roster',
    '',
    ...agents.map((p) => {
      const modeBadge = p.isolationMode === 'docker' ? 'docker' : 'direct';
      const passiveBadge = p.passiveInspectionEnabled ? 'observer' : 'task';
      return `• @${p.id} (${p.name}) — ${p.role}\n  Mode: ${modeBadge} | ${passiveBadge} | Model: ${p.modelProfile || 'default'}`;
    }),
    '',
    'Use: zavorth bot inspect <id> for details.',
  ];
  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handleCreate(
  gatewayClient: SurfaceAgentGatewayClient,
  compiler: DynamicPersonaCompilerService,
  intentDescription: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  if (!intentDescription) {
    const body = 'Usage: zavorth bot create <intent>\nExample: zavorth bot create SQL database optimizer for slow postgres queries';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  try {
    const compiled = await compiler.compileFromIntent({ userIntent: intentDescription });
    const agent = await gatewayClient.agents.create({
      id: compiled.id,
      name: compiled.name,
      role: compiled.role,
      modelProfile: compiled.modelPreference,
      isolationMode: compiled.isolationMode,
      mayAddress: compiled.mayAddress,
      avatar: compiled.avatar,
      systemPrompt: compiled.systemPrompt,
      allowedTools: compiled.allowedTools,
      passiveInspectionEnabled: compiled.passiveInspectionEnabled,
    });

    if (flags.json) {
      const jsonStr = JSON.stringify(agent, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }

    const body = [
      `Persona Created: @${agent.id}`,
      '',
      `- Name: ${agent.name}`,
      `- Role: ${agent.role}`,
      `- Isolation Mode: ${agent.isolationMode}`,
      `- Model: ${agent.modelProfile || 'default'}`,
      `- Allowed Tools: ${(agent.allowedTools ?? []).length > 0 ? (agent.allowedTools ?? []).join(', ') : 'none'}`,
      `- May Address: ${agent.mayAddress.length > 0 ? agent.mayAddress.map((a: string) => `@${a}`).join(', ') : 'none'}`,
      '',
      `Invoke by typing: @${agent.id} <your task> or zavorth bot chat ${agent.id} <your task>`,
    ].join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[Zavorth Bot CLI] failed to create persona from intent`, error);
    const body = `Failed to create persona: ${message}`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }
}

async function handleInspect(
  gatewayClient: SurfaceAgentGatewayClient,
  rawId: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  if (!rawId) {
    const body = 'Usage: zavorth bot inspect <id>';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const agent = await gatewayClient.agents.get(rawId);
  if (!agent) {
    const body = `Persona @${rawId} not found in the roster.`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  if (flags.json) {
    const jsonStr = JSON.stringify(agent, null, 2);
    writer.line(jsonStr);
    return { ok: true, handled: true, output: [jsonStr], error: null };
  }

  const body = [
    `Persona Details: @${agent.id}`,
    '',
    `- Name: ${agent.name}`,
    `- Role: ${agent.role}`,
    `- Avatar: ${agent.avatar || 'robot'}`,
    `- Isolation Mode: ${agent.isolationMode}`,
    `- Passive Inspection: ${agent.passiveInspectionEnabled ? 'Enabled' : 'Disabled'}`,
    `- Model Profile: ${agent.modelProfile || 'default'}`,
    `- Allowed Tools: ${(agent.allowedTools ?? []).length > 0 ? (agent.allowedTools ?? []).join(', ') : 'none'}`,
    `- May Address: ${agent.mayAddress.length > 0 ? agent.mayAddress.map((a: string) => `\`@${a}\``).join(', ') : 'none'}`,
    `- Created: ${agent.createdAt}`,
    `- Updated: ${agent.updatedAt}`,
    '',
    'System Prompt Instructions:',
    '---',
    agent.systemPrompt || `You are ${agent.name}. ${agent.role || ''}`.trim(),
    '---',
  ].join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handleDelete(
  gatewayClient: SurfaceAgentGatewayClient,
  rawId: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  if (!rawId) {
    const body = 'Usage: zavorth bot delete <id>';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const deleted = await gatewayClient.agents.delete(rawId);
  if (deleted.ok) {
    if (flags.json) {
      const jsonStr = JSON.stringify({ ok: true, deleted: true, id: rawId }, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }
    const body = `Persona @${rawId} successfully deleted.`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const body = `Persona @${rawId} could not be deleted (not found or system protected).`;
  writer.error(body);
  return { ok: false, handled: true, output: [body], error: body };
}

async function handleChat(
  gatewayClient: SurfaceAgentGatewayClient,
  runner: PersonaTaskRunner,
  args: string,
  sessionId: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const tokens = String(args || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const targetId = String(tokens[0] || '').trim().toLowerCase();
  const prompt = tokens.slice(1).join(' ').trim();

  if (!targetId || !prompt) {
    const body = 'Usage: zavorth bot chat <id> <prompt>\nExample: zavorth bot chat executor write tests for auth module';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const agent = await gatewayClient.agents.get(targetId);
  if (!agent) {
    const body = `Persona @${targetId} not found.`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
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

  try {
    const result = await runner.runPersonaTask({
      persona,
      prompt,
      sessionId: sessionId || null,
    });
    if (result.ok) {
      if (flags.json) {
        const jsonStr = JSON.stringify({ ok: true, personaId: persona.id, output: result.output }, null, 2);
        writer.line(jsonStr);
        return { ok: true, handled: true, output: [jsonStr], error: null };
      }
      const body = `[Persona: @${persona.id} (${persona.role})]\n${result.output}`;
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    const body = `Persona @${persona.id} failed to dispatch: ${result.error || 'unknown error'}`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[Zavorth Bot CLI] persona task runner threw for @${persona.id}`, error);
    const body = `Persona @${persona.id} failed to dispatch: ${message}`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }
}

async function handleReview(
  peerReview: PeerReviewAdvisoryService,
  topic: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  if (!topic) {
    const body = 'Usage: zavorth bot review <topic>\nExample: zavorth bot review Migrate auth session tokens to HTTP-only cookies';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const debate = await peerReview.conductDialecticDebate(topic);
  if (flags.json) {
    const jsonStr = JSON.stringify(debate, null, 2);
    writer.line(jsonStr);
    return { ok: true, handled: true, output: [jsonStr], error: null };
  }

  const modeBadge = debate.mode === 'deterministic_framework' ? ' [deterministic framework]' : '';
  const lines = [
    `Peer Review Dialectic Deliberation: "${debate.topic}"${modeBadge}`,
    '',
    `Thesis (${debate.thesis.name}): ${debate.thesis.position}`,
    ...debate.thesis.arguments.map((a) => `  - ${a}`),
    '',
    `Antithesis (${debate.antithesis.name}): ${debate.antithesis.position}`,
    ...debate.antithesis.counterArguments.map((a) => `  - ${a}`),
    '',
    'Council Synthesis & Recommendation:',
    ...debate.synthesis.consensusPoints.map((c) => `  - ${c}`),
    '',
    `Actionable Recommendation: ${debate.synthesis.actionableRecommendation}`,
  ];
  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handlePosture(
  gatewayClient: SurfaceAgentGatewayClient,
  livingEntities: Map<string, LivingPersonaEntity>,
  subArgs: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const trimmed = subArgs.trim();
  if (!trimmed) {
    const body = 'Usage: zavorth bot posture <id> <trait> <value>\nExample: zavorth bot posture executor caution 0.9';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const parts = trimmed.split(/\s+/);
  const rawId = parts[0] || '';
  const id = rawId.replace(/^@+/, '').toLowerCase();
  const rest = parts.slice(1).join(' ').trim();

  const entity = await getOrCreateLivingEntity(id, gatewayClient, livingEntities);
  if (!entity) {
    const body = `Persona @${rawId} not found in the roster.`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  if (!rest) {
    const posture = entity.getPosture();
    if (flags.json) {
      const jsonStr = JSON.stringify({ personaId: id, posture }, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }
    const body = `Posture for @${id}: caution=${posture.caution}, directness=${posture.directness}`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const delta: Record<string, number> = {};
  if (rest.startsWith('{')) {
    try {
      const parsed = JSON.parse(rest);
      for (const [k, v] of Object.entries(parsed)) {
        const num = Number(v);
        if (!isNaN(num)) delta[k] = num;
      }
    } catch {
      const body = 'Invalid JSON posture delta.';
      writer.error(body);
      return { ok: false, handled: true, output: [body], error: body };
    }
  } else {
    const subParts = rest.split(/\s+/);
    const trait = subParts[0] || '';
    const val = subParts[1] || '';
    const num = Number(val);
    if (!trait || isNaN(num)) {
      const body = 'Usage: zavorth bot posture <id> <trait> <value>';
      writer.error(body);
      return { ok: false, handled: true, output: [body], error: body };
    }
    delta[trait] = num;
  }

  entity.updatePosture(delta);
  const updatedPosture = entity.getPosture();
  await gatewayClient.agents.update({
    agentId: id,
    posture: updatedPosture,
  });

  if (flags.json) {
    const jsonStr = JSON.stringify({ ok: true, personaId: id, posture: updatedPosture }, null, 2);
    writer.line(jsonStr);
    return { ok: true, handled: true, output: [jsonStr], error: null };
  }

  const body = `Updated posture for @${id}: caution=${updatedPosture.caution}, directness=${updatedPosture.directness}`;
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handleMemory(
  gatewayClient: SurfaceAgentGatewayClient,
  livingEntities: Map<string, LivingPersonaEntity>,
  subArgs: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const trimmed = subArgs.trim();
  if (!trimmed) {
    const body = 'Usage: zavorth bot memory <id> [clear|query <term>|<fact>]';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const parts = trimmed.split(/\s+/);
  const rawId = parts[0] || '';
  const id = rawId.replace(/^@+/, '').toLowerCase();
  const actionOrQuery = parts.slice(1).join(' ').trim();

  const entity = await getOrCreateLivingEntity(id, gatewayClient, livingEntities);
  if (!entity) {
    const body = `Persona @${rawId} not found in the roster.`;
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  if (actionOrQuery.toLowerCase() === 'clear') {
    await entity.clearMemories();
    if (flags.json) {
      const jsonStr = JSON.stringify({ ok: true, personaId: id, cleared: true }, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }
    const body = `Memories cleared for persona @${id}.`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (!actionOrQuery || actionOrQuery.toLowerCase() === 'list' || actionOrQuery.toLowerCase() === 'inspect') {
    const memories = await entity.queryMemories('', 10);
    if (flags.json) {
      const jsonStr = JSON.stringify({ ok: true, personaId: id, count: memories.length, memories }, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }
    const body = `Persona @${id} has ${memories.length} memory entries stored.`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (actionOrQuery.toLowerCase().startsWith('query ') || actionOrQuery.toLowerCase().startsWith('search ')) {
    const searchTerm = actionOrQuery.replace(/^(?:query|search)\s+/i, '').trim();
    const memories = await entity.queryMemories(searchTerm, 10);
    if (flags.json) {
      const jsonStr = JSON.stringify({ ok: true, personaId: id, count: memories.length, memories }, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }
    const body = `Persona @${id} retrieved ${memories.length} relevant memory item(s).`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  await entity.storeMemory(actionOrQuery);
  const memories = await entity.queryMemories(actionOrQuery, 10);
  if (flags.json) {
    const jsonStr = JSON.stringify({ ok: true, personaId: id, stored: true, count: memories.length }, null, 2);
    writer.line(jsonStr);
    return { ok: true, handled: true, output: [jsonStr], error: null };
  }
  const body = `Stored memory for persona @${id}. Total entries: ${memories.length}.`;
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handlePipeline(
  gatewayClient: SurfaceAgentGatewayClient,
  pipelineExecutor: PersonaPipelineExecutor,
  subArgs: string,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const trimmed = subArgs.trim();
  if (!trimmed) {
    const body = 'Usage: zavorth bot pipeline <bot1> -> <bot2>\nExample: zavorth bot pipeline @researcher gather facts -> @executor implement';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  const agents = await gatewayClient.agents.list();
  const validPersonaIds = new Set<string>();
  for (const p of agents) {
    validPersonaIds.add(p.id.toLowerCase());
  }

  const parsedStages = parsePipelineChainWithPrompts(trimmed, validPersonaIds);
  const rawChain = parsedStages ? parsedStages.map((s) => s.personaId) : parsePipelineCommand(trimmed);

  if (!rawChain || rawChain.length < 2) {
    const body = 'Invalid pipeline chain syntax. Must specify at least two personas connected with ->';
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: body };
  }

  for (const segment of rawChain) {
    if (!validPersonaIds.has(segment.toLowerCase())) {
      const body = `Persona @${segment} in pipeline chain was not found.`;
      writer.error(body);
      return { ok: false, handled: true, output: [body], error: body };
    }
  }

  const formattedChain = rawChain.map((id) => `@${id}`).join(' -> ');
  writer.line(`Pipeline started: ${formattedChain}`);

  const pipelineInput =
    parsedStages && parsedStages.some((s) => Boolean(s.stagePrompt))
      ? { chain: parsedStages }
      : { chain: rawChain, initialPrompt: 'Execute pipeline sequence' };

  const result = await pipelineExecutor.executePipeline(pipelineInput);

  if (flags.json) {
    const jsonStr = JSON.stringify(result, null, 2);
    writer.line(jsonStr);
    return { ok: result.ok, handled: true, output: [jsonStr], error: result.error ?? null };
  }

  if (result.ok) {
    const body = `Pipeline Completed (${formattedChain})\n\n${result.finalOutput}`;
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const body = `Pipeline Failed (${formattedChain}): ${result.error || 'Execution failed'}`;
  writer.error(body);
  return { ok: false, handled: true, output: [body], error: body };
}

function printUsage(writer: CliWriter): CliExecutionResult {
  const body = [
    'Zavorth Bot Command Reference',
    '',
    '  zavorth bot list                           List all registered personas in the roster',
    '  zavorth bot create <intent>                Synthesize and register a new persona from natural language',
    '  zavorth bot inspect <id>                   View detailed configuration and system prompt of a persona',
    '  zavorth bot delete <id>                    Remove a persona from the roster',
    '  zavorth bot chat <id> <prompt>             Dispatch a prompt directly to a specialized persona',
    '  zavorth bot review <topic>                 Trigger a dialectic multi-persona peer review deliberation',
    '  zavorth bot posture <id> <trait> <val>     Adjust behavioral posture traits for a persona',
    '  zavorth bot memory <id> [query|clear]      Inspect, add to, or purge persona memory graph',
    '  zavorth bot pipeline <bot1> -> <bot2>      Chain multiple autonomous personas into a sequential pipeline',
  ].join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}
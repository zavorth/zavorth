import type { PersonaService } from '../../../application/personas/PersonaService.js';
import type { ForgeService } from '../../../application/personas/ForgeService.js';
import { TheaService } from '../../../application/personas/TheaService.js';
import { SwarmPersonaAdapter } from '../../../application/personas/SwarmPersonaAdapter.js';
import { ForgeService as ForgeServiceCtor } from '../../../application/personas/ForgeService.js';
import { DynamicPersonaCompilerService } from '../../execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import { RealPersonaSynthesisLlmClient } from '../../../infrastructure/personas/PersonaSynthesisLlmClient.js';
import {
  BringIntoBeingSchema,
  CircleChooseSeatSchema,
  CircleCreateSchema,
  CircleDeliberateSchema,
  CirclePostSchema,
  CircleRenameSchema,
  CircleTargetSchema,
  ForgeProposeSchema,
  HabitPlaceSchema,
  HabitTargetSchema,
  PersonaHomeSchemaRpc,
  PersonaIdParamSchema,
  PersonaImportSchema,
  PersonaInvokeSchema,
  PersonaSetFaceSchema,
  RevisePersonaSchema,
  SwarmWorkerSchema,
  TheaDelegateSchema,
} from '../../personas/rpcSchemas.js';

export interface PersonasDispatchDeps {
  readonly personas?: PersonaService | null;
  readonly forge?: ForgeService | null;
}

export const PERSONA_RPC_METHODS = [
  'personas.list',
  'personas.describe',
  'personas.bringIntoBeing',
  'personas.revise',
  'personas.dismiss',
  'personas.roster',
  'personas.home',
  'personas.invoke',
  'personas.setFace',
  'habits.list',
  'habits.place',
  'habits.pause',
  'habits.dismiss',
  'circles.list',
  'circles.create',
  'circles.rename',
  'circles.dismiss',
  'circles.post',
  'circles.chooseSeat',
  'circles.deliberate',
  'personas.forge',
  'personas.export',
  'personas.import',
  'personas.theaRoster',
  'personas.theaDelegate',
  'personas.swarmWorker',
  'circles.pause',
  'circles.resume',
  'attention.snapshot',
] as const;

export function isPersonasMethod(method: string): method is (typeof PERSONA_RPC_METHODS)[number] {
  return (PERSONA_RPC_METHODS as readonly string[]).includes(method);
}

export async function handlePersonasMethod(
  method: string,
  params: Record<string, unknown>,
  deps: PersonasDispatchDeps,
): Promise<Record<string, unknown>> {
  const personas = deps.personas ?? null;
  if (!personas) return { success: false, code: 'personas_unavailable', error: 'Personas service is not initialized.' };
  try {
    const forge = deps.forge ?? (method === 'personas.forge' || method === 'personas.export' || method === 'personas.import'
      ? new ForgeServiceCtor({ personas, compiler: new DynamicPersonaCompilerService(new RealPersonaSynthesisLlmClient()) })
      : null);
    return await routePersonasMethod(method, params, personas, forge);
  } catch (error: unknown) {
    return errorResult(error);
  }
}

async function routePersonasMethod(
  method: string,
  params: Record<string, unknown>,
  personas: PersonaService,
  forge: ForgeService | null,
): Promise<Record<string, unknown>> {
  if (method === 'personas.list') {
    const list = await personas.listPersonas();
    return { success: true, personas: list, count: list.length };
  }
  if (method === 'personas.describe') {
    const parsed = PersonaIdParamSchema.parse(params);
    return { success: true, persona: await personas.describe(parsed.personaId) };
  }
  if (method === 'personas.bringIntoBeing') {
    const parsed = BringIntoBeingSchema.parse(params);
    return { success: true, persona: await personas.bringIntoBeing(normalizeCreate(parsed.persona)) };
  }
  if (method === 'personas.revise') {
    const parsed = RevisePersonaSchema.parse(params);
    return { success: true, persona: await personas.revise(parsed.personaId, normalizePatch(parsed.patch)) };
  }
  if (method === 'personas.dismiss') {
    const parsed = PersonaIdParamSchema.parse(params);
    await personas.dismiss(parsed.personaId);
    return { success: true, personaId: parsed.personaId };
  }
  if (method === 'personas.roster') {
    const roster = await personas.roster();
    return { success: true, roster, count: roster.length };
  }
  if (method === 'personas.home') {
    const parsed = PersonaHomeSchemaRpc.parse(params);
    if (parsed.conversationId) {
      const home = await personas.setHome(parsed.personaId, parsed.conversationId);
      return { success: true, home };
    }
    return { success: true, home: await personas.getHome(parsed.personaId) };
  }
  if (method === 'personas.invoke') {
    const parsed = PersonaInvokeSchema.parse(params);
    return { success: true, ...(await personas.invokePersona(parsed.personaId, parsed.prompt, parsed.conversationId ?? null)) };
  }
  if (method === 'personas.setFace') {
    const parsed = PersonaSetFaceSchema.parse(params);
    return { success: true, persona: await personas.setFace(parsed.personaId, parsed.face) };
  }
  if (method === 'habits.list') {
    const includeDisabled = params.includeDisabled === true;
    const habits = await personas.listHabits(includeDisabled);
    return { success: true, habits, count: habits.length };
  }
  if (method === 'habits.place') {
    const parsed = HabitPlaceSchema.parse(params);
    const habit = await personas.placeHabitFromInput(parsed.personaId, parsed.habit);
    return { success: true, habit };
  }
  if (method === 'habits.pause') {
    const parsed = HabitTargetSchema.parse(params);
    return { success: true, habit: await personas.pauseHabit(parsed.personaId, parsed.habitId) };
  }
  if (method === 'habits.dismiss') {
    const parsed = HabitTargetSchema.parse(params);
    await personas.dismissHabit(parsed.personaId, parsed.habitId);
    return { success: true, personaId: parsed.personaId, habitId: parsed.habitId };
  }
  if (method === 'circles.list') {
    const circles = await personas.listCircles();
    return { success: true, circles, count: circles.length };
  }
  if (method === 'circles.create') {
    const parsed = CircleCreateSchema.parse(params);
    return { success: true, circle: await personas.createCircle(parsed.circle) };
  }
  if (method === 'circles.rename') {
    const parsed = CircleRenameSchema.parse(params);
    return { success: true, circle: await personas.renameCircle(parsed.circleId, parsed.displayName) };
  }
  if (method === 'circles.dismiss') {
    const parsed = CircleTargetSchema.parse(params);
    await personas.dismissCircle(parsed.circleId);
    return { success: true, circleId: parsed.circleId };
  }
  if (method === 'circles.post') {
    const parsed = CirclePostSchema.parse(params);
    return { success: true, circle: await personas.postToCircle(parsed.circleId, { authorPersonaId: parsed.authorPersonaId, body: parsed.body, turnId: parsed.turnId }) };
  }
  if (method === 'circles.chooseSeat') {
    const parsed = CircleChooseSeatSchema.parse(params);
    return { success: true, circle: await personas.chooseSeats(parsed.circleId, parsed.seatPersonaIds) };
  }
  if (method === 'circles.deliberate') {
    const parsed = CircleDeliberateSchema.parse(params);
    return { success: true, ...(await personas.deliberateCircle(parsed.circleId, { topic: parsed.topic })) };
  }
  if (method === 'circles.pause') {
    const parsed = CircleTargetSchema.parse(params);
    return { success: true, circle: await personas.pauseCircle(parsed.circleId) };
  }
  if (method === 'circles.resume') {
    const parsed = CircleTargetSchema.parse(params);
    return { success: true, circle: await personas.resumeCircle(parsed.circleId) };
  }
  if (method === 'attention.snapshot') {
    return { success: true, ...(await personas.attentionSnapshot()) };
  }
  if (method === 'personas.forge') {
    if (!forge) return { success: false, code: 'forge_unavailable', error: 'Forge service is not initialized.' };
    const parsed = ForgeProposeSchema.parse(params);
    return { success: true, proposal: await forge.propose({ intent: parsed.intent, forkFromId: parsed.forkFromId }) };
  }
  if (method === 'personas.export') {
    if (!forge) return { success: false, code: 'forge_unavailable', error: 'Forge service is not initialized.' };
    const parsed = PersonaIdParamSchema.parse(params);
    return { success: true, ...(await forge.exportPersona(parsed.personaId)) };
  }
  if (method === 'personas.import') {
    if (!forge) return { success: false, code: 'forge_unavailable', error: 'Forge service is not initialized.' };
    const parsed = PersonaImportSchema.parse(params);
    return { success: true, persona: await forge.importPersona(parsed.json, parsed.id ? { id: parsed.id } : undefined) };
  }
  if (method === 'personas.theaRoster') {
    const thea = new TheaService({ personas });
    return { success: true, context: await thea.rosterContext() };
  }
  if (method === 'personas.theaDelegate') {
    const thea = new TheaService({ personas });
    const parsed = TheaDelegateSchema.parse(params);
    return { success: true, ...(await thea.delegate(parsed.personaId, parsed.prompt, parsed.conversationId ?? null)) };
  }
  if (method === 'personas.swarmWorker') {
    const adapter = new SwarmPersonaAdapter({ personas });
    const parsed = SwarmWorkerSchema.parse(params);
    return { success: true, ...(await adapter.invokeWorker(parsed.personaId, parsed.prompt, parsed.conversationId ?? null)) };
  }
  return { success: false, code: 'unknown_method', error: `Unknown personas method: ${method}` };
}

function normalizeCreate(persona: {
  id: string;
  displayName: string;
  vocation: string;
  summary?: string | null;
  systemPrompt: string;
  modelPreference?: string | null;
  allowedTools?: string[] | null;
  allowedDomains?: string[] | null;
  isolationMode: string;
  posture?: Record<string, number>;
}): Parameters<PersonaService['bringIntoBeing']>[0] {
  return {
    id: persona.id,
    displayName: persona.displayName,
    vocation: persona.vocation,
    summary: persona.summary ?? null,
    systemPrompt: persona.systemPrompt,
    modelPreference: persona.modelPreference ?? null,
    allowedTools: persona.allowedTools ?? null,
    allowedDomains: persona.allowedDomains ?? null,
    isolationMode: toIsolation(persona.isolationMode),
    posture: persona.posture ? { ...persona.posture } : undefined,
  };
}

function normalizePatch(patch: {
  displayName?: string;
  vocation?: string;
  summary?: string | null;
  systemPrompt?: string;
  modelPreference?: string | null;
  allowedTools?: string[] | null;
  allowedDomains?: string[] | null;
  isolationMode?: string;
  posture?: Record<string, number>;
  presentation?: { collectionId?: string | null; collectionName?: string | null; shelved?: boolean; pinned?: boolean };
}): Parameters<PersonaService['revise']>[1] {
  return {
    displayName: patch.displayName,
    vocation: patch.vocation,
    summary: patch.summary,
    systemPrompt: patch.systemPrompt,
    modelPreference: patch.modelPreference,
    allowedTools: patch.allowedTools,
    allowedDomains: patch.allowedDomains,
    isolationMode: patch.isolationMode ? toIsolation(patch.isolationMode) : undefined,
    posture: patch.posture,
    presentation: patch.presentation
      ? {
          collectionId: patch.presentation.collectionId ?? null,
          collectionName: patch.presentation.collectionName ?? null,
          shelved: patch.presentation.shelved ?? false,
          pinned: patch.presentation.pinned ?? false,
        }
      : undefined,
  };
}

function toIsolation(value: string): Parameters<PersonaService['bringIntoBeing']>[0]['isolationMode'] {
  return value as 'direct';
}

function errorResult(error: unknown): Record<string, unknown> {
  const code = (error as { code?: string }).code ?? 'request_failed';
  const message = error instanceof Error ? error.message : String(error);
  return { success: false, code, error: message };
}

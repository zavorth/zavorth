import type { Persona as LegacyPersona, CreatePersonaInput as LegacyCreateInput } from '../../domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { Persona as CanonicalPersona, CreatePersonaInput as CanonicalCreateInput } from '../../domain/personas/Persona.js';
import type { PersonaHabit } from '../../domain/personas/PersonaHabit.js';
import type { CanonicalIsolationMode } from '../../domain/personas/IsolationMode.js';

const CANONICAL_TO_LEGACY: Readonly<Record<CanonicalIsolationMode, LegacyPersona['isolationMode']>> = {
  direct: 'direct',
  'temp-worktree': 'temp-worktree',
  docker: 'docker',
  wsl: 'wsl',
  desktop: 'direct',
  microvm: 'external-sandbox',
  wasm: 'external-sandbox',
  'external-sandbox': 'external-sandbox',
};

export function canonicalToLegacyIsolationMode(mode: CanonicalIsolationMode): LegacyPersona['isolationMode'] {
  return CANONICAL_TO_LEGACY[mode];
}

export function toLegacyPersona(persona: CanonicalPersona): LegacyPersona {
  return {
    id: persona.id,
    name: persona.displayName,
    role: persona.vocation,
    avatar: persona.face.archetype,
    systemPrompt: persona.systemPrompt,
    modelPreference: persona.modelPreference,
    allowedTools: persona.allowedTools ? [...persona.allowedTools] : null,
    allowedDomains: persona.allowedDomains ? [...persona.allowedDomains] : null,
    isolationMode: canonicalToLegacyIsolationMode(persona.isolationMode),
    passiveInspectionEnabled: false,
    scheduleRoutines: persona.habits.map((habit) => ({
      id: habit.id,
      name: habit.name,
      cronExpression: habit.scheduleExpression,
      taskPrompt: habit.taskPrompt,
      targetChannel: habit.targetChannel,
      enabled: habit.enabled,
      lastRunAt: habit.lastRunAt,
    })),
    posture: { ...persona.posture },
    metadata: {},
    createdAt: persona.createdAt,
    updatedAt: persona.updatedAt,
  };
}

export function legacyCreateToCanonical(input: LegacyCreateInput): CanonicalCreateInput {
  return {
    id: input.id,
    displayName: input.name,
    vocation: input.role,
    summary: null,
    systemPrompt: input.systemPrompt,
    modelPreference: input.modelPreference ?? null,
    allowedTools: input.allowedTools ? [...input.allowedTools] : null,
    allowedDomains: input.allowedDomains ? [...input.allowedDomains] : null,
    isolationMode: toCanonical(input.isolationMode ?? 'direct'),
    posture: input.posture ? { ...input.posture } : undefined,
  };
}

function toCanonical(mode: string): CanonicalIsolationMode {
  if (mode === 'sandbox') return 'temp-worktree';
  switch (mode) {
    case 'direct':
    case 'temp-worktree':
    case 'docker':
    case 'wsl':
    case 'external-sandbox':
      return mode;
    default:
      throw new Error(`Unknown legacy isolation mode: ${mode}`);
  }
}

export function habitsFromLegacy(habits: ReadonlyArray<{ id: string; name: string; cronExpression: string; taskPrompt: string; targetChannel?: string | null; enabled: boolean; lastRunAt?: string | null }>): PersonaHabit[] {
  return habits.map((habit) => ({
    id: habit.id,
    name: habit.name,
    scheduleExpression: habit.cronExpression,
    taskPrompt: habit.taskPrompt,
    targetChannel: habit.targetChannel ?? null,
    enabled: habit.enabled,
    lastRunAt: habit.lastRunAt ?? null,
  }));
}

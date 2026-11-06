import { z } from 'zod';
import { toCanonicalIsolationMode } from './IsolationMode.js';
import type { Persona } from './Persona.js';
import type { PersonaHabit } from './PersonaHabit.js';
import { deriveFace } from './PersonaFace.js';

type PersonaHabitForMigration = PersonaHabit;

export const PersonaIdSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);

export const IsolationModeSchema = z.string().transform((value) => toCanonicalIsolationMode(value));

export const PersonaFaceSchema = z.object({
  seed: z.string().min(1),
  archetype: z.enum(['orb', 'leaf', 'cube', 'bud', 'puff', 'sun']),
  palette: z.string().min(1),
  locked: z.boolean(),
});

export const PersonaHabitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  scheduleExpression: z.string().min(1),
  taskPrompt: z.string().min(1),
  targetChannel: z.string().nullable().optional(),
  enabled: z.boolean(),
  lastRunAt: z.string().nullable().optional(),
});

export const PersonaHomeSchema = z.object({
  personaId: z.string().min(1),
  conversationId: z.string().min(1),
});

export const PresentationHintsSchema = z.object({
  collectionId: z.string().nullable().optional(),
  collectionName: z.string().nullable().optional(),
  shelved: z.boolean(),
  pinned: z.boolean(),
});

export const PersonaV2Schema = z.object({
  version: z.literal(2),
  id: PersonaIdSchema,
  displayName: z.string().min(1).max(80),
  vocation: z.string().min(1).max(160),
  summary: z.string().nullable().optional(),
  systemPrompt: z.string().min(1),
  modelPreference: z.string().nullable().optional(),
  allowedTools: z.array(z.string()).nullable().optional(),
  allowedDomains: z.array(z.string()).nullable().optional(),
  isolationMode: IsolationModeSchema,
  posture: z.record(z.string(), z.number().min(0).max(1)).optional(),
  face: PersonaFaceSchema.optional(),
  home: PersonaHomeSchema.nullable().optional(),
  habits: z.array(PersonaHabitSchema).optional(),
  presentation: PresentationHintsSchema.optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type PersonaV2Record = z.infer<typeof PersonaV2Schema>;

export interface LegacyPersonaV1 {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly avatar: string;
  readonly systemPrompt: string;
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[] | null;
  readonly allowedDomains?: readonly string[] | null;
  readonly isolationMode: string;
  readonly passiveInspectionEnabled?: boolean;
  readonly scheduleRoutines?: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly cronExpression: string;
    readonly taskPrompt: string;
    readonly targetChannel?: string | null;
    readonly enabled: boolean;
    readonly lastRunAt?: string | null;
  }>;
  readonly posture?: Readonly<Record<string, number>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function migrateLegacyPersonaToV2(legacy: LegacyPersonaV1): PersonaV2Record {
  const habits = (legacy.scheduleRoutines ?? []).map((routine): PersonaHabitForMigration => ({
    id: routine.id,
    name: routine.name,
    scheduleExpression: routine.cronExpression,
    taskPrompt: routine.taskPrompt,
    targetChannel: routine.targetChannel ?? null,
    enabled: routine.enabled,
    lastRunAt: routine.lastRunAt ?? null,
  }));
  const face = deriveFace(legacy.id);
  const presentation = { collectionId: null as string | null, collectionName: null as string | null, shelved: false, pinned: false };
  const parsed = PersonaV2Schema.parse({
    version: 2,
    id: legacy.id,
    displayName: legacy.name,
    vocation: legacy.role,
    summary: null,
    systemPrompt: legacy.systemPrompt,
    modelPreference: legacy.modelPreference ?? null,
    allowedTools: legacy.allowedTools ? [...legacy.allowedTools] : null,
    allowedDomains: legacy.allowedDomains ? [...legacy.allowedDomains] : null,
    isolationMode: legacy.isolationMode,
    posture: legacy.posture ? { ...legacy.posture } : {},
    face: { seed: face.seed, archetype: face.archetype, palette: face.palette, locked: face.locked },
    home: null,
    habits,
    presentation,
    createdAt: legacy.createdAt,
    updatedAt: legacy.updatedAt,
  });
  return parsed;
}

export function toDomainPersona(record: PersonaV2Record): Persona {
  const habits = (record.habits ?? []).map((habit): PersonaHabit => ({
    id: habit.id,
    name: habit.name,
    scheduleExpression: habit.scheduleExpression,
    taskPrompt: habit.taskPrompt,
    targetChannel: habit.targetChannel ?? null,
    enabled: habit.enabled,
    lastRunAt: habit.lastRunAt ?? null,
  }));
  const presentation = {
    collectionId: record.presentation?.collectionId ?? null,
    collectionName: record.presentation?.collectionName ?? null,
    shelved: record.presentation?.shelved ?? false,
    pinned: record.presentation?.pinned ?? false,
  };
  return {
    id: record.id,
    displayName: record.displayName,
    vocation: record.vocation,
    summary: record.summary ?? null,
    systemPrompt: record.systemPrompt,
    modelPreference: record.modelPreference ?? null,
    allowedTools: record.allowedTools ? [...record.allowedTools] : null,
    allowedDomains: record.allowedDomains ? [...record.allowedDomains] : null,
    isolationMode: record.isolationMode,
    posture: { ...(record.posture ?? {}) },
    face: record.face ?? deriveFace(record.id),
    home: record.home ?? null,
    habits,
    presentation,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

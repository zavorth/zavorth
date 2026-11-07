import { z } from 'zod';
import { PersonaIdSchema } from './schemas.js';

export const PersonaIdParamSchema = z.object({ personaId: PersonaIdSchema });

export const BringIntoBeingSchema = z.object({
  persona: z.object({
    id: PersonaIdSchema,
    displayName: z.string().min(1).max(80),
    vocation: z.string().min(1).max(160),
    summary: z.string().nullable().optional(),
    systemPrompt: z.string().min(1),
    modelPreference: z.string().nullable().optional(),
    allowedTools: z.array(z.string()).nullable().optional(),
    allowedDomains: z.array(z.string()).nullable().optional(),
    isolationMode: z.string().min(1),
    posture: z.record(z.string(), z.number().min(0).max(1)).optional(),
  }),
});

export const RevisePersonaSchema = z.object({
  personaId: PersonaIdSchema,
  patch: z.object({
    displayName: z.string().min(1).max(80).optional(),
    vocation: z.string().min(1).max(160).optional(),
    summary: z.string().nullable().optional(),
    systemPrompt: z.string().min(1).optional(),
    modelPreference: z.string().nullable().optional(),
    allowedTools: z.array(z.string()).nullable().optional(),
    allowedDomains: z.array(z.string()).nullable().optional(),
    isolationMode: z.string().min(1).optional(),
    posture: z.record(z.string(), z.number().min(0).max(1)).optional(),
    presentation: z.object({
      collectionId: z.string().nullable().optional(),
      collectionName: z.string().nullable().optional(),
      shelved: z.boolean().optional(),
      pinned: z.boolean().optional(),
    }).optional(),
  }),
});

export const PersonaHomeSchemaRpc = z.object({
  personaId: PersonaIdSchema,
  conversationId: z.string().min(1).optional(),
});

export const PersonaInvokeSchema = z.object({
  personaId: PersonaIdSchema,
  prompt: z.string().min(1),
  conversationId: z.string().nullable().optional(),
});

export const PersonaSetFaceSchema = z.object({
  personaId: PersonaIdSchema,
  face: z.object({
    seed: z.string().min(1),
    archetype: z.enum(['orb', 'leaf', 'cube', 'bud', 'puff', 'sun']),
    palette: z.string().min(1),
    locked: z.boolean(),
  }),
});

export const HabitPlaceSchema = z.object({
  personaId: PersonaIdSchema,
  habit: z.object({
    id: PersonaIdSchema,
    name: z.string().min(1),
    scheduleExpression: z.string().min(1),
    taskPrompt: z.string().min(1),
    targetChannel: z.string().nullable().optional(),
  }),
});

export const HabitTargetSchema = z.object({
  personaId: PersonaIdSchema,
  habitId: PersonaIdSchema,
});

export const CircleCreateSchema = z.object({
  circle: z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
    displayName: z.string().min(1),
    seatPersonaIds: z.array(PersonaIdSchema).min(2).max(6),
  }),
});

export const CircleTargetSchema = z.object({ circleId: z.string().min(1) });

export const CircleRenameSchema = z.object({
  circleId: z.string().min(1),
  displayName: z.string().min(1),
});

export const CirclePostSchema = z.object({
  circleId: z.string().min(1),
  authorPersonaId: PersonaIdSchema,
  body: z.string().min(1).max(8000),
  turnId: z.string().min(1).optional(),
});

export const CircleChooseSeatSchema = z.object({
  circleId: z.string().min(1),
  seatPersonaIds: z.array(PersonaIdSchema).min(2).max(6),
});

export const CircleDeliberateSchema = z.object({
  circleId: z.string().min(1),
  topic: z.string().min(1).max(8000),
});

export const ForgeProposeSchema = z.object({
  intent: z.string().min(1).max(8000),
  forkFromId: PersonaIdSchema.nullable().optional(),
});

export const PersonaImportSchema = z.object({
  json: z.string().min(1).max(200000),
  id: PersonaIdSchema.optional(),
});

export const TheaDelegateSchema = z.object({
  personaId: PersonaIdSchema,
  prompt: z.string().min(1).max(8000),
  conversationId: z.string().nullable().optional(),
});

export const SwarmWorkerSchema = z.object({
  personaId: PersonaIdSchema,
  prompt: z.string().min(1).max(8000),
  conversationId: z.string().nullable().optional(),
});

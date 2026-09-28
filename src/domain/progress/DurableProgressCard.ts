/**
 * Durable progress card (Fase 11.5).
 *
 * The durable progress card mirrors a background task or subagent so the
 * operator sees live progress on any surface. The card is persisted in
 * SQLite before it is broadcast: a page reload, tab close, or device
 * switch rehydrates the exact state — plan, completed steps, and touched
 * files — from the store, never from memory.
 */

import { z } from 'zod';

export const PROGRESS_CARD_STATUS_VALUES = [
  'running',
  'waiting_approval',
  'completed',
  'failed',
  'cancelled',
] as const;

export const ProgressCardStatusZod = z.enum(PROGRESS_CARD_STATUS_VALUES);

export const ProgressStepZod = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  done: z.boolean(),
  detail: z.string().optional(),
});

export const DurableProgressCardZod = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  title: z.string().min(1),
  status: ProgressCardStatusZod,
  currentStepId: z.string().optional(),
  plan: z.array(ProgressStepZod),
  touchedFiles: z.array(z.string()),
  executor: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const PROGRESS_CARD_EVENT_TYPES = [
  'created',
  'updated',
  'completed',
  'failed',
] as const;

export const ProgressCardEventZod = z.object({
  type: z.enum(PROGRESS_CARD_EVENT_TYPES),
  card: DurableProgressCardZod,
  emittedAt: z.string().min(1),
});

export type ProgressCardStatus = z.infer<typeof ProgressCardStatusZod>;
export type ProgressStep = z.infer<typeof ProgressStepZod>;
export type DurableProgressCard = z.infer<typeof DurableProgressCardZod>;
export type ProgressCardEvent = z.infer<typeof ProgressCardEventZod>;
export type ProgressCardEventType = ProgressCardEvent['type'];

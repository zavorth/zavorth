/**
 * SurfaceBoardBlock schema — runtime validation for the board block kind.
 *
 * Validates the shape of a SurfaceBlock with kind 'board' at boundaries
 * (tool results, channel inbound, persistence) so a malformed payload is
 * rejected before it reaches any renderer. Data-only and language-agnostic:
 * all human-readable text is opaque to the schema.
 */

import { z } from 'zod';

export const boardCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  labels: z.array(z.string()).optional(),
  assignee: z.string().nullable().optional(),
  order: z.number().optional(),
});

export const boardColumnSchema = z.object({
  id: z.string().optional(),
  label: z.string().min(1),
  cards: z.array(boardCardSchema),
});

export const surfaceBoardBlockSchema = z.object({
  kind: z.literal('board'),
  id: z.string().optional(),
  title: z.string().nullable().optional(),
  columns: z.array(boardColumnSchema).min(1),
  tone: z.enum(['neutral', 'info', 'success', 'warning', 'danger']).optional(),
});

export type ValidatedBoardCard = z.infer<typeof boardCardSchema>;
export type ValidatedBoardColumn = z.infer<typeof boardColumnSchema>;
export type ValidatedSurfaceBoardBlock = z.infer<typeof surfaceBoardBlockSchema>;

/**
 * CanvasNodeSchemas — canonical Zod schemas for the Z-Canvas document plane
 * (Marco G1): the supported node families are container, card, metric, flow
 * and ticker. Containers nest children recursively; every node carries a
 * unique id. These schemas are the single validation truth for generated
 * canvas payloads — providers are untrusted and must pass through them.
 */

import { z } from 'zod';

/** The supported canvas node families (Marco G1). */
export const CANVAS_NODE_TYPES = ['container', 'card', 'metric', 'flow', 'ticker'] as const;

export type CanvasNodeType = (typeof CANVAS_NODE_TYPES)[number];

export const canvasNodeIdSchema = z
  .string()
  .min(1)
  .max(128)
  .describe('Unique node identifier within the canvas document.');

const cardNodeSchema = z.object({
  id: canvasNodeIdSchema,
  type: z.literal('card'),
  title: z.string().max(200).describe('Card headline.'),
  body: z.string().max(4000).describe('Card body text.'),
});

const metricNodeSchema = z.object({
  id: canvasNodeIdSchema,
  type: z.literal('metric'),
  label: z.string().max(200).describe('Metric label.'),
  value: z.union([z.string().max(64), z.number()]).describe('Current metric value.'),
  unit: z.string().max(32).optional().describe('Optional unit suffix (e.g. %, ms, req/s).'),
  trend: z.enum(['up', 'down', 'flat']).optional().describe('Optional trend direction.'),
  delta: z.string().max(64).optional().describe('Optional human-readable delta (e.g. +12% vs last week).'),
});

const flowStepSchema = z.object({
  label: z.string().max(200).describe('Step label.'),
  status: z.enum(['pending', 'active', 'done', 'failed']).optional().describe('Optional step status.'),
});

const flowNodeSchema = z.object({
  id: canvasNodeIdSchema,
  type: z.literal('flow'),
  title: z.string().max(200).describe('Flow headline.'),
  steps: z
    .array(flowStepSchema)
    .max(32)
    .describe('Ordered flow steps.'),
});

const tickerItemSchema = z.object({
  label: z.string().max(200).describe('Ticker item label.'),
  value: z.string().max(64).describe('Ticker item value.'),
});

const tickerNodeSchema = z.object({
  id: canvasNodeIdSchema,
  type: z.literal('ticker'),
  items: z.array(tickerItemSchema).max(64).describe('Rotating ticker items.'),
});

/**
 * Container base (id/type/title/layout) WITHOUT children — exported for the
 * G4 partial-salvage walk, which validates the container shell first and
 * salvages children individually.
 */
export const containerBaseSchema = z.object({
  id: canvasNodeIdSchema,
  type: z.literal('container'),
  title: z.string().max(200).optional().describe('Optional container heading.'),
  layout: z
    .enum(['grid', 'stack', 'columns'])
    .default('stack')
    .describe('Child layout strategy.'),
});

/** Recursive node shape: containers hold children of any supported family. */
export type CanvasContainerNode = z.infer<typeof containerBaseSchema> & {
  children: CanvasNode[];
};

export type CanvasCardNode = z.infer<typeof cardNodeSchema>;
export type CanvasMetricNode = z.infer<typeof metricNodeSchema>;
export type CanvasFlowNode = z.infer<typeof flowNodeSchema>;
export type CanvasTickerNode = z.infer<typeof tickerNodeSchema>;

export type CanvasNode =
  | CanvasContainerNode
  | CanvasCardNode
  | CanvasMetricNode
  | CanvasFlowNode
  | CanvasTickerNode;

/**
 * Recursive discriminated union. The explicit ZodType annotation breaks the
 * recursive inference cycle; z.lazy defers the children resolution.
 */
export const canvasNodeSchema: z.ZodType<CanvasNode> = z.lazy(() =>
  z.discriminatedUnion('type', [
    containerBaseSchema.extend({ children: z.array(canvasNodeSchema).max(64) }),
    cardNodeSchema,
    metricNodeSchema,
    flowNodeSchema,
    tickerNodeSchema,
  ]),
) as z.ZodType<CanvasNode>;

export const canvasDocumentSchema = z.object({
  schemaVersion: z
    .literal('1.0.0')
    .default('1.0.0')
    .describe('Canvas document contract version (G4; providers may omit it — the default applies).'),
  canvasId: canvasNodeIdSchema.describe('Stable canvas document identifier.'),
  title: z.string().min(1).max(200).describe('Canvas document title.'),
  nodes: z.array(canvasNodeSchema).max(128).describe('Root-level canvas nodes.'),
});

export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;

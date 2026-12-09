import { z } from 'zod';

export const WIDGET_SPEC_KINDS = [
  'kpi',
  'stats',
  'goal',
  'bars',
  'rank',
  'line',
  'days',
  'status',
  'funnel',
  'share',
  'list',
  'text',
] as const;

export type WidgetSpecKind = (typeof WIDGET_SPEC_KINDS)[number];

export const MAX_WIDGET_POINTS = 24;
export const MAX_WIDGET_ROWS = 8;
export const MAX_WIDGET_TITLE_CHARS = 36;
export const MAX_WIDGET_NOTE_CHARS = 96;

export const WidgetDatumSchema = z.object({
  label: z.string().min(1).max(32),
  value: z.number(),
  formatted: z.string().max(24).optional(),
  status: z.enum(['ok', 'warn', 'error', 'neutral']).optional(),
});

export const WidgetProvenanceSourceSchema = z.object({
  label: z.string().min(1).max(64),
  url: z.string().url().optional(),
});

export const WidgetProvenanceSchema = z.object({
  basis: z.enum(['read', 'given', 'own-knowledge']),
  sources: z.array(WidgetProvenanceSourceSchema).max(8).optional(),
  asOf: z.string().max(48).optional(),
});

export const WidgetSpecSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(WIDGET_SPEC_KINDS),
  title: z.string().min(1).max(MAX_WIDGET_TITLE_CHARS),
  value: z.string().max(32).optional(),
  delta: z.string().max(24).optional(),
  target: z.number().optional(),
  current: z.number().optional(),
  note: z.string().max(MAX_WIDGET_NOTE_CHARS).optional(),
  body: z.string().max(320).optional(),
  data: z.array(WidgetDatumSchema).max(MAX_WIDGET_POINTS).optional(),
  provenance: WidgetProvenanceSchema.optional(),
  refreshCron: z.string().max(64).optional(),
  updatedAt: z.number().optional(),
});

export type WidgetDatum = z.infer<typeof WidgetDatumSchema>;
export type WidgetProvenance = z.infer<typeof WidgetProvenanceSchema>;
export type WidgetSpec = z.infer<typeof WidgetSpecSchema>;

export function validateWidgetSpec(raw: unknown):
  | { readonly ok: true; readonly spec: WidgetSpec }
  | { readonly ok: false; readonly error: string } {
  const parsed = WidgetSpecSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }
  const spec = parsed.data;
  if ((spec.kind === 'list' || spec.kind === 'rank' || spec.kind === 'status') && (spec.data?.length ?? 0) > MAX_WIDGET_ROWS) {
    return {
      ok: true,
      spec: { ...spec, data: spec.data?.slice(0, MAX_WIDGET_ROWS) },
    };
  }
  return { ok: true, spec };
}

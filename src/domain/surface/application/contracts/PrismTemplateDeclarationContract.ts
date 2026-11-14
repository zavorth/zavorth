/**
 * Declaration contract for runtime-authored Prism templates.
 *
 * A declaration is pure data: a field contract (what the model fills), a
 * template body (how it is painted), and the surface metadata the catalog
 * needs. No executable code crosses this boundary, so a declaration authored
 * by an operator, a mod, or the agent itself stays inspectable and safe.
 */

import { z } from 'zod';

import { motionTokenSchema } from '../../../../contracts/surface/MotionContract.js';
import type {
  PrismChannelTarget,
  PrismTemplateCategory,
  PrismWidgetSize,
} from './IPrismTemplateRepository.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const PRISM_TEMPLATE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export type PrismTemplateDeclarationFieldType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'text';

export const prismTemplateFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1)
      .regex(/^[a-zA-Z0-9_]+$/, 'Field keys must be alphanumeric with underscores.'),
    label: z.string().trim().min(1),
    type: z.enum(['string', 'number', 'boolean', 'enum', 'text']),
    description: z.string().trim().optional(),
    required: z.boolean().optional().default(false),
    default: z.unknown().optional(),
    enumValues: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Repeatable fields render one block per item inside `{{#each key}}`. */
    list: z.boolean().optional().default(false),
  })
  .refine(
    (field) => field.type !== 'enum' || (field.enumValues ?? []).length > 0,
    { message: 'Enum fields must declare enumValues.', path: ['enumValues'] },
  );

export const prismTemplateDeclarationSchema = z.object({
  id: z.string().trim().regex(PRISM_TEMPLATE_ID_PATTERN),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(240),
  category: z.enum([
    'metric',
    'visualization',
    'tabular',
    'interactive',
    'temporal',
    'geo',
    'custom',
  ]),
  supportedChannels: z
    .array(z.enum(['web', 'desktop', 'cli', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'whatsapp']))
    .min(1),
  defaultSize: z
    .enum(['inline', 'compact', 'expanded', 'sm', 'md', 'lg', 'xl', 'full'])
    .optional(),
  fields: z.array(prismTemplateFieldSchema).min(1).max(24),
  /** Body markup. `{{key}}` substitutes a field; `{{#each key}}...{{/each}}` repeats a list field. */
  bodyHtml: z.string().trim().min(1).max(20000),
  css: z.string().max(10000).optional(),
  /** Optional sandboxed JS renderer code. If provided, executed in a secure VM context. */
  renderer: z.string().max(50000).optional(),
  /** Motion token from the universal vocabulary. Absent means no motion. */
  motion: motionTokenSchema.optional(),
});

export type PrismTemplateDeclarationField = z.infer<typeof prismTemplateFieldSchema>;
export type PrismTemplateDeclaration = z.infer<typeof prismTemplateDeclarationSchema>;

export function parsePrismTemplateDeclaration(
  value: unknown,
): { ok: true; declaration: PrismTemplateDeclaration } | { ok: false; errors: string[] } {
  const parsed = prismTemplateDeclarationSchema.safeParse(value);
  if (parsed.success) {
    return { ok: true, declaration: parsed.data };
  }
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => `${issue.path.join('.') || 'declaration'}: ${issue.message}`),
  };
}

export type PrismTemplateDeclarationFieldKind = PrismTemplateDeclarationField['type'];
export type PrismTemplateDeclarationCategory = PrismTemplateCategory;
export type PrismTemplateDeclarationChannel = PrismChannelTarget;
export type PrismTemplateDeclarationSize = PrismWidgetSize;

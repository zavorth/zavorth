import { z } from 'zod';

/**
 * SelectionPlane primitive 1/5 (Phase P0).
 *
 * Canonical declarative capability metadata shared by every selectable
 * candidate across the Zavorth federation: tools, transports, value rails
 * and external agents all describe themselves with this schema. Selectors
 * cross these declarations with run requirements — literal names are
 * forbidden in routing rules, and parsing is fail-closed against prototype
 * pollution attempts.
 */
export const SELECTION_TRUST_LEVELS = ['read_only', 'workspace_write', 'system_admin'] as const;
export type SelectionTrustLevel = (typeof SELECTION_TRUST_LEVELS)[number];

export const SELECTION_EXPOSURE_MODES = ['always', 'on-demand'] as const;
export type SelectionExposureMode = (typeof SELECTION_EXPOSURE_MODES)[number];

const TAG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const declarativeCapabilityMetadataSchema = z
  .object({
    capabilityId: z.string().min(1),
    label: z.string().min(1).optional(),
    description: z.string().optional(),
    category: z.string().min(1).regex(TAG_PATTERN),
    tags: z.array(z.string().min(1).regex(TAG_PATTERN)).min(1),
    exposure: z.enum(SELECTION_EXPOSURE_MODES),
    requiredTrustLevel: z.enum(SELECTION_TRUST_LEVELS),
    supportedEnvironments: z.array(z.string().min(1).regex(TAG_PATTERN)).default([]),
    feeHint: z.number().nonnegative().optional(),
    provenance: z.string().min(1).optional(),
  })
  .strict();

export type DeclarativeCapabilityMetadata = z.infer<typeof declarativeCapabilityMetadataSchema>;

const TRUST_LEVEL_ORDER: Readonly<Record<SelectionTrustLevel, number>> = Object.freeze({
  read_only: 0,
  workspace_write: 1,
  system_admin: 2,
});

/** True when the session trust level satisfies the candidate requirement. */
export function meetsSelectionTrustLevel(
  sessionTrustLevel: SelectionTrustLevel,
  requiredTrustLevel: SelectionTrustLevel,
): boolean {
  return TRUST_LEVEL_ORDER[sessionTrustLevel] >= TRUST_LEVEL_ORDER[requiredTrustLevel];
}

/** Structural type guard backed by the strict schema. */
export function isDeclarativeCapabilityMetadata(value: unknown): value is DeclarativeCapabilityMetadata {
  return declarativeCapabilityMetadataSchema.safeParse(value).success;
}

/**
 * Fail-closed parse — every forbidden key (`__proto__`, `constructor`,
 * `prototype`) rejects the whole input; strict validation rejects unknown
 * fields. Invalid input yields null — never a partially applied object.
 */
export function parseDeclarativeCapabilityMetadata(input: unknown): DeclarativeCapabilityMetadata | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = declarativeCapabilityMetadataSchema.safeParse(input);
  return result.success ? result.data : null;
}

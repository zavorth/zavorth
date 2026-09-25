import { z } from 'zod';
import crypto from 'node:crypto';

export type CatalogKind = 'mcp-server' | 'skill' | 'bundle';
export type CapabilityLane = 'stable' | 'canary' | 'experimental';
export type CapabilityTier = 'probation' | 'supervised' | 'trusted';

export type BlastRadiusPermission =
  | 'fs_read'
  | 'fs_write'
  | 'network_outbound'
  | 'network_listen'
  | 'process_exec'
  | 'env_read'
  | 'secrets_access';

export const BlastRadiusPermissionEnum = z.enum([
  'fs_read',
  'fs_write',
  'network_outbound',
  'network_listen',
  'process_exec',
  'env_read',
  'secrets_access',
]);

export const CapabilityEffectSchema = z.object({
  kind: z.string().min(1),
  inverse: z.string().optional(),
});
export type CapabilityEffect = z.infer<typeof CapabilityEffectSchema>;

export const ZavorthCatalogEntrySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    source: z.string().min(1),
    kind: z.enum(['mcp-server', 'skill', 'bundle']),
    version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'Must be a valid semver string'),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/i, 'Must be a 64-character SHA-256 hex string'),
    signature: z.string().optional(),
    publisher: z.string().optional(),
    permissions: z.array(z.string()).default([]),
    secrets: z.array(z.string()).default([]),
    blastRadius: z.array(BlastRadiusPermissionEnum).default([]),
    compat: z.array(z.string()).default(['zavorth>=1.0']),
    effects: z.array(CapabilityEffectSchema).default([]),
    lane: z.enum(['stable', 'canary', 'experimental']).default('canary'),
    tier: z.enum(['probation', 'supervised', 'trusted']).default('probation'),
    tags: z.array(z.string()).default([]),
  })
  .passthrough();

export type ZavorthCatalogEntry = z.infer<typeof ZavorthCatalogEntrySchema>;

export class CatalogManifestPolicyError extends Error {
  public readonly code = 'CATALOG_POLICY_VIOLATION';

  constructor(message: string) {
    super(message);
    this.name = 'CatalogManifestPolicyError';
  }
}

export interface NormalizeCatalogEntryOptions {
  readonly isOfficialSource?: boolean;
  readonly requireSignatureForOfficial?: boolean;
}

export function computeContentHash(content: Buffer | string): string {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function normalizeCatalogEntry(
  raw: unknown,
  options: NormalizeCatalogEntryOptions = {},
): ZavorthCatalogEntry {
  const parsed = ZavorthCatalogEntrySchema.safeParse(raw);
  if (!parsed.success) {
    const errorDetails = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new CatalogManifestPolicyError(`Invalid catalog manifest: ${errorDetails}`);
  }

  const entry = parsed.data;

  if (options.isOfficialSource && options.requireSignatureForOfficial !== false) {
    if (!entry.signature || entry.signature.trim() === '') {
      throw new CatalogManifestPolicyError(
        `Official catalog entry "${entry.id}" must include a valid detached cryptographic signature.`,
      );
    }
  }

  return entry;
}

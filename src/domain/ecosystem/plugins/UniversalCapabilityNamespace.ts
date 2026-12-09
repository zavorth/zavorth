import { z } from 'zod';

export const CAPABILITY_DOMAINS = [
  'zavorth',
  'mcp',
  'skill',
  'plugin',
  'external',
] as const;

export type CapabilityDomain = (typeof CAPABILITY_DOMAINS)[number];

export const CAPABILITY_TRUST_TIERS = [
  'native',
  'verified',
  'community',
  'untrusted',
] as const;

export type CapabilityTrustTier = (typeof CAPABILITY_TRUST_TIERS)[number];

export const CapabilityProvenanceSchema = z.object({
  domain: z.enum(CAPABILITY_DOMAINS),
  originEcosystem: z.string().min(1),
  slug: z.string().min(1),
  canonicalUri: z.string().min(1),
  sourceLocation: z.string().min(1).optional(),
  trustTier: z.enum(CAPABILITY_TRUST_TIERS),
});

export type CapabilityProvenance = z.infer<typeof CapabilityProvenanceSchema>;

function sanitizeSegment(value: string, fallback: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

/**
 * Builds a collision-free canonical capability URI in the format:
 * `<domain>/<originEcosystem>/<slug>` (e.g. `mcp/community/github`, `skill/native/code-review`).
 */
export function buildCanonicalCapabilityUri(
  domain: CapabilityDomain,
  originEcosystem: string,
  slug: string,
): string {
  const safeOrigin = sanitizeSegment(originEcosystem, 'local');
  const safeSlug = sanitizeSegment(slug, 'unnamed');
  return `${domain}/${safeOrigin}/${safeSlug}`;
}

export function createCapabilityProvenance(input: {
  domain: CapabilityDomain;
  originEcosystem: string;
  slug: string;
  sourceLocation?: string;
  trustTier?: CapabilityTrustTier;
}): CapabilityProvenance {
  const safeOrigin = sanitizeSegment(input.originEcosystem, 'local');
  const safeSlug = sanitizeSegment(input.slug, 'unnamed');
  const canonicalUri = buildCanonicalCapabilityUri(input.domain, safeOrigin, safeSlug);
  const trustTier: CapabilityTrustTier =
    input.trustTier ?? (input.domain === 'zavorth' && safeOrigin === 'native' ? 'native' : 'community');

  return CapabilityProvenanceSchema.parse({
    domain: input.domain,
    originEcosystem: safeOrigin,
    slug: safeSlug,
    canonicalUri,
    ...(input.sourceLocation ? { sourceLocation: input.sourceLocation } : {}),
    trustTier,
  });
}

export function parseCanonicalCapabilityUri(uri: string): {
  domain: CapabilityDomain;
  originEcosystem: string;
  slug: string;
} | null {
  const parts = uri.trim().split('/').filter(Boolean);
  if (parts.length !== 3) return null;
  const [domainRaw, originRaw, slugRaw] = parts;
  if (!(CAPABILITY_DOMAINS as readonly string[]).includes(domainRaw)) {
    return null;
  }
  return {
    domain: domainRaw as CapabilityDomain,
    originEcosystem: originRaw,
    slug: slugRaw,
  };
}

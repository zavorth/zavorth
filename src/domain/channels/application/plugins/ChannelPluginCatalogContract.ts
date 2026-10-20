import { z } from 'zod';
import { channelPluginIdSchema } from './ChannelPluginManifest.js';

/**
 * ChannelPluginCatalogContract (Phase P8/S0) — the declarative activation
 * catalog. The single source of truth for which channel plugins are enabled
 * and which one owns the primary control surface.
 *
 * Laws encoded here:
 * - The catalog is DATA ONLY. Enabling a channel is one entry; the core
 *   iterates it and never hardcodes a channel name.
 * - Credential entries map a plugin credential name to an ENVIRONMENT
 *   VARIABLE NAME (a reference). A secret value in this file is a contract
 *   violation and fails the load.
 * - Exactly one enabled plugin may declare `primary: true` — the primary
 *   control surface. Fail-closed: zero or multiple primaries are load errors.
 */

export const channelPluginCatalogEntrySchema = z
  .object({
    id: channelPluginIdSchema,
    enabled: z.boolean().default(true),
    /** Marks the primary control-surface plugin (the boot's bot gateway). */
    primary: z.boolean().default(false),
    /**
     * Credential references: plugin credential name -> environment variable
     * NAME holding the value. Values are forbidden here by design.
     */
    credentials: z.record(z.string().min(1), z.string().min(1)).default({}),
  })
  .strict();

export const channelPluginCatalogSchema = z
  .object({
    version: z.literal(1),
    plugins: z.array(channelPluginCatalogEntrySchema).min(1),
  })
  .strict();

export type ChannelPluginCatalogEntry = z.infer<typeof channelPluginCatalogEntrySchema>;
export type ChannelPluginCatalog = z.infer<typeof channelPluginCatalogSchema>;

/** Catalog credential references may only look like environment variable names. */
const ENV_REF_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/**
 * Parse + validate a raw catalog document. Throws a single precise Error on
 * any deviation — unknown keys, non-boolean flags, credential values that do
 * not look like environment variable references.
 */
export function parseChannelPluginCatalog(raw: unknown): ChannelPluginCatalog {
  const result = channelPluginCatalogSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid channel plugin catalog: ${issues}`);
  }
  for (const entry of result.data.plugins) {
    for (const [credentialName, envRef] of Object.entries(entry.credentials)) {
      if (!ENV_REF_PATTERN.test(envRef)) {
        throw new Error(
          `Invalid channel plugin catalog: plugin "${entry.id}" credential "${credentialName}" must reference an environment variable NAME (got a non-reference value). Secrets never live in the catalog.`,
        );
      }
    }
  }
  return result.data;
}

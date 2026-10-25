import { z } from 'zod';

/**
 * ChannelPluginManifest (Phase P8/S0) — the declarative identity of a channel
 * plugin. Pure data, strictly validated, fail-closed: a malformed manifest is
 * rejected at registration with a precise error and the plugin never boots
 * half-configured.
 *
 * Laws encoded here:
 * - Capabilities are HONEST declarations, not aspirational labels. Everything
 *   downstream (sensory modalities, rendering strategy, approval routing)
 *   derives from these flags — no channel name is ever consulted.
 * - Credentials are declared by ENVIRONMENT VARIABLE REFERENCE (envRef), never
 *   by value. The manifest carries the NAME of the secret's source, so the
 *   catalog and manifests stay free of secrets by construction.
 */

export const channelPluginIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'must be a lowercase slug (a-z, 0-9, hyphen)');

export const channelPluginCapabilitySetSchema = z
  .object({
    /** The plugin can deliver outbound messages to a target conversation. */
    sendMessage: z.boolean(),
    /** The plugin can edit an already-delivered message (progress cards, debounced updates). */
    editMessages: z.boolean(),
    /** The plugin can attach emoji reactions to delivered messages. */
    reactToMessages: z.boolean(),
    /** The plugin renders interactive approval controls (inline buttons / keyboards). */
    interactiveApprovals: z.boolean(),
    /** The plugin can deliver binary media attachments. */
    mediaAttachments: z.boolean(),
    /** The plugin exposes an inbound HTTP webhook ingress. */
    webhookIngress: z.boolean(),
    /** The plugin supports listing/history/send against named sessions or threads. */
    sessionManagement: z.boolean(),
  })
  .strict();

export const channelPluginCredentialSchema = z
  .object({
    /** Operator-facing credential name (e.g. "bot token"). */
    name: z.string().min(1),
    /** The environment variable that HOLDS the secret value — a reference, never the secret. */
    envRef: z.string().min(1),
    /** When true the plugin reports unconfigured (not ready) without it. */
    required: z.boolean(),
  })
  .strict();

export const channelPluginManifestSchema = z
  .object({
    id: channelPluginIdSchema,
    label: z.string().min(1),
    /** Plugin contract version of this manifest (not the transport's app version). */
    manifestVersion: z.literal(1),
    summary: z.string().min(1).optional(),
    /**
     * Honest implementation maturity declared by the plugin itself. This is
     * NOT a capability flag — it answers "is this implementation
     * production-tested?", not "can this channel type deliver messages?".
     * The LiveReadinessService reads this from the registry; no channel
     * name is ever hardcoded. Defaults to 'partial-live' (safe floor).
     */
    readinessLevel: z.enum(['live', 'partial-live', 'dry-run', 'planned', 'template-only']).default('partial-live'),
    capabilities: channelPluginCapabilitySetSchema,
    limits: z
      .object({
        maxMessageLength: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
    credentials: z.array(channelPluginCredentialSchema).max(32).default([]),
  })
  .strict();

export type ChannelPluginCapabilitySet = z.infer<typeof channelPluginCapabilitySetSchema>;
export type ChannelPluginCredential = z.infer<typeof channelPluginCredentialSchema>;
export type ChannelPluginManifest = z.infer<typeof channelPluginManifestSchema>;
export type ChannelPluginReadinessLevel = NonNullable<ChannelPluginManifest['readinessLevel']>;

/**
 * Parse + validate a raw manifest. Throws a single precise Error on any
 * deviation (unknown key, wrong type, bad id) — the fail-closed contract gate.
 */
export function parseChannelPluginManifest(raw: unknown): ChannelPluginManifest {
  const result = channelPluginManifestSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid channel plugin manifest: ${issues}`);
  }
  return result.data;
}

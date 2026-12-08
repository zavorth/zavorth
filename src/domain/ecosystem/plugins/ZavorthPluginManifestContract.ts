import { z } from 'zod';

export const ZAVORTH_PLUGIN_SCHEMA_VERSION = 'zavorth.plugin/1' as const;

export const ZAVORTH_DESKTOP_SLOT_NAMES = [
  'titlebar-right',
  'studio-toolbar',
  'browser-toolbar',
  'ide-statusbar',
  'sidebar-footer',
  'sidebar-nav',
] as const;

export type ZavorthDesktopSlotName = (typeof ZAVORTH_DESKTOP_SLOT_NAMES)[number];

export const DesktopPluginSlotContributionSchema = z.object({
  id: z.string().min(1),
  slot: z.enum(ZAVORTH_DESKTOP_SLOT_NAMES),
  label: z.string().min(1).optional(),
  order: z.number().int().optional(),
  htmlEntry: z.string().min(1).optional(),
});

export const DesktopPluginTabContributionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  icon: z.string().min(1).optional(),
  order: z.number().int().optional(),
  htmlEntry: z.string().min(1).optional(),
  isolation: z.enum(['iframe', 'host']).default('iframe'),
});

export const ZavorthUnifiedPluginManifestSchema = z.object({
  schemaVersion: z.literal(ZAVORTH_PLUGIN_SCHEMA_VERSION).default(ZAVORTH_PLUGIN_SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1).default('1.0.0'),
  description: z.string().default(''),
  kind: z
    .enum(['full-stack', 'desktop-ui', 'backend', 'skill-pack', 'theme-mod'])
    .default('desktop-ui'),
  capabilities: z.array(z.string().min(1)).default([]),
  permissions: z.array(z.string().min(1)).default([]),
  desktop: z
    .object({
      entry: z.string().min(1).optional(),
      htmlEntry: z.string().min(1).optional(),
      isolation: z.enum(['iframe', 'host']).default('iframe'),
      slots: z.array(DesktopPluginSlotContributionSchema).default([]),
      tabs: z.array(DesktopPluginTabContributionSchema).default([]),
    })
    .optional(),
  backend: z
    .object({
      entry: z.string().min(1).optional(),
      isolation: z.enum(['in-process', 'worker']).default('in-process'),
    })
    .optional(),
  createdBy: z.string().optional(),
});

export type ZavorthUnifiedPluginManifest = z.infer<typeof ZavorthUnifiedPluginManifestSchema>;
export type DesktopPluginSlotContribution = z.infer<typeof DesktopPluginSlotContributionSchema>;
export type DesktopPluginTabContribution = z.infer<typeof DesktopPluginTabContributionSchema>;

/**
 * Normalizes unified `zavorth.plugin.json`, legacy Forge `plugin.json` (`desktopSlot`),
 * and backend `manifest.json` records into one strict ZavorthUnifiedPluginManifest.
 */
export function parseUnifiedPluginManifest(raw: unknown): ZavorthUnifiedPluginManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim()
    ? obj.id.trim()
    : typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-')
      : '';
  if (!id) return null;

  const legacySlot =
    typeof obj.desktopSlot === 'string' &&
    (ZAVORTH_DESKTOP_SLOT_NAMES as readonly string[]).includes(obj.desktopSlot.trim())
      ? (obj.desktopSlot.trim() as ZavorthDesktopSlotName)
      : undefined;

  const existingDesktop =
    obj.desktop && typeof obj.desktop === 'object' && !Array.isArray(obj.desktop)
      ? (obj.desktop as Record<string, unknown>)
      : undefined;

  const normalizedDesktop =
    existingDesktop || legacySlot
      ? {
          ...(existingDesktop ?? {}),
          slots: Array.isArray(existingDesktop?.slots)
            ? existingDesktop.slots
            : legacySlot
              ? [{ id: `${id}:${legacySlot}`, slot: legacySlot, label: String(obj.name || id) }]
              : [],
        }
      : undefined;

  const candidate = {
    schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
    id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : id,
    version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0.0',
    description: typeof obj.description === 'string' ? obj.description : '',
    kind: typeof obj.kind === 'string' ? obj.kind : normalizedDesktop ? 'desktop-ui' : 'backend',
    capabilities: Array.isArray(obj.capabilities) ? obj.capabilities : [],
    permissions: Array.isArray(obj.permissions) ? obj.permissions : [],
    ...(normalizedDesktop ? { desktop: normalizedDesktop } : {}),
    ...(obj.backend && typeof obj.backend === 'object' ? { backend: obj.backend } : {}),
    ...(typeof obj.createdBy === 'string' ? { createdBy: obj.createdBy } : {}),
  };

  const parsed = ZavorthUnifiedPluginManifestSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

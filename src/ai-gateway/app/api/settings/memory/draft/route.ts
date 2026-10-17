import { getSettings, updateSettings } from "@/lib/localDb";
import {
  invalidateMemorySettingsCache,
  normalizeMemorySettings,
  toMemorySettingsUpdates,
} from "@/lib/memory/settings";
import { memorySettingsUpdateSchema } from "../memorySettingsContracts.js";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'memory',
  schema: memorySettingsUpdateSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return {
        memoryEnabled: settings?.memoryEnabled ?? null,
        memoryMaxTokens: settings?.memoryMaxTokens ?? null,
        memoryRetentionDays: settings?.memoryRetentionDays ?? null,
        memoryStrategy: settings?.memoryStrategy ?? null,
        skillsEnabled: settings?.skillsEnabled ?? null,
      };
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const updates = toMemorySettingsUpdates(body as Record<string, unknown>);
    const settings = (await updateSettings(updates)) as Record<string, unknown>;
    invalidateMemorySettingsCache();
    return normalizeMemorySettings(settings);
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

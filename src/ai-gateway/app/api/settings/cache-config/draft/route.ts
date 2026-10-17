import { getSettings, updateSettings } from "@/lib/localDb";
import { cacheConfigUpdateSchema, CACHE_CONFIG_KEYS } from "../cacheConfigContracts.js";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'cache-config',
  schema: cacheConfigUpdateSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      if (!settings) {
        return null;
      }
      const slice: Record<string, unknown> = {};
      for (const key of CACHE_CONFIG_KEYS) {
        slice[key] = settings[key] ?? null;
      }
      return slice;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const draft = body as Record<string, unknown>;
    const updates: Record<string, unknown> = {};
    for (const key of CACHE_CONFIG_KEYS) {
      if (draft[key] !== undefined) {
        updates[key] = draft[key];
      }
    }
    await updateSettings(updates);
    return { ok: true };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

import { updateSettings } from "@/lib/db/settings";
import { getSettings } from "@/lib/localDb";
import {
  getBackgroundDegradationConfig,
  setBackgroundDegradationConfig,
} from "@zavorth/ai-gateway/open-sse/services/backgroundTaskDetector.ts";
import { jsonObjectSchema } from "@/shared/validation/schema-provider";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'background-degradation',
  schema: jsonObjectSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.backgroundDegradation ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    setBackgroundDegradationConfig(body as Record<string, unknown>);
    const { ...persistable } = getBackgroundDegradationConfig();
    await updateSettings({ backgroundDegradation: JSON.stringify(persistable) });
    return { success: true, ...getBackgroundDegradationConfig() };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

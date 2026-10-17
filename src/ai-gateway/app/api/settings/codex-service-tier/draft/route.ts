import { getSettings, updateSettings } from "@/lib/localDb";
import { setDefaultFastServiceTierEnabled } from "@zavorth/ai-gateway/open-sse/executors/codex.ts";
import { updateCodexServiceTierSchema } from "@/shared/validation/schema-settings-auth";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'codex-service-tier',
  schema: updateCodexServiceTierSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.codexServiceTier ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const config = body as { enabled: boolean };
    await updateSettings({ codexServiceTier: config });
    setDefaultFastServiceTierEnabled(config.enabled);
    return config;
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

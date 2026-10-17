import { updateSettings } from "@/lib/db/settings";
import { getSettings } from "@/lib/localDb";
import {
  getCustomAliases,
  setCustomAliases,
} from "@zavorth/ai-gateway/open-sse/services/modelDeprecation.ts";
import { updateModelAliasesSchema } from "@/shared/validation/schema-provider";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'model-aliases',
  schema: updateModelAliasesSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.modelAliases ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const { aliases } = body as { aliases: Record<string, string> };
    setCustomAliases(aliases);
    await updateSettings({ modelAliases: JSON.stringify(aliases) });
    return { success: true, custom: getCustomAliases() };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

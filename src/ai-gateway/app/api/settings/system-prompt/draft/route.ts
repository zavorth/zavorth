import { getSettings, updateSettings } from "@/lib/localDb";
import {
  setSystemPromptConfig,
  getSystemPromptConfig,
} from "@zavorth/ai-gateway/open-sse/services/systemPrompt.ts";
import { updateSystemPromptSchema } from "@/shared/validation/schema-settings-auth";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'system-prompt',
  schema: updateSystemPromptSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.systemPrompt ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    setSystemPromptConfig(body);
    await updateSettings({ systemPrompt: body });
    return getSystemPromptConfig();
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

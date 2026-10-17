import { getSettings, updateSettings } from "@/lib/localDb";
import {
  setThinkingBudgetConfig,
  getThinkingBudgetConfig,
} from "@zavorth/ai-gateway/open-sse/services/thinkingBudget.ts";
import { updateThinkingBudgetSchema } from "@/shared/validation/schema-settings-auth";
import {
  toThinkingBudgetConfig,
  type ThinkingBudgetInput,
} from "@/shared/services/thinkingBudgetMapper";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'thinking-budget',
  schema: updateThinkingBudgetSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.thinkingBudget ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const typed = body as ThinkingBudgetInput;
    setThinkingBudgetConfig(toThinkingBudgetConfig(typed));
    await updateSettings({ thinkingBudget: typed });
    return getThinkingBudgetConfig();
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

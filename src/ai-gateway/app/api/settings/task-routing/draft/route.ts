import { updateSettings } from "@/lib/db/settings";
import { getSettings } from "@/lib/localDb";
import {
  getTaskRoutingConfig,
  setTaskRoutingConfig,
  type TaskRoutingConfig,
} from "@zavorth/ai-gateway/open-sse/services/taskAwareRouter.ts";
import { updateTaskRoutingSchema } from "@/shared/validation/schema-provider";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'task-routing',
  schema: updateTaskRoutingSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return settings?.taskRouting ?? null;
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    setTaskRoutingConfig(body as TaskRoutingConfig);
    const { ...persistable } = getTaskRoutingConfig();
    await updateSettings({ taskRouting: JSON.stringify(persistable) });
    return { success: true, ...getTaskRoutingConfig() };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

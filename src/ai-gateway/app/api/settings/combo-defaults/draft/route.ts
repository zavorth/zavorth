import { getSettings, updateSettings } from "@/lib/localDb";
import { updateComboDefaultsSchema } from "@/shared/validation/schema-combo";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'combo-defaults',
  schema: updateComboDefaultsSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return {
        comboDefaults: settings?.comboDefaults ?? null,
        providerOverrides: settings?.providerOverrides ?? null,
      };
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const draft = body as { comboDefaults?: unknown; providerOverrides?: unknown };
    const updates: Record<string, unknown> = {};
    if (draft.comboDefaults) {
      updates.comboDefaults = draft.comboDefaults;
    }
    if (draft.providerOverrides) {
      updates.providerOverrides = draft.providerOverrides;
    }
    const settings = (await updateSettings(updates)) as Record<string, unknown>;
    return {
      comboDefaults: settings.comboDefaults || {},
      providerOverrides: settings.providerOverrides || {},
    };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

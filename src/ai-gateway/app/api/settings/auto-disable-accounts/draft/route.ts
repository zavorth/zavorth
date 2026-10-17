import { getSettings, updateSettings } from "@/lib/localDb";
import { updateAutoDisableAccountsSchema } from "@/shared/validation/schema-api";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'auto-disable-accounts',
  schema: updateAutoDisableAccountsSchema,
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return {
        enabled: settings?.autoDisableBannedAccounts ?? null,
        threshold: settings?.autoDisableBannedThreshold ?? null,
      };
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const draft = body as { enabled: boolean; threshold?: number };
    await updateSettings({
      autoDisableBannedAccounts: draft.enabled,
      ...(draft.threshold !== undefined && { autoDisableBannedThreshold: draft.threshold }),
    });
    const settings = (await getSettings()) as Record<string, unknown>;
    return {
      enabled: settings.autoDisableBannedAccounts ?? false,
      threshold: settings.autoDisableBannedThreshold ?? 3,
    };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

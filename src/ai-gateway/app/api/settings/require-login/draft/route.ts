import bcrypt from "bcryptjs";
import { getSettings, updateSettings } from "@/lib/localDb";
import { updateRequireLoginSchema } from "@/shared/validation/schema-settings-auth";
import { createSettingsDraftRouteHandlers } from "@/shared/services/settingsDraftRouteFactory";

const handlers = createSettingsDraftRouteHandlers({
  routeKey: 'require-login',
  schema: updateRequireLoginSchema,
  // The fingerprint tracks the flag plus password presence: a one-way hash cannot
  // be compared against a draft's plaintext, so password-change conflicts are
  // detected by the flag and the hash is never propagated further than the store.
  readSavedConfig: async () => {
    try {
      const settings = (await getSettings()) as Record<string, unknown> | null;
      return {
        requireLogin: settings?.requireLogin ?? null,
        passwordSet: Boolean(settings?.password),
      };
    } catch {
      return null;
    }
  },
  applyDraft: async (body) => {
    const draft = body as { requireLogin?: boolean; password?: string };
    const updates: Record<string, unknown> = {};
    if (typeof draft.requireLogin === "boolean") {
      updates.requireLogin = draft.requireLogin;
    }
    if (draft.password) {
      const hashedPassword = await bcrypt.hash(draft.password, 12);
      updates.password = hashedPassword;
    }
    await updateSettings(updates);
    return { success: true };
  },
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;

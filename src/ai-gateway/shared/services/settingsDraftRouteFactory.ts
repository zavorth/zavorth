import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { isValidationFailure, validateBody } from "@/shared/validation/helpers";
import {
  SettingsDraftStore,
  computeSettingsFingerprint,
} from "@/shared/services/settingsDraftStore";
import { logger } from '@/shared/utils/logger';

type SettingsBodySchema = Parameters<typeof validateBody>[0];

export interface SettingsDraftRouteConfig {
  readonly routeKey: string;
  readonly schema: SettingsBodySchema;
  /** Reads the currently saved config slice used for draft fingerprints. May be async. */
  readonly readSavedConfig: () => unknown | Promise<unknown>;
  /** Applies a committed draft body and returns the response payload. */
  readonly applyDraft: (body: unknown) => unknown | Promise<unknown>;
}

/**
 * Draft/commit/discard handlers for settings routes, generalized from the
 * thinking-budget reference route. Every state route wires its own schema,
 * saved-slice reader, and apply function; the fingerprint/conflict/rejection
 * semantics live here exactly once.
 */
export function createSettingsDraftRouteHandlers(config: SettingsDraftRouteConfig) {
  const draftStore = new SettingsDraftStore();

  async function GET(request: Request) {
    const authError = await requireManagementAuth(request);
    if (authError) return authError;

    return NextResponse.json({
      draft: draftStore.getDraft(config.routeKey),
      savedFingerprint: computeSettingsFingerprint(await config.readSavedConfig()),
    });
  }

  async function PUT(request: Request) {
    const authError = await requireManagementAuth(request);
    if (authError) return authError;

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          error: {
            message: "Invalid request",
            details: [{ field: "body", message: "Invalid JSON body" }],
          },
        },
        { status: 400 },
      );
    }

    const validation = validateBody(config.schema, rawBody);
    if (isValidationFailure(validation)) {
      // Rejection preserves any previously saved draft.
      return NextResponse.json(
        { error: validation.error, draft: draftStore.getDraft(config.routeKey) },
        { status: 400 },
      );
    }

    const entry = draftStore.saveDraft(config.routeKey, validation.data, await config.readSavedConfig());
    return NextResponse.json({ draft: entry });
  }

  async function POST(request: Request) {
    const authError = await requireManagementAuth(request);
    if (authError) return authError;

    const review = draftStore.reviewCommit(config.routeKey, await config.readSavedConfig());
    if (review.status === "missing") {
      return NextResponse.json({ error: "No draft to commit." }, { status: 404 });
    }
    if (review.status === "conflict") {
      return NextResponse.json(
        {
          error: "settings.draft.conflict",
          message: "Saved settings changed since this draft was created; the draft is preserved.",
          draft: review.entry,
        },
        { status: 409 },
      );
    }

    try {
      const payload = await config.applyDraft(review.entry.body);
      draftStore.discard(config.routeKey);
      return NextResponse.json(payload ?? { ok: true });
    } catch (error: unknown) {
      logger.error(`Error committing ${config.routeKey} draft:`, error);
      return NextResponse.json(
        { error: `Failed to commit ${config.routeKey} draft` },
        { status: 500 },
      );
    }
  }

  async function DELETE(request: Request) {
    const authError = await requireManagementAuth(request);
    if (authError) return authError;

    const discarded = draftStore.discard(config.routeKey);
    if (!discarded) {
      return NextResponse.json({ error: "No draft to discard." }, { status: 404 });
    }
    return NextResponse.json({ discarded: true, message: "settings.draft.discarded" });
  }

  return { GET, PUT, POST, DELETE };
}

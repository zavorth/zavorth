import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { logger } from '@/shared/utils/logger';
import {
  FirstRunPersonalizationService,
  type FirstRunPersonalizationAnswers,
} from "../../../../../application/services/FirstRunPersonalizationService.js";
import { AssistantAvatarValidationError } from '../../../../../domain/avatar/AssistantAvatarValue.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';

function createService() {
  // Resolve the canonical project root (walking up from the gateway cwd) so
  // the desktop, the engine and `avatar_set` read and write the same
  // IDENTITY.md. Passing `process.cwd()` here would split the persona file
  // when the gateway runs from src/ai-gateway.
  return new FirstRunPersonalizationService();
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const service = createService();
    return NextResponse.json({ ...service.getStatus(), avatar: service.getAvatar() });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] creation failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? err.message : "Failed to inspect personalization" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => ({}));
    const answers = (body.answers || body) as FirstRunPersonalizationAnswers;
    const completeBootstrap = body.completeBootstrap === true;
    const result = createService().applyAnswers(answers, { completeBootstrap });
    return NextResponse.json(result);
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] creation failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? err.message : "Failed to save personalization" },
      { status: 500 }
    );
  }
}

/**
 * Updates only the assistant avatar, leaving every other persona field alone.
 *
 * The body is `{ avatar: string | null }`. A string is applied after
 * validation, `null` removes the stored avatar. The response carries the
 * previous and current value so a caller can undo the change.
 */
export async function PATCH(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Expected a JSON body with an avatar field." },
        { status: 400 }
      );
    }
    if (!Object.prototype.hasOwnProperty.call(body, "avatar")) {
      return NextResponse.json(
        { error: "Expected a JSON body with an avatar field." },
        { status: 400 }
      );
    }

    const avatar = (body as { avatar: unknown }).avatar;
    if (avatar !== null && typeof avatar !== "string") {
      return NextResponse.json(
        { error: "The avatar field must be a string or null." },
        { status: 400 }
      );
    }

    const result = createService().setAvatar(avatar as string | null);
    return NextResponse.json(result);
  } catch (error: unknown) {
    if (error instanceof AssistantAvatarValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const err = asErrorLike(error);
    logger.warn('[route] creation failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? err.message : "Failed to save the avatar" },
      { status: 500 }
    );
  }
}

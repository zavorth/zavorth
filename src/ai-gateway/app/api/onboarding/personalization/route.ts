import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { logger } from '@/shared/utils/logger';
import {
FirstRunPersonalizationService,
  type FirstRunPersonalizationAnswers,
} from "../../../../../application/services/FirstRunPersonalizationService.js";
import { asErrorLike } from '../../../../../utils/errorLike.js';

function createService() {
  return new FirstRunPersonalizationService({ projectRoot: process.cwd() });
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    return NextResponse.json(createService().getStatus());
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

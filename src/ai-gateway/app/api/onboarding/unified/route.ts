import { NextResponse } from 'next/server';
import { z } from 'zod';
import { OnboardingApplicationService } from '../../../../../domain/onboarding/application/services/OnboardingApplicationService.js';
import { OnboardingUnifiedActionSchema } from '../../../../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import {
  OnboardingActionValidationError,
  OnboardingIdempotencyConflictError,
  OnboardingRevisionConflictError,
} from '../../../../../domain/onboarding/domain/errors/OnboardingErrors.js';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';
import { isValidationFailure, validateBody } from '@/shared/validation/helpers';
import { logger } from '@/shared/utils/logger';

const scopeQuerySchema = z.object({
  subjectId: z.string().trim().min(1).max(120).default('local-user'),
  workspaceId: z.string().trim().min(1).max(120).default('default'),
}).strict();

function getService(): OnboardingApplicationService {
  return new OnboardingApplicationService({ projectRoot: process.cwd() });
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    const validation = scopeQuerySchema.safeParse({
      subjectId: url.searchParams.get('subjectId') || undefined,
      workspaceId: url.searchParams.get('workspaceId') || undefined,
    });
    if (!validation.success) {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_ONBOARDING_SCOPE', message: 'Invalid onboarding scope.' },
      }, { status: 400 });
    }
    const snapshot = getService().getUnifiedSnapshot(validation.data);
    return NextResponse.json({ success: true, snapshot });
  } catch {
    return internalError();
  }
}

export async function POST(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const rawBody = await request.json().catch(() => undefined);
    const validation = validateBody(OnboardingUnifiedActionSchema, rawBody);
    if (isValidationFailure(validation)) {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_ONBOARDING_ACTION', message: 'Invalid onboarding action payload.' },
      }, { status: 400 });
    }

    const result = await getService().executeUnifiedActionAsync(validation.data);
    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    if (error instanceof OnboardingRevisionConflictError || error instanceof OnboardingIdempotencyConflictError) {
      return NextResponse.json({
        success: false,
        error: {
          code: error.code,
          message: error instanceof OnboardingRevisionConflictError
            ? 'Onboarding revision conflict. Reload and retry the pending action.'
            : 'This action identifier was already used for a different payload.',
        },
      }, { status: 409 });
    }
    if (error instanceof OnboardingActionValidationError) {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_ONBOARDING_ACTION', message: error.message },
      }, { status: 400 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({
        success: false,
        error: { code: 'INVALID_ONBOARDING_ACTION', message: 'Invalid onboarding action payload.' },
      }, { status: 400 });
    }
    return internalError();
  }
}

function internalError(): Response {
  logger.warn('[Unified Onboarding Route] operation failed; error details suppressed');
  return NextResponse.json({
    success: false,
    error: {
      code: 'ONBOARDING_INTERNAL_ERROR',
      message: 'Unified onboarding operation failed.',
    },
  }, { status: 500 });
}

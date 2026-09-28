/**
 * GET /api/progress — durable progress card rehydration snapshot (Fase 11.5).
 *
 * The web console rehydrates background task cards from this endpoint after
 * a page reload, tab close, or device switch. The SSE stream uses it as the
 * initial snapshot before live events flow.
 */

import { NextResponse } from "next/server";
import { requireStrictManagementAuth } from "@/lib/api/requireManagementAuth";
import { DurableProgressCardService } from '../../../../services/progress/DurableProgressCardService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '@/shared/utils/logger';

export async function GET(request: Request) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get('sessionId');
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }
    const service = DurableProgressCardService.getDefault();
    const cards = service.listForSession(sessionId, limit);
    return NextResponse.json({ sessionId, count: cards.length, cards });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] progress snapshot failed', error);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

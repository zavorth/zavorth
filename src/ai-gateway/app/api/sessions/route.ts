import { NextResponse } from "next/server";
import {
  getActiveSessions,
  getActiveSessionCount,
  getAllActiveSessionCountsByKey,
} from "@zavorth/ai-gateway/open-sse/services/sessionManager.ts";
import { requireStrictManagementAuth } from "@/lib/api/requireManagementAuth";
import { SessionPersistenceService } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';

import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../../utils/errorLike.js';
export async function GET(request: Request) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;

  try {
    const sessions = getActiveSessions();
    const count = getActiveSessionCount();
    const byApiKey = getAllActiveSessionCountsByKey();
    const url = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    const includeArchived = url.searchParams.get('includeArchived') !== 'false';
    const persisted = SessionPersistenceService.listSessions(limit).filter((session) => includeArchived || !session.archivedAt);
    return NextResponse.json({ count, sessions, byApiKey, persisted, persistedCount: persisted.length });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] operation failed', error);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

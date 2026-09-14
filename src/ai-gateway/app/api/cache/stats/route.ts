import { NextRequest, NextResponse } from "next/server";
import { getPromptCache } from "@/lib/cacheLayer";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { logger } from '@/shared/utils/logger';
export async function GET(req: NextRequest) {
  const authError = await requireManagementAuth(req);
  if (authError) return authError;

  try {
    const cache = getPromptCache() as unknown as { getStats: () => unknown };
    const stats = cache.getStats();
    return NextResponse.json(stats);
  } catch (error: unknown) {logger.warn('[route] cache operation failed', error);
    const message = error instanceof Error ? error.message : "Cache operation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authError = await requireManagementAuth(req);
  if (authError) return authError;

  try {
    const cache = getPromptCache() as unknown as { clear: () => void };
    cache.clear();
    return NextResponse.json({ success: true, message: "Cache cleared" });
  } catch (error: unknown) {logger.warn('[route] cache operation failed', error);
    const message = error instanceof Error ? error.message : "Cache operation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

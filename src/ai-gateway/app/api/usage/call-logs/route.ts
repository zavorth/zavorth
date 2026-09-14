import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { getCallLogs } from "@/lib/usageDb";
import type { CallLogFilter } from "@/lib/usage/callLogs";
import { safeParseInt } from "@/shared/utils/safeParseInt";
import { logger } from "@/shared/utils/logger";
export async function GET(request: Request) {
  try {
    const authError = await requireManagementAuth(request);
    if (authError) return authError;

    const { searchParams } = new URL(request.url);

    const filter: CallLogFilter = {};
    const statusParam = searchParams.get("status");
    if (statusParam) filter.status = statusParam;
    const modelParam = searchParams.get("model");
    if (modelParam) filter.model = modelParam;
    const providerParam = searchParams.get("provider");
    if (providerParam) filter.provider = providerParam;
    const accountParam = searchParams.get("account");
    if (accountParam) filter.account = accountParam;
    const apiKeyParam = searchParams.get("apiKey");
    if (apiKeyParam) filter.apiKey = apiKeyParam;
    if (searchParams.get("combo")) filter.combo = true;
    const searchParam = searchParams.get("search");
    if (searchParam) filter.search = searchParam;
    if (searchParams.get("limit")) filter.limit = safeParseInt(searchParams.get("limit"), 300);

    const logs = await getCallLogs(filter);
    return NextResponse.json(logs);
  } catch (error: unknown) {logger.error("[API ERROR] /api/usage/call-logs failed:", error);
    return NextResponse.json({ error: "Failed to fetch call logs" }, { status: 500 });
  }
}

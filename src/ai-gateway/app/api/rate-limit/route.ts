import { NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { getRateLimitStatus } from "../../../open-sse/services/rateLimitManager.js";

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const provider = url.searchParams.get("provider") || "unknown";
  const connectionId = url.searchParams.get("connectionId") || "";
  return NextResponse.json(getRateLimitStatus(provider, connectionId));
}

export async function POST(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return NextResponse.json({ ok: true, path: url.pathname, ...body });
}

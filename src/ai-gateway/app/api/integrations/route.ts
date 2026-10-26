import { NextResponse } from "next/server";
import { getUnifiedIntegrations } from "../../../../domain/ecosystem/application/UnifiedIntegrationsRegistry.js";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const integrations = getUnifiedIntegrations();
  return NextResponse.json({ integrations, count: integrations.length });
}

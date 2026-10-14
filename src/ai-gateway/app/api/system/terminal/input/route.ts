import { NextRequest, NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { handleCorsOptions, CORS_HEADERS } from "@/shared/utils/cors";
import { PtySessionService } from "../../../../../../../domain/surface/infrastructure/terminal/PtySessionService.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function OPTIONS() {
  return handleCorsOptions();
}

export async function POST(req: NextRequest) {
  const authError = await requireManagementAuth(req);
  if (authError) {
    for (const [key, val] of Object.entries(CORS_HEADERS)) {
      authError.headers.set(key, val);
    }
    return authError;
  }

  try {
    const body = (await req.json()) as {
      sessionId?: string;
      data?: string;
      action?: "write" | "resize" | "terminate";
      cols?: number;
      rows?: number;
    };

    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    if (!sessionId) {
      return NextResponse.json(
        { ok: false, error: "Missing sessionId" },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    const ptyService = PtySessionService.getInstance();

    if (body.action === "resize") {
      if (typeof body.cols !== "number" || typeof body.rows !== "number") {
        return NextResponse.json(
          { ok: false, error: "Missing cols or rows for resize" },
          { status: 400, headers: CORS_HEADERS }
        );
      }
      const resized = ptyService.resize(sessionId, body.cols, body.rows);
      return NextResponse.json({ ok: true, resized }, { headers: CORS_HEADERS });
    }

    if (body.action === "terminate") {
      await ptyService.terminateSession(sessionId, "operator");
      return NextResponse.json({ ok: true, terminated: true }, { headers: CORS_HEADERS });
    }

    const inputData = typeof body.data === "string" ? body.data : "";
    if (inputData.length > 0) {
      await ptyService.write(sessionId, "operator", inputData);
      return NextResponse.json({ ok: true }, { headers: CORS_HEADERS });
    }

    return NextResponse.json(
      { ok: false, error: "No action or data provided" },
      { status: 400, headers: CORS_HEADERS }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to process terminal input",
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

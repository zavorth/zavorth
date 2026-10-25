import { NextResponse } from "next/server";

import { ShareLinkGatewayService } from "../../../../../domain/workspace/sharing/ShareLinkGatewayService.js";
import { logger } from "@/shared/utils/logger";

// Share links are capability URLs: the token itself grants read-only access,
// with expiry and instant revocation enforced by the gateway service.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await params;
  if (!token || !token.startsWith("zshare_")) {
    return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
  }

  try {
    const result = new ShareLinkGatewayService().getShareLink(token);
    if (!result.valid || !result.share) {
      const status = result.reason === "revoked" || result.reason === "expired" ? 410 : 404;
      return NextResponse.json({ ok: false, reason: result.reason }, { status });
    }

    const share = result.share;
    return NextResponse.json({
      ok: true,
      share: {
        id: share.id,
        kind: share.kind,
        targetId: share.targetId,
        label: share.label,
        createdAt: share.createdAt,
        expiresAt: share.expiresAt,
        payload: share.payload,
      },
    });
  } catch (error: unknown) {
    logger.error("[share] Failed to resolve share link:", error);
    return NextResponse.json({ ok: false, reason: "error" }, { status: 500 });
  }
}

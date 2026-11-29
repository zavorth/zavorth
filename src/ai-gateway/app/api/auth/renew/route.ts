import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { cookies } from "next/headers";
import { logger } from "@/shared/utils/logger";
import { createErrorResponse } from "@/lib/api/errorResponse";
import { resolveMutationAuthority } from "@/shared/utils/requestAuthority";
import type { RequestAuthorityDenial } from "@/shared/utils/requestAuthority";

const AUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

const AUTH_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const SECRET = process.env.JWT_SECRET ? new TextEncoder().encode(process.env.JWT_SECRET) : null;

function authJson(body: unknown, init: ResponseInit = {}) {
  const initHeaders =
    init.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : (init.headers as Record<string, string> | undefined);
  return NextResponse.json(body, {
    ...init,
    headers: {
      ...AUTH_NO_STORE_HEADERS,
      ...initHeaders,
    },
  });
}

function shouldUseSecureCookie(request: NextRequest): boolean {
  const forceSecureCookie = process.env.AUTH_COOKIE_SECURE === "true";
  const forwardedProtoHeader = request.headers.get("x-forwarded-proto") || "";
  const forwardedProto = forwardedProtoHeader.split(",")[0].trim().toLowerCase();
  const isHttpsRequest = forwardedProto === "https" || request.nextUrl?.protocol === "https:";
  return forceSecureCookie || isHttpsRequest;
}

/**
 * Renews the operator session cookie.
 *
 * The management session is a 30-day bearer cookie with no sliding expiration,
 * so a long-lived browser tab silently loses its session mid-work. Renewal
 * re-issues the cookie from a session that is still valid, which is the only
 * safe moment to do it: an expired or tampered credential is never renewed,
 * because that would turn "your session ended" into "here is a new one" for
 * anyone presenting an old token.
 *
 * The route is a state change authenticated by an ambient browser credential,
 * so it runs the same boundary as every other cookie-authenticated mutation:
 * the origin must match this deployment, which is the protection Next.js gives
 * Server Actions but withholds from Route Handlers.
 */
export async function POST(request: NextRequest) {
  if (!process.env.JWT_SECRET || !SECRET) {
    return authJson(
      { error: "Server misconfigured: JWT_SECRET not set. Contact administrator." },
      { status: 500 },
    );
  }

  const authority = await resolveMutationAuthority(request);
  if (authority.ok !== true) {
    const denial = (authority as { denial?: RequestAuthorityDenial }).denial;
    return createErrorResponse({
      status: denial?.status ?? 401,
      type: denial?.type ?? "unauthorized",
      message: denial?.message ?? "Authentication required.",
    });
  }

  // Only the browser session cookie may be renewed. An API key presented as a
  // bearer credential authenticates a caller, but it is not a browser session
  // and must not mint one.
  if (authority.principal.kind !== "session-cookie" || authority.principal.presentation !== "cookie") {
    return createErrorResponse({
      status: 403,
      type: "forbidden",
      message: "Only the browser session cookie can be renewed.",
    });
  }

  try {
    const token = await new SignJWT({ authenticated: true })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("30d")
      .sign(SECRET);

    const cookieStore = await cookies();
    cookieStore.set("auth_token", token, {
      httpOnly: true,
      secure: shouldUseSecureCookie(request),
      sameSite: "lax",
      path: "/",
      maxAge: AUTH_SESSION_TTL_SECONDS,
    });

    return authJson({ success: true, renewedAt: new Date().toISOString() });
  } catch (error: unknown) {
    logger.error("[AUTH] Session renewal failed:", error);
    return authJson({ error: "Internal server error" }, { status: 500 });
  }
}
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { generateRequestId } from "./shared/utils/requestId";
import { getSettings } from "./lib/localDb";
import { isPublicRoute, verifyAuth, isAuthRequired, isLoopbackRequest } from "./shared/utils/apiAuth";
import { checkBodySize, getBodySizeLimit } from "./shared/middleware/bodySizeGuard";
import { isDraining } from "./lib/gracefulShutdown";
import { isModelSyncInternalRequest } from "./shared/services/modelSyncScheduler";
import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../utils/errorLike';

const SECRET = process.env.JWT_SECRET
  ? new TextEncoder().encode(process.env.JWT_SECRET)
  : null;
const AUTH_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Pipeline: Add request ID header for end-to-end tracing
  const requestId = generateRequestId();
  const response = NextResponse.next();
  response.headers.set("X-Request-Id", requestId);

  if (pathname.startsWith("/e2e/") && process.env.ZAVORTH_E2E === "1" && isLoopbackRequest(request)) {
    return response;
  }

  // Allow control plane endpoints (chat, events, actions) for loopback requests
  // These endpoints have their own auth logic that permits loopback access
  if (pathname.startsWith("/api/web/zavorthControl/") && isLoopbackRequest(request)) {
    return response;
  }

  // ──────────────── Pre-flight: Reject during shutdown drain ────────────────
  if (isDraining() && pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Server is shutting down",
          correlation_id: requestId,
        },
      },
      { status: 503 }
    );
  }

  // ──────────────── Pre-flight: Reject oversized bodies ────────────────
  if (pathname.startsWith("/api/") && request.method !== "GET" && request.method !== "OPTIONS") {
    const bodySizeRejection = checkBodySize(request, getBodySizeLimit(pathname));
    if (bodySizeRejection) return bodySizeRejection;
  }

  // ──────────────── Protect Management API Routes ────────────────
  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/v1/")) {
    // Allow public routes (login, logout, health, etc.)
    if (isPublicRoute(pathname)) {
      return response;
    }

    // Allow the model auto-sync scheduler to reach only its internal provider routes.
    if (
      isModelSyncInternalRequest(request) &&
      /^\/api\/providers\/[^/]+\/(sync-models|models)$/.test(pathname)
    ) {
      return response;
    }

    // Check if auth is required at all (respects requireLogin setting)
    const authRequired = await isAuthRequired();
    if (!authRequired && isLoopbackRequest(request)) {
      return response;
    }

    // Verify authentication (JWT cookie or Bearer API key)
    const authError = await verifyAuth(request);
    if (authError) {
      return NextResponse.json(
        {
          error: {
            code: "AUTH_001",
            message: authError,
            correlation_id: requestId,
          },
        },
        { status: 401 }
      );
    }
  }

  // zavorthControlSectorForPath — Control routes map to the ZavorthControl sector.
  if (pathname.startsWith("/control") || pathname.startsWith("/zavorthControl")) {
    // Always allow onboarding — it has its own setupComplete guard
    if (pathname.startsWith("/zavorthControl/onboarding")) {
      return response;
    }

    try {
      // Direct import — no HTTP self-fetch overhead
      const settings = await getSettings();
      // Skip auth if login is not required
      if (settings.requireLogin === false && isLoopbackRequest(request)) {
        return response;
      }
      // Skip auth ONLY for fresh installs (before onboarding) where no password exists yet.
      // Once setupComplete is true, always require auth — prevents bypass if password row is lost (#151)
      if (
        !settings.setupComplete &&
        !settings.password &&
        !process.env.INITIAL_PASSWORD &&
        isLoopbackRequest(request)
      ) {
        return response;
      }
    } catch (error: unknown) {
      const err = asErrorLike(error);// Log settings fetch errors instead of silencing them
      logger.error("[Middleware] settings_error: Settings read failed", { error: err.message, path: pathname, requestId });
      // On error, require login (fall through to token check)
    }

    const token = request.cookies.get("auth_token")?.value;

    if (token && SECRET) {
      try {
        const { payload } = await jwtVerify(token, SECRET, { algorithms: ['HS256'] });
        if (payload.authenticated !== true) {
          throw new Error('JWT is missing the authenticated session claim');
        }

        // Auto-refresh: if token expires within 7 days, issue a fresh 30-day token
        const exp = payload.exp as number;
        const now = Math.floor(Date.now() / 1000);
        const REFRESH_WINDOW = 7 * 24 * 60 * 60; // 7 days in seconds
        if (exp && exp - now < REFRESH_WINDOW) {
          try {
            const freshToken = await new SignJWT({ authenticated: true })
              .setProtectedHeader({ alg: "HS256" })
              .setExpirationTime("30d")
              .sign(SECRET);

            // Detect secure context
            const fwdProto = (request.headers.get("x-forwarded-proto") || "")
              .split(",")[0]
              .trim()
              .toLowerCase();
            const isHttps = fwdProto === "https" || request.nextUrl?.protocol === "https:";
            const useSecure = process.env.AUTH_COOKIE_SECURE === "true" || isHttps;

            response.cookies.set("auth_token", freshToken, {
              httpOnly: true,
              secure: useSecure,
              sameSite: "lax",
              path: "/",
              maxAge: AUTH_SESSION_TTL_SECONDS,
            });
            logger.info(
              `[Middleware] JWT auto-refreshed for ${pathname} (was expiring in ${Math.round((exp - now) / 3600)}h)`
            );
          } catch (refreshErr: unknown) {
            const err = asErrorLike(refreshErr);
            
            // Refresh failed — continue with existing valid token
            logger.error("[Middleware] JWT auto-refresh failed", { error: err.message });
          }
        }

        return response;
      } catch (error: unknown) {
        const err = asErrorLike(error);// Log auth errors instead of silently redirecting
        logger.error("[Middleware] auth_error: JWT verification failed", { error: err.message, path: pathname, tokenPresent: true, requestId });
        const redirectResponse = NextResponse.redirect(new URL("/login", request.url));
        redirectResponse.cookies.delete("auth_token");
        return redirectResponse;
      }
    }

    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Redirect / to the single official zavorthControl surface.
  // redirectZavorthControlPathToControl — Root always lands on the primary control surface.
  if (pathname === "/") {
    return NextResponse.redirect(new URL("/control", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/", "/control/:path*", "/zavorthControl/:path*", "/api/:path*", "/e2e/:path*"],
};

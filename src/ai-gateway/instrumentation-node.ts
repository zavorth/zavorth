import { asErrorLike } from '../utils/errorLike';
import { logger } from '@/shared/utils/logger';
/**
 * Node.js-only instrumentation logic.
 *
 * Separated from instrumentation.ts so that Turbopack's Edge bundler
 * does not trace into Node.js-only modules (fs, path, os, better-sqlite3, etc.)
 * and emit spurious "not supported in Edge Runtime" warnings.
 */

function getRandomBytes(byteLength: number): Uint8Array {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isBackgroundServicesDisabled(): boolean {
  const raw = process.env.ZavorthGateway_DISABLE_BACKGROUND_SERVICES;
  if (!raw) return false;
  return new Set(["1", "true", "yes", "on"]).has(raw.trim().toLowerCase());
}

function handleOptionalStartupImport(err: unknown, label: string): null {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes("@zavorth/ai-gateway/open-sse") ||
    msg.includes("open-sse") ||
    msg.includes("Cannot find module") ||
    msg.includes("Can't resolve")
  ) {
    logger.warn(`[STARTUP] Optional gateway compatibility module unavailable (${label})`, { error: msg });
    return null;
  }
  throw err;
}

async function ensureSecrets(): Promise<void> {
  let getPersistedSecret = (_key: string): string | null => null;
  let persistSecret = (_key: string, _value: string): void => {};

  try {
    ({ getPersistedSecret, persistSecret } = await import("@/lib/db/secrets"));
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn("[STARTUP] Secret persistence unavailable; falling back to process-local secrets", { error: msg });
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim() === "") {
    const persisted = getPersistedSecret("jwtSecret");
    if (persisted) {
      process.env.JWT_SECRET = persisted;
      logger.info("[STARTUP] JWT_SECRET restored from persistent store");
    } else {
      const generated = toBase64(getRandomBytes(48));
      process.env.JWT_SECRET = generated;
      persistSecret("jwtSecret", generated);
      logger.info("[STARTUP] JWT_SECRET auto-generated and persisted (random 64-char secret)");
    }
  }

  if (!process.env.API_KEY_SECRET || process.env.API_KEY_SECRET.trim() === "") {
    const persisted = getPersistedSecret("apiKeySecret");
    if (persisted) {
      process.env.API_KEY_SECRET = persisted;
    } else {
      const generated = toHex(getRandomBytes(32));
      process.env.API_KEY_SECRET = generated;
      persistSecret("apiKeySecret", generated);
      logger.info("[STARTUP] API_KEY_SECRET auto-generated and persisted (random 64-char hex secret)");
    }
  }
}

export async function registerNodejs(): Promise<void> {
  // Initialize proxy fetch patch FIRST (before any HTTP requests)
  const openSse = await import("@zavorth/ai-gateway/open-sse/index.ts").catch((err) =>
    handleOptionalStartupImport(err, "proxy fetch patch")
  );
  if (openSse) {
    logger.info("[STARTUP] Global fetch proxy patch initialized");
  } else {
    logger.info("[STARTUP] Running without legacy open-sse proxy patch");
  }

  await ensureSecrets();// Validate all environment variables against Zod schema (fail-fast on invalid config)
  const { enforceEnvSchema } = await import("@/lib/envSchema");
  enforceEnvSchema();

  // Bind the journal-backed session fork owner before the server accepts a
  // request. The binding lives on globalThis, so route bundles in this Node
  // process resolve the same owner.
  const { resolveSessionForkService } = await import(
    "../domain/execution/infrastructure/sessions/SessionForkRuntime.js"
  );
  resolveSessionForkService();
  logger.info("[STARTUP] Session fork owner bound");

  // Trigger request-log layout migration during startup, before any request hits usageDb.
  await import("@/lib/usage/migrations").catch((err) =>
    handleOptionalStartupImport(err, "usage migrations")
  );

  const { initConsoleInterceptor } = await import("@/lib/consoleInterceptor");
  initConsoleInterceptor();

  const [{ initGracefulShutdown }, { initApiBridgeServer }, { getSettings }] =
    await Promise.all([
      import("@/lib/gracefulShutdown"),
      import("@/lib/apiBridgeServer"),
      import("@/lib/db/settings"),
    ]);

  initGracefulShutdown();
  initApiBridgeServer();
  if (!isBackgroundServicesDisabled()) {
    logger.info("[STARTUP] Gateway background refresh uses request-time health in this build");
  }

  try {
    const [modelDeprecation, codex] = await Promise.all([
      import("@zavorth/ai-gateway/open-sse/services/modelDeprecation.ts").catch((err) =>
        handleOptionalStartupImport(err, "model aliases")
      ) as Promise<{ setCustomAliases: (aliases: Record<string, unknown>) => void } | null>,
      import("@zavorth/ai-gateway/open-sse/executors/codex.ts").catch((err) =>
        handleOptionalStartupImport(err, "Codex service tier")
      ) as Promise<{ setDefaultFastServiceTierEnabled: (enabled: boolean) => void } | null>,
    ]);
    const settings = await getSettings();

    if (settings.modelAliases) {
      const aliases =
        typeof settings.modelAliases === "string"
          ? JSON.parse(settings.modelAliases)
          : settings.modelAliases;
      if (aliases && typeof aliases === "object") {
        if (modelDeprecation?.setCustomAliases) {
          modelDeprecation.setCustomAliases(aliases);
          logger.info(
            `[STARTUP] Restored ${Object.keys(aliases).length} custom model alias(es) from settings`
          );
        }
      }
    }

    const persisted =
      typeof settings.codexServiceTier === "string"
        ? JSON.parse(settings.codexServiceTier)
        : settings.codexServiceTier;

    if (typeof persisted?.enabled === "boolean") {
      if (codex?.setDefaultFastServiceTierEnabled) {
        codex.setDefaultFastServiceTierEnabled(persisted.enabled);
        logger.info(
          `[STARTUP] Restored Codex fast service tier: ${persisted.enabled ? "on" : "off"}`
        );
      }
    }
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn("[STARTUP] Could not restore runtime settings:", msg);
  }

  try {
    const { initAuditLog, cleanupExpiredLogs } = await import("@/lib/compliance/index");
    initAuditLog();
    logger.info("[COMPLIANCE] Audit log table initialized");

    const cleanup = cleanupExpiredLogs();
    if (
      cleanup.deletedUsage ||
      cleanup.deletedCallLogs ||
      cleanup.deletedProxyLogs ||
      cleanup.deletedRequestDetailLogs ||
      cleanup.deletedAuditLogs ||
      cleanup.deletedMcpAuditLogs
    ) {
      logger.info("[COMPLIANCE] Expired log cleanup:", cleanup);
    }
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn("[COMPLIANCE] Could not initialize audit log:", msg);
  }
}

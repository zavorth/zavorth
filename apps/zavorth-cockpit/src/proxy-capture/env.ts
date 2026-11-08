import { randomUUID } from "node:crypto";
import type { Agent } from "node:http";
import path from "node:path";
import process from "node:process";
import { createAmbientNodeProxyAgent } from "@zavorth/proxyline";
import { resolveStateDir } from "../config/paths.js";

// Debug proxy CA files live under Zavorth state. Capture data lives in the
// shared global state database.
function resolveDebugProxyRootDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveStateDir(env), "debug-proxy");
}

function resolveDebugProxyCertDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveDebugProxyRootDir(env), "certs");
}

// Environment contract for debug proxy capture. These vars are passed to child
// processes and provider transports so capture sessions share one store/proxy.
const ZAVORTH_DEBUG_PROXY_ENABLED = "ZAVORTH_DEBUG_PROXY_ENABLED";
const ZAVORTH_DEBUG_PROXY_URL = "ZAVORTH_DEBUG_PROXY_URL";
const ZAVORTH_DEBUG_PROXY_CERT_DIR = "ZAVORTH_DEBUG_PROXY_CERT_DIR";
const ZAVORTH_DEBUG_PROXY_SESSION_ID = "ZAVORTH_DEBUG_PROXY_SESSION_ID";
const ZAVORTH_DEBUG_PROXY_REQUIRE = "ZAVORTH_DEBUG_PROXY_REQUIRE";
export const DEBUG_PROXY_CHILD_CAPTURE_USERNAME = "zavorth-capture";

export function readDebugProxyChildEndpoint(env: NodeJS.ProcessEnv = process.env): URL | undefined {
  const endpoint = URL.parse(env[ZAVORTH_DEBUG_PROXY_URL]?.trim() ?? "");
  return endpoint?.username === DEBUG_PROXY_CHILD_CAPTURE_USERNAME ? endpoint : undefined;
}

export type DebugProxySettings = {
  enabled: boolean;
  required: boolean;
  proxyUrl?: string;
  /** @deprecated Capture storage now lives in the shared state database. */
  dbPath: string;
  /** @deprecated Capture payloads now live in the shared state database. */
  blobDir: string;
  certDir: string;
  sessionId: string;
  sourceProcess: string;
};

let cachedImplicitSessionId: string | undefined;

function isTruthy(value: string | undefined): boolean {
  return value === "1" || value === "true" || value === "yes" || value === "on";
}

export function resolveDebugProxySettings(
  env: NodeJS.ProcessEnv = process.env,
): DebugProxySettings {
  const enabled = isTruthy(env[ZAVORTH_DEBUG_PROXY_ENABLED]);
  const explicitSessionId = env[ZAVORTH_DEBUG_PROXY_SESSION_ID]?.trim() || undefined;
  const childEndpoint = readDebugProxyChildEndpoint(env);
  // Local implicit sessions stay stable within one process so repeated callers
  // write to the same capture session until an explicit id overrides it.
  const sessionId = explicitSessionId ?? (cachedImplicitSessionId ??= randomUUID());
  return {
    enabled,
    required: isTruthy(env[ZAVORTH_DEBUG_PROXY_REQUIRE]),
    // Child credentials belong only to the private capture endpoint, never stored facts or proxies.
    proxyUrl: childEndpoint?.origin ?? (env[ZAVORTH_DEBUG_PROXY_URL]?.trim() || undefined),
    dbPath: path.join(resolveDebugProxyRootDir(env), "capture.sqlite"),
    blobDir: path.join(resolveDebugProxyRootDir(env), "blobs"),
    certDir: env[ZAVORTH_DEBUG_PROXY_CERT_DIR]?.trim() || resolveDebugProxyCertDir(env),
    sessionId,
    sourceProcess: "zavorth",
  };
}

export function resolveEnabledDebugProxySettings(
  resolved?: DebugProxySettings,
): DebugProxySettings | undefined {
  // Disabled transport capture must not discover filesystem paths on every frame.
  // Explicit settings retain their lifecycle; ambient callers observe current env.
  if (!(resolved?.enabled ?? isTruthy(process.env[ZAVORTH_DEBUG_PROXY_ENABLED]))) {
    return undefined;
  }
  return resolved ?? resolveDebugProxySettings();
}

export function applyDebugProxyEnv(
  env: NodeJS.ProcessEnv,
  params: {
    proxyUrl: string;
    sessionId: string;
    certDir?: string;
  },
): NodeJS.ProcessEnv {
  // Child process env forces proxy capture and standard proxy variables while
  // preserving unrelated environment values.
  return {
    ...env,
    [ZAVORTH_DEBUG_PROXY_ENABLED]: "1",
    [ZAVORTH_DEBUG_PROXY_REQUIRE]: "1",
    [ZAVORTH_DEBUG_PROXY_URL]: params.proxyUrl,
    [ZAVORTH_DEBUG_PROXY_CERT_DIR]: params.certDir ?? resolveDebugProxyCertDir(env),
    [ZAVORTH_DEBUG_PROXY_SESSION_ID]: params.sessionId,
    HTTP_PROXY: params.proxyUrl,
    HTTPS_PROXY: params.proxyUrl,
    ALL_PROXY: params.proxyUrl,
  };
}

export function createDebugProxyWebSocketAgent(settings: DebugProxySettings): Agent | undefined {
  if (!settings.enabled || !settings.proxyUrl) {
    return undefined;
  }
  return createAmbientNodeProxyAgent({
    protocol: "https",
    env: {
      HTTP_PROXY: settings.proxyUrl,
      HTTPS_PROXY: settings.proxyUrl,
      ALL_PROXY: undefined,
      NO_PROXY: undefined,
      http_proxy: undefined,
      https_proxy: undefined,
      all_proxy: undefined,
      no_proxy: undefined,
    },
  }) as Agent | undefined;
}

// Configured URLs win over ambient capture settings; callers use this when a
// channel/provider already exposes an explicit proxy option.
export function resolveEffectiveDebugProxyUrl(configuredProxyUrl?: string): string | undefined {
  const explicit = configuredProxyUrl?.trim();
  if (explicit) {
    return explicit;
  }
  return resolveEnabledDebugProxySettings()?.proxyUrl;
}

import { freezeJsonSnapshot } from "../shared/immutable-data.js";
import { cloneConfigWithResolutionFacts } from "./resolution-facts.js";
import type { ZavorthConfig } from "./types.zavorth.js";

type RuntimeConfigCapture = Readonly<{
  source: ZavorthConfig;
  origin: ZavorthConfig;
}>;

const captures = new WeakMap<ZavorthConfig, RuntimeConfigCapture>();

export function getRuntimeConfigCapture(
  config: ZavorthConfig | undefined,
): RuntimeConfigCapture | undefined {
  return config ? captures.get(config) : undefined;
}

const publishedSources = new WeakMap<ZavorthConfig, ZavorthConfig>();

/**
 * Record the authored source last published with a runtime config object, without cloning it.
 * Holders of an older generation then project their own source, not a newer one. Unlike a
 * capture, the config stays mutable: callers that need an isolated pair still capture it.
 */
export function recordPublishedRuntimeConfigSource(
  config: ZavorthConfig,
  source: ZavorthConfig,
): void {
  publishedSources.set(config, source);
}

export function getPublishedRuntimeConfigSource(
  config: ZavorthConfig | undefined,
): ZavorthConfig | undefined {
  return config ? publishedSources.get(config) : undefined;
}

/** Freeze a selected runtime/source pair before its publication owner yields. */
export function captureRuntimeConfigWithSource(
  config: ZavorthConfig,
  source: ZavorthConfig,
): ZavorthConfig {
  const clone = (value: ZavorthConfig) =>
    freezeJsonSnapshot(cloneConfigWithResolutionFacts(value));
  const captured = clone(config);
  const capturedSource = source === config ? captured : clone(source);
  captures.set(captured, {
    source: capturedSource,
    origin: config,
  });
  if (capturedSource !== captured) {
    captures.set(capturedSource, {
      source: capturedSource,
      origin: source,
    });
  }
  return captured;
}

export type CapturedRuntimeConfigRead = { config: ZavorthConfig; env: NodeJS.ProcessEnv };

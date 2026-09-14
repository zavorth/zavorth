import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getCliToolsConfigDir } from "./cliToolsRegistry";
import { logger } from "../../utils/logger";

/**
 * Probe result cache keyed by resolved binary identity (realpath + mtime +
 * size). A repeated scan never re-executes an unchanged binary; any on-disk
 * change invalidates the entry automatically.
 */

export type CachedProbeResult = {
  version: 1;
  realpath: string;
  mtimeMs: number;
  sizeBytes: number;
  runnable: boolean;
  versionText: string | null;
  winningArgs: string[] | null;
  probedAt: string;
};

export const PROBE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function cacheDir(): string {
  return path.join(getCliToolsConfigDir(), "cache", "cli-probes");
}

function cacheFileFor(realpath: string): string {
  const digest = crypto.createHash("sha256").update(realpath).digest("hex").slice(0, 32);
  return path.join(cacheDir(), `${digest}.json`);
}

export function readProbeCache(realpath: string): CachedProbeResult | null {
  const stat = statQuiet(realpath);
  if (!stat) return null;
  let raw: string;
  try {
    raw = fs.readFileSync(cacheFileFor(realpath), "utf8");
  } catch {
    // First run (no entry yet) is normal, not a warning.
    return null;
  }
  let parsed: CachedProbeResult | null = null;
  try {
    parsed = JSON.parse(raw) as CachedProbeResult;
  } catch (error: unknown) {
    logger.warn("[Zavorth Probe Cache] corrupt entry ignored", error);
    return null;
  }
  if (!parsed || parsed.version !== 1 || parsed.realpath !== realpath) return null;
  if (parsed.mtimeMs !== stat.mtimeMs || parsed.sizeBytes !== stat.size) return null;
  if (Date.now() - Date.parse(parsed.probedAt) > PROBE_CACHE_TTL_MS) return null;
  return parsed;
}

export function writeProbeCache(entry: Omit<CachedProbeResult, "version">): void {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(
      cacheFileFor(entry.realpath),
      `${JSON.stringify({ ...entry, version: 1 }, null, 2)}\n`,
      "utf8",
    );
  } catch (error: unknown) {
    logger.warn("[Zavorth Probe Cache] write failed", error);
  }
}

function statQuiet(target: string): { mtimeMs: number; size: number } | null {
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) return null;
    return { mtimeMs: stat.mtimeMs, size: stat.size };
  } catch {
    return null;
  }
}

function resolveRealpath(commandPath: string): string | null {
  try {
    return fs.realpathSync(String(commandPath || "").trim() || ".");
  } catch {
    return null;
  }
}

/** Cache lookup by unresolved command path (realpath resolved internally). */
export function readProbeCacheForCommand(commandPath: string): CachedProbeResult | null {
  const realpath = resolveRealpath(commandPath);
  return realpath ? readProbeCache(realpath) : null;
}

/** Cache write by unresolved command path (realpath resolved internally). */
export function writeProbeCacheForCommand(
  commandPath: string,
  result: { runnable: boolean; versionText: string | null; winningArgs: string[] | null },
): void {
  const realpath = resolveRealpath(commandPath);
  if (!realpath) return;
  const stat = statQuiet(realpath);
  if (!stat) return;
  writeProbeCache({
    realpath,
    mtimeMs: stat.mtimeMs,
    sizeBytes: stat.size,
    runnable: result.runnable,
    versionText: result.versionText,
    winningArgs: result.winningArgs,
    probedAt: new Date().toISOString(),
  });
}

import fs from "fs";
import os from "os";
import path from "path";
import { logger } from "../../utils/logger";

/**
 * Stage-1 passive evidence: everything knowable about a candidate binary
 * WITHOUT executing it. No process is spawned here by design — executing an
 * unknown binary is a stage-2 decision made only after operator selection.
 */

export type InstallOrigin =
  | "path"
  | "npm-global"
  | "user-local"
  | "system"
  | "workspace"
  | "unknown";

export type PassiveCliEvidence = {
  exists: boolean;
  isFile: boolean;
  sizeBytes: number | null;
  suspiciousSize: boolean;
  extension: string | null;
  executablePlausible: boolean;
  realpath: string | null;
  parentDir: string | null;
  installOrigin: InstallOrigin;
  windowsGuiSubsystem: boolean;
};

const MIN_PLAUSIBLE_BYTES = 30;
const MAX_PLAUSIBLE_BYTES = 350 * 1024 * 1024;

const ORIGIN_PATTERNS: Array<{ origin: InstallOrigin; match: (parent: string) => boolean }> = [
  { origin: "npm-global", match: (parent) => /node_modules[\\/]\.bin$/i.test(parent) },
  {
    origin: "user-local",
    match: (parent) =>
      /(^|[\\/])\.local[\\/]bin$/i.test(parent) ||
      /(^|[\\/])bin$/i.test(parent) ||
      /[\\/]scoop[\\/]shims$/i.test(parent),
  },
  {
    origin: "system",
    match: (parent) =>
      /[\\/]windows[\\/]system32$/i.test(parent) ||
      /[\\/]program files/i.test(parent) ||
      /^\/usr\/(local\/)?s?bin$/i.test(parent) ||
      /^\/opt\//i.test(parent),
  },
];

const WINDOWS_EXECUTABLE_EXTENSIONS = new Set([".exe", ".cmd", ".bat", ".com", ".ps1"]);
const WINDOWS_GUI_HINTS = new Set([".msi", ".appx"]);

function classifyOrigin(parentDir: string | null, cwd: string): InstallOrigin | null {
  if (!parentDir) return null;
  for (const rule of ORIGIN_PATTERNS) {
    if (rule.match(parentDir)) return rule.origin;
  }
  try {
    if (parentDir === cwd || parentDir.startsWith(`${cwd}${path.sep}`)) return "workspace";
  } catch {
    return null;
  }
  return null;
}

export function collectPassiveCliEvidence(commandPath: string, cwd = process.cwd()): PassiveCliEvidence {
  const normalized = String(commandPath || "").trim();
  const base: PassiveCliEvidence = {
    exists: false,
    isFile: false,
    sizeBytes: null,
    suspiciousSize: false,
    extension: null,
    executablePlausible: false,
    realpath: null,
    parentDir: null,
    installOrigin: "unknown",
    windowsGuiSubsystem: false,
  };
  if (!normalized) return base;

  let stat: fs.Stats;
  try {
    stat = fs.statSync(normalized);
  } catch (error: unknown) {
    logger.warn("[Zavorth Passive CLI Evidence] stat failed", error);
    return base;
  }
  if (!stat.isFile()) return { ...base, exists: true };

  const sizeBytes = stat.size;
  const extension = path.extname(normalized).toLowerCase() || null;
  const parentDir = path.dirname(path.resolve(normalized));
  let realpath: string | null = null;
  try {
    realpath = fs.realpathSync(normalized);
  } catch {
    realpath = null;
  }

  const suspiciousSize = sizeBytes < MIN_PLAUSIBLE_BYTES || sizeBytes > MAX_PLAUSIBLE_BYTES;
  const isWindows = os.platform() === "win32";

  return {
    exists: true,
    isFile: true,
    sizeBytes,
    suspiciousSize,
    extension,
    executablePlausible:
      isWindows && extension !== null
        ? WINDOWS_EXECUTABLE_EXTENSIONS.has(extension)
        : !isWindows,
    realpath,
    parentDir,
    installOrigin: classifyOrigin(parentDir, cwd) ?? "path",
    windowsGuiSubsystem: isWindows && extension !== null && WINDOWS_GUI_HINTS.has(extension),
  };
}

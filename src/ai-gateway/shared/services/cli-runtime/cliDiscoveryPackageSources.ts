import fs from "fs";
import os from "os";
import path from "path";
import { runProcess } from "./cliRuntimeProcess";
import { locateCommand } from "./cliRuntimeDiscovery";
import {
  classifyEvidenceMatch,
  type DiscoveryEvidence,
  type DiscoverySourceContext,
} from "./cliDiscoverySources";
import { logger } from "../../utils/logger";

/**
 * Package-manager evidence sources. Each manager is probed only when its own
 * binary exists; layouts resolve from standard env overrides first
 * (NPM_CONFIG_PREFIX, PIPX_HOME, PIPX_BIN_DIR, CARGO_HOME, UV_TOOL_BIN_DIR,
 * GOPATH) so fixtures and custom installs work without code changes.
 * Everything is defensive — every parse or spawn failure yields no evidence.
 */

function firstExisting(candidates: string[]): string | null {
  for (const candidate of candidates) {
    try {
      if (candidate && fs.statSync(candidate).isFile()) return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

function windowsExecutableNames(name: string): string[] {
  if (os.platform() === "win32") return [name, `${name}.cmd`, `${name}.exe`, `${name}.bat`];
  return [name];
}

async function managerAvailable(binary: string, env: Record<string, string | undefined>): Promise<boolean> {
  try {
    const located = await locateCommand(binary, env);
    return located.installed;
  } catch {
    return false;
  }
}

function parseJsonDependencies(stdout: string): Array<{ name: string; version: string | null }> {
  try {
    const parsed = JSON.parse(stdout) as { dependencies?: Record<string, { version?: string }> };
    const dependencies = parsed?.dependencies;
    if (!dependencies || typeof dependencies !== "object") return [];
    return Object.entries(dependencies).map(([name, info]) => ({
      name: String(name),
      version: typeof info?.version === "string" ? info.version : null,
    }));
  } catch {
    return [];
  }
}

export function parsePipxList(stdout: string): Array<{ packageName: string; version: string | null; binaries: string[] }> {
  const packages: Array<{ packageName: string; version: string | null; binaries: string[] }> = [];
  let current: { packageName: string; version: string | null; binaries: string[] } | null = null;
  for (const rawLine of String(stdout || "").split(/\r?\n/)) {
    const header = /^\s*package\s+(\S+)\s+([^,]+)?/.exec(rawLine);
    if (header) {
      current = { packageName: header[1], version: (header[2] || "").trim() || null, binaries: [] };
      packages.push(current);
      continue;
    }
    const binary = /^\s*-\s+(\S+)\s*$/.exec(rawLine);
    if (binary && current) current.binaries.push(binary[1]);
  }
  return packages;
}

export function parseCargoInstallList(stdout: string): Array<{ packageName: string; version: string | null; binaries: string[] }> {
  const packages: Array<{ packageName: string; version: string | null; binaries: string[] }> = [];
  let current: { packageName: string; version: string | null; binaries: string[] } | null = null;
  for (const rawLine of String(stdout || "").split(/\r?\n/)) {
    const header = /^(\S+)\s+v?(\S+):\s*$/.exec(rawLine.trim());
    if (header) {
      current = { packageName: header[1], version: header[2], binaries: [] };
      packages.push(current);
      continue;
    }
    const binary = /^\s{2,}(\S+)\s*$/.exec(rawLine);
    if (binary && current && !/^(warning|error|note):/i.test(binary[1])) {
      current.binaries.push(binary[1]);
    }
  }
  return packages;
}

export function parseUvToolList(stdout: string): Array<{ packageName: string; version: string | null; binaries: string[] }> {
  // Same "name version:" + indented binaries shape as cargo install --list.
  return parseCargoInstallList(stdout);
}

function matchPackage(
  packageName: string,
  variants: string[],
): { kind: "exact" | "variant" | "alias"; versionless: string } | null {
  const kind = classifyEvidenceMatch(packageName, variants);
  if (!kind) return null;
  return { kind, versionless: packageName };
}

async function npmSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  if (!(await managerAvailable("npm", context.env))) return [];
  const found: DiscoveryEvidence[] = [];
  try {
    const prefixResult = await runProcess("npm", ["config", "get", "prefix"], {
      env: context.env,
      timeoutMs: Math.min(5000, context.timeoutMs),
    });
    const prefix = (context.env.NPM_CONFIG_PREFIX || prefixResult.stdout || "").trim();
    if (!prefix) return [];
    const isWindows = os.platform() === "win32";
    const modulesDir = isWindows ? path.join(prefix, "node_modules") : path.join(prefix, "lib", "node_modules");
    const binDir = isWindows ? prefix : path.join(prefix, "bin");
    const list = await runProcess("npm", ["ls", "-g", "--depth=0", "--json", "--prefix", prefix], {
      env: context.env,
      timeoutMs: context.timeoutMs,
    });
    for (const dep of parseJsonDependencies(list.stdout)) {
      const matched = matchPackage(dep.name, context.variants);
      if (!matched) continue;
      for (const binaryName of [dep.name, ...windowsExecutableNames(dep.name)]) {
        const candidate = firstExisting([path.join(binDir, binaryName)]);
        if (candidate) {
          found.push({
            sourceId: "npm",
            candidatePath: candidate,
            observedName: dep.name,
            matchKind: matched.kind,
            hint: dep.version ? `npm ${dep.version}` : "npm",
          });
          break;
        }
      }
      void modulesDir;
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:npm] probe failed", error);
  }
  return found;
}

async function pipxSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  if (!(await managerAvailable("pipx", context.env))) return [];
  const found: DiscoveryEvidence[] = [];
  try {
    const home = context.homeDir;
    const pipxHome = context.env.PIPX_HOME || path.join(home, ".local", "share", "pipx");
    const binDir = context.env.PIPX_BIN_DIR || path.join(home, ".local", "bin");
    const list = await runProcess("pipx", ["list"], { env: context.env, timeoutMs: context.timeoutMs });
    for (const pkg of parsePipxList(list.stdout)) {
      const matched = matchPackage(pkg.packageName, context.variants);
      if (!matched) continue;
      const binaryNames = pkg.binaries.length > 0 ? pkg.binaries : [pkg.packageName];
      for (const binaryName of binaryNames) {
        const candidate = firstExisting(
          windowsExecutableNames(binaryName).map((name) => path.join(binDir, name)),
        );
        if (candidate) {
          found.push({
            sourceId: "pipx",
            candidatePath: candidate,
            observedName: pkg.packageName,
            matchKind: matched.kind,
            hint: pkg.version ? `pipx ${pkg.version} (home: ${pipxHome})` : "pipx",
          });
          break;
        }
      }
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:pipx] probe failed", error);
  }
  return found;
}

async function uvSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  if (!(await managerAvailable("uv", context.env))) return [];
  const found: DiscoveryEvidence[] = [];
  try {
    const binDir = context.env.UV_TOOL_BIN_DIR || path.join(context.homeDir, ".local", "bin");
    const list = await runProcess("uv", ["tool", "list"], { env: context.env, timeoutMs: context.timeoutMs });
    for (const pkg of parseUvToolList(list.stdout)) {
      const matched = matchPackage(pkg.packageName, context.variants);
      if (!matched) continue;
      const binaryNames = pkg.binaries.length > 0 ? pkg.binaries : [pkg.packageName];
      for (const binaryName of binaryNames) {
        const candidate = firstExisting(
          windowsExecutableNames(binaryName).map((name) => path.join(binDir, name)),
        );
        if (candidate) {
          found.push({
            sourceId: "uv",
            candidatePath: candidate,
            observedName: pkg.packageName,
            matchKind: matched.kind,
            hint: pkg.version ? `uv ${pkg.version}` : "uv",
          });
          break;
        }
      }
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:uv] probe failed", error);
  }
  return found;
}

async function cargoSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  if (!(await managerAvailable("cargo", context.env))) return [];
  const found: DiscoveryEvidence[] = [];
  try {
    const cargoHome = context.env.CARGO_HOME || path.join(context.homeDir, ".cargo");
    const binDir = path.join(cargoHome, "bin");
    const list = await runProcess("cargo", ["install", "--list"], { env: context.env, timeoutMs: context.timeoutMs });
    for (const pkg of parseCargoInstallList(list.stdout)) {
      const matched = matchPackage(pkg.packageName, context.variants);
      if (!matched) continue;
      const binaryNames = pkg.binaries.length > 0 ? pkg.binaries : [pkg.packageName];
      for (const binaryName of binaryNames) {
        const candidate = firstExisting(
          windowsExecutableNames(binaryName).map((name) => path.join(binDir, name)),
        );
        if (candidate) {
          found.push({
            sourceId: "cargo",
            candidatePath: candidate,
            observedName: pkg.packageName,
            matchKind: matched.kind,
            hint: pkg.version ? `cargo ${pkg.version}` : "cargo",
          });
          break;
        }
      }
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:cargo] probe failed", error);
  }
  return found;
}

async function goSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  const found: DiscoveryEvidence[] = [];
  try {
    const gopath =
      context.env.GOPATH ||
      (await managerAvailable("go", context.env)
        ? (await runProcess("go", ["env", "GOPATH"], { env: context.env, timeoutMs: 5000 })).stdout.trim()
        : "") ||
      path.join(context.homeDir, "go");
    if (!gopath) return [];
    const binDir = path.join(gopath, "bin");
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(binDir);
    } catch {
      return [];
    }
    for (const entry of entries) {
      const stem = entry.replace(/\.(exe|cmd|bat)$/i, "");
      const kind = classifyEvidenceMatch(stem, context.variants);
      if (!kind) continue;
      const candidate = path.join(binDir, entry);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
      } catch {
        continue;
      }
      found.push({
        sourceId: "go",
        candidatePath: candidate,
        observedName: stem,
        matchKind: kind,
        hint: `go bin (${gopath})`,
      });
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:go] probe failed", error);
  }
  return found;
}

export const packageManagerSources = [
  { id: "npm", reliability: 0.75, tier: "slow", discover: npmSourceDiscover },
  { id: "pipx", reliability: 0.75, tier: "slow", discover: pipxSourceDiscover },
  { id: "uv", reliability: 0.75, tier: "slow", discover: uvSourceDiscover },
  { id: "cargo", reliability: 0.75, tier: "slow", discover: cargoSourceDiscover },
  { id: "go", reliability: 0.7, tier: "slow", discover: goSourceDiscover },
] as const;

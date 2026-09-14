import fs from "fs";
import os from "os";
import path from "path";
import { runProcess } from "./cliRuntimeProcess";
import { classifyEvidenceMatch, type DiscoveryEvidence, type DiscoverySourceContext } from "./cliDiscoverySources";
import { logger } from "../../utils/logger";

/**
 * Operating-system evidence source: installation records the OS itself
 * maintains, instead of filesystem guesses. Bounded and read-only:
 * - Windows: App Paths registry (exact install records) + Start Menu names
 *   (target resolved only for name-matched entries, via a single shell call).
 * - Linux: freedesktop .desktop entries (plain-text, parsed locally).
 * - macOS: /Applications bundles matched by name.
 */

function safeReaddir(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function safeStatIsFile(target: string): boolean {
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

async function queryWindowsAppPaths(
  variants: string[],
  env: Record<string, string | undefined>,
  timeoutMs: number,
): Promise<DiscoveryEvidence[]> {
  const found: DiscoveryEvidence[] = [];
  const roots = [
    "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths",
    "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths",
  ];
  for (const root of roots) {
    try {
      const result = await runProcess("reg", ["query", root, "/s"], { env, timeoutMs });
      if (!result.ok) continue;
      let currentKey = "";
      for (const rawLine of result.stdout.split(/\r?\n/)) {
        const line = rawLine.trimEnd();
        const keyMatch = /^([A-Z_]+\\.+)$/.exec(line.trim());
        if (keyMatch && !line.includes("    ")) {
          currentKey = keyMatch[1];
          continue;
        }
        const valueMatch = /^\s*\(Default\)\s+REG_SZ\s+(.+)$/.exec(line);
        if (valueMatch && currentKey) {
          const exeName = path.basename(currentKey, path.extname(currentKey));
          const kind = classifyEvidenceMatch(exeName, variants);
          const target = valueMatch[1].trim();
          if (kind && target && safeStatIsFile(target)) {
            found.push({
              sourceId: "os",
              candidatePath: target,
              observedName: exeName,
              matchKind: kind,
              hint: `windows app-paths (${root.startsWith("HKLM") ? "machine" : "user"})`,
            });
          }
        }
      }
    } catch (error: unknown) {
      logger.warn("[Zavorth Discovery Source:os] app-paths query failed", error);
    }
  }
  return found;
}

async function resolveWindowsShortcutTarget(
  shortcutPath: string,
  env: Record<string, string | undefined>,
  timeoutMs: number,
): Promise<string | null> {
  try {
    const script = `(New-Object -ComObject WScript.Shell).CreateShortcut('${shortcutPath.replace(/'/g, "''")}').TargetPath`;
    const result = await runProcess(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { env, timeoutMs },
    );
    const target = (result.stdout || "").trim().split(/\r?\n/, 1)[0]?.trim() || "";
    return target && safeStatIsFile(target) ? target : null;
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:os] shortcut resolve failed", error);
    return null;
  }
}

async function scanWindowsStartMenu(
  variants: string[],
  env: Record<string, string | undefined>,
  homeDir: string,
  timeoutMs: number,
): Promise<DiscoveryEvidence[]> {
  const found: DiscoveryEvidence[] = [];
  const roots = [
    path.join(homeDir, "AppData", "Roaming", "Microsoft", "Windows", "Start Menu", "Programs"),
    "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
  ];
  for (const root of roots) {
    for (const entry of safeReaddir(root)) {
      if (!/\.lnk$/i.test(entry)) continue;
      const stem = entry.replace(/\.lnk$/i, "");
      const kind = classifyEvidenceMatch(stem, variants);
      if (!kind) continue;
      const target = await resolveWindowsShortcutTarget(path.join(root, entry), env, timeoutMs);
      if (target) {
        found.push({
          sourceId: "os",
          candidatePath: target,
          observedName: stem,
          matchKind: kind,
          hint: "windows start-menu",
        });
      }
      if (found.length >= 5) return found;
    }
  }
  return found;
}

function parseDesktopEntry(filePath: string): { name: string; exec: string } | null {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    const name = (/^Name=(.+)$/m.exec(content)?.[1] || "").trim();
    const exec = (/^Exec=(\S+)/m.exec(content)?.[1] || "").trim();
    if (!name || !exec) return null;
    return { name, exec: exec.replace(/%[a-zA-Z]/g, "").trim() };
  } catch {
    return null;
  }
}

function scanLinuxDesktopEntries(variants: string[], homeDir: string): DiscoveryEvidence[] {
  const found: DiscoveryEvidence[] = [];
  const roots = [
    path.join(homeDir, ".local", "share", "applications"),
    "/usr/share/applications",
  ];
  const seen = new Set<string>();
  for (const root of roots) {
    for (const entry of safeReaddir(root)) {
      if (!/\.desktop$/i.test(entry)) continue;
      const parsed = parseDesktopEntry(path.join(root, entry));
      if (!parsed) continue;
      const stem = parsed.name.replace(/\s+/g, "-");
      const kind = classifyEvidenceMatch(parsed.name, variants) || classifyEvidenceMatch(stem, variants);
      if (!kind) continue;
      const key = `${parsed.name}::${parsed.exec}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({
        sourceId: "os",
        candidatePath: parsed.exec,
        observedName: parsed.name,
        matchKind: kind,
        hint: "linux desktop-entry",
      });
      if (found.length >= 5) return found;
    }
  }
  return found;
}

function scanMacApplications(variants: string[]): DiscoveryEvidence[] {
  const found: DiscoveryEvidence[] = [];
  for (const entry of safeReaddir("/Applications")) {
    if (!/\.app$/i.test(entry)) continue;
    const stem = entry.replace(/\.app$/i, "");
    const kind = classifyEvidenceMatch(stem, variants);
    if (!kind) continue;
    const macosDir = path.join("/Applications", entry, "Contents", "MacOS");
    for (const binary of safeReaddir(macosDir)) {
      const candidate = path.join(macosDir, binary);
      if (!safeStatIsFile(candidate)) continue;
      found.push({
        sourceId: "os",
        candidatePath: candidate,
        observedName: stem,
        matchKind: kind,
        hint: "macos application-bundle",
      });
      break;
    }
    if (found.length >= 5) return found;
  }
  return found;
}

export async function osSourceDiscover(context: DiscoverySourceContext): Promise<DiscoveryEvidence[]> {
  const platform = os.platform();
  try {
    if (platform === "win32") {
      const [appPaths, startMenu] = await Promise.all([
        queryWindowsAppPaths(context.variants, context.env, context.timeoutMs),
        scanWindowsStartMenu(context.variants, context.env, context.homeDir, context.timeoutMs),
      ]);
      return [...appPaths, ...startMenu];
    }
    if (platform === "darwin") return scanMacApplications(context.variants);
    return scanLinuxDesktopEntries(context.variants, context.homeDir);
  } catch (error: unknown) {
    logger.warn("[Zavorth Discovery Source:os] probe failed", error);
    return [];
  }
}

export const osSource = { id: "os", reliability: 0.65, tier: "slow", discover: osSourceDiscover } as const;

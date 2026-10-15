import { execFile, spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, existsSync } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { logger } from '@/shared/utils/logger';
import {
  ZavorthResilientUpdateSupervisor,
  type ZavorthHealthCheckResult,
} from "../../../shared/runtime/updater/ZavorthResilientUpdateSupervisor.js";const execFileAsync = promisify(execFile);

type ComposeCommand = "docker compose" | "docker-compose";
export type AutoUpdateMode = "npm" | "docker-compose" | "source";

type ExecFileLike = typeof execFileAsync;
type SpawnLike = typeof spawn;

export type AutoUpdateConfig = {
  mode: AutoUpdateMode;
  repoDir: string;
  composeFile: string;
  composeProfile: string;
  composeService: string;
  gitRemote: string;
  patchCommits: string[];
  logPath: string;
};

export type AutoUpdateValidation = {
  supported: boolean;
  reason: string | null;
  composeCommand: ComposeCommand | null;
};

export type AutoUpdateLaunchResult = {
  started: boolean;
  channel: AutoUpdateMode;
  logPath: string;
  composeCommand: ComposeCommand | null;
  error?: string;
};

function normalizeMode(raw: string | undefined): AutoUpdateMode {
  if (raw === "docker-compose" || raw === "source") {
    return raw;
  }
  return "npm";
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath);
    return true;
  } catch (error: unknown) {logger.warn('[auto Update] filesystem check failed', error); return false; }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function parsePatchCommits(raw: string | undefined): string[] {
  return (raw || "")
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

export function getAutoUpdateConfig(env: NodeJS.ProcessEnv = process.env): AutoUpdateConfig {
  const dataDir = env.DATA_DIR || "/tmp/ZavorthGateway";
  const repoDir = env.AUTO_UPDATE_REPO_DIR || "/workspace/ZavorthGateway";

  let mode = normalizeMode(env.AUTO_UPDATE_MODE);
  if (mode === "npm") {
    const isGitRepo = existsSync(path.join(process.cwd(), ".git"));
    const currentDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
    const isGlobalNodeModules = currentDir.includes("node_modules");

    // If we are not in a global node_modules directory, we are likely a local source install/build.
    // Even if .git is missing (downloaded zip), we should treat it as source.
    if (isGitRepo || !isGlobalNodeModules) {
      mode = "source";
    }
  }

  return {
    mode,
    repoDir,
    composeFile: env.AUTO_UPDATE_COMPOSE_FILE || path.join(repoDir, "docker-compose.yml"),
    composeProfile: env.AUTO_UPDATE_COMPOSE_PROFILE || "cli",
    composeService: env.AUTO_UPDATE_SERVICE || "ZavorthGateway-cli",
    gitRemote: env.AUTO_UPDATE_GIT_REMOTE || "origin",
    patchCommits: parsePatchCommits(env.AUTO_UPDATE_PATCH_COMMITS),
    logPath: env.AUTO_UPDATE_LOG_PATH || path.join(dataDir, "logs", "auto-update.log"),
  };
}

export async function detectComposeCommand(
  execFileImpl: ExecFileLike = execFileAsync
): Promise<ComposeCommand | null> {
  try {
    await execFileImpl("docker", ["compose", "version"], { timeout: 10_000 });
    return "docker compose";
  } catch (error: unknown) {// Fall through.
      logger.warn('[auto Update] process execution failed', error);
    }

  try {
    await execFileImpl("docker-compose", ["version"], { timeout: 10_000 });
    return "docker-compose";
  } catch (error: unknown) {logger.warn('[auto Update] process execution failed', error); return null; }
}

export async function validateAutoUpdateRuntime(
  config: AutoUpdateConfig,
  execFileImpl: ExecFileLike = execFileAsync,
  existsImpl: (targetPath: string) => Promise<boolean> = pathExists
): Promise<AutoUpdateValidation> {
  if (config.mode === "source") {
    const gitDir = path.join(process.cwd(), ".git");
    if (!(await existsImpl(gitDir))) {
      return {
        supported: false,
        reason: "Not a git repository. Download source or use npm install -g.",
        composeCommand: null,
      };
    }

    try {
      await execFileImpl("git", ["--version"], { timeout: 10_000 });
    } catch (error: unknown) {logger.warn('[auto Update] process execution failed', error);
    return {
        supported: false,
        reason: "git is not available. Install git to enable auto-update.",
        composeCommand: null,
      };
  }

    return {
      supported: true,
      reason: null,
      composeCommand: null,
    };
  }

  if (config.mode !== "docker-compose") {
    return { supported: true, reason: null, composeCommand: null };
  }

  if (!(await existsImpl(config.repoDir))) {
    return {
      supported: false,
      reason: `Repository directory not found: ${config.repoDir}`,
      composeCommand: null,
    };
  }

  if (!(await existsImpl(config.composeFile))) {
    return {
      supported: false,
      reason: `Compose file not found: ${config.composeFile}`,
      composeCommand: null,
    };
  }

  if (!(await existsImpl("/var/run/docker.sock"))) {
    return {
      supported: false,
      reason: "Docker socket is not mounted into the ZavorthGateway container.",
      composeCommand: null,
    };
  }

  try {
    await execFileImpl("git", ["--version"], { timeout: 10_000 });
  } catch (error: unknown) {logger.warn('[auto Update] process execution failed', error);
    return {
      supported: false,
      reason: "git is not available inside the ZavorthGateway container.",
      composeCommand: null,
    };
  }

  const composeCommand = await detectComposeCommand(execFileImpl);
  if (!composeCommand) {
    return {
      supported: false,
      reason:
        "Neither docker compose nor docker-compose is available inside the ZavorthGateway container.",
      composeCommand: null,
    };
  }

  return { supported: true, reason: null, composeCommand };
}

export async function ensureGitTagExists(
  targetTag: string,
  execFileImpl: ExecFileLike = execFileAsync,
  cwd = process.cwd()
): Promise<void> {
  try {
    await execFileImpl("git", ["rev-parse", "-q", "--verify", `refs/tags/${targetTag}`], {
      timeout: 10_000,
      cwd,
    });
  } catch (error: unknown) {throw new Error(`Git tag not found: ${targetTag}`);
  }
}

export async function isWorktreeClean(
  execFileImpl: ExecFileLike = execFileAsync,
  cwd = process.cwd()
): Promise<boolean> {
  try {
    const { stdout } = await execFileImpl("git", ["status", "--porcelain"], {
      timeout: 10_000,
      cwd,
    });
    return stdout.trim().length === 0;
  } catch (error: unknown) {
    logger.warn('[autoUpdate] worktree cleanliness check failed', error);
    return false;
  }
}

export async function isShallowRepository(
  execFileImpl: ExecFileLike = execFileAsync,
  cwd = process.cwd()
): Promise<boolean> {
  try {
    const { stdout } = await execFileImpl("git", ["rev-parse", "--is-shallow-repository"], {
      timeout: 10_000,
      cwd,
    });
    return stdout.trim() === "true";
  } catch (error: unknown) {
    logger.warn('[autoUpdate] shallow repository check failed', error);
    return false;
  }
}

export async function unshallowRepositoryIfNeeded(
  execFileImpl: ExecFileLike = execFileAsync,
  cwd = process.cwd(),
  gitRemote = "origin"
): Promise<boolean> {
  const shallow = await isShallowRepository(execFileImpl, cwd);
  if (!shallow) return false;

  try {
    await execFileImpl("git", ["fetch", "--unshallow", gitRemote], {
      timeout: 60_000,
      cwd,
    });
    return true;
  } catch (error: unknown) {
    logger.warn('[autoUpdate] unshallow fetch failed', error);
    return false;
  }
}

export function buildNpmUpdateScript(latest: string): string {
  return [
    "set -eu",
    `npm install -g ZavorthGateway@${latest} --ignore-scripts --legacy-peer-deps`,
    "if command -v pm2 >/dev/null 2>&1; then",
    "  pm2 restart ZavorthGateway || true",
    "fi",
    `echo "[AutoUpdate] Successfully updated to v${latest}."`,
  ].join("\n");
}

export function buildSourceUpdateScript(latest: string, gitRemote = "origin"): string {
  const targetTag = latest.startsWith("v") ? latest : `v${latest}`;

  return [
    "set -eu",
    'if [ -n "$(git status --porcelain)" ]; then',
    '  echo "[AutoUpdate] Refusing update: git worktree has local changes. Commit or clean worktree before updating." >&2',
    "  exit 1",
    "fi",
    'if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then',
    `  echo "[AutoUpdate] Shallow repository detected; unshallowing from ${gitRemote}..."`,
    `  git fetch --unshallow ${shellQuote(gitRemote)} 2>/dev/null || true`,
    "fi",
    `git fetch --tags ${shellQuote(gitRemote)}`,
    `if ! git rev-parse -q --verify "refs/tags/${targetTag}" >/dev/null 2>&1; then`,
    `  echo "[AutoUpdate] Tag ${targetTag} not found." >&2`,
    "  exit 1",
    "fi",
    'backup_branch="pre-update/$(git rev-parse --short HEAD)-$(date +%Y%m%d-%H%M%S)"',
    'git branch "$backup_branch" 2>/dev/null || true',
    `git checkout "${targetTag}"`,
    "npm install --legacy-peer-deps",
    "node scripts/sync-env.mjs 2>/dev/null || true",
    "npm run build",
    "if command -v pm2 >/dev/null 2>&1; then",
    "  pm2 restart ZavorthGateway --update-env || true",
    "fi",
    `echo "[AutoUpdate] Successfully updated to ${targetTag}."`,
  ].join("\n");
}

export function buildDockerComposeUpdateScript({
  latest,
  config,
  composeCommand,
}: {
  latest: string;
  config: AutoUpdateConfig;
  composeCommand: ComposeCommand;
}): string {
  const targetTag = latest.startsWith("v") ? latest : `v${latest}`;
  const composeInvocation =
    composeCommand === "docker compose"
      ? 'docker compose -f "$COMPOSE_FILE" up -d --build "$SERVICE"'
      : 'docker-compose -f "$COMPOSE_FILE" up -d --build "$SERVICE"';
  const patchLines = config.patchCommits.length
    ? [`git cherry-pick --keep-redundant-commits ${config.patchCommits.map(shellQuote).join(" ")}`]
    : [];

  return [
    "set -eu",
    'export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"',
    `REPO_DIR=${shellQuote(config.repoDir)}`,
    `COMPOSE_FILE=${shellQuote(config.composeFile)}`,
    `PROFILE=${shellQuote(config.composeProfile)}`,
    `SERVICE=${shellQuote(config.composeService)}`,
    `REMOTE=${shellQuote(config.gitRemote)}`,
    `TARGET_TAG=${shellQuote(targetTag)}`,
    'cd "$REPO_DIR"',
    'git config --global --add safe.directory "$REPO_DIR" >/dev/null 2>&1 || true',
    'if [ -n "$(git status --porcelain)" ]; then',
    '  echo "[AutoUpdate] Refusing update: git worktree has local changes. Commit or clean worktree before updating." >&2',
    "  exit 1",
    "fi",
    'if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then',
    '  echo "[AutoUpdate] Shallow repository detected; unshallowing from $REMOTE..."',
    '  git fetch --unshallow "$REMOTE" 2>/dev/null || true',
    "fi",
    'git fetch --tags "$REMOTE"',
    'if ! git rev-parse -q --verify "refs/tags/$TARGET_TAG" >/dev/null 2>&1; then',
    '  echo "[AutoUpdate] Tag $TARGET_TAG not found on remote $REMOTE." >&2',
    "  exit 1",
    "fi",
    'backup_branch="autoupdate/pre-${TARGET_TAG#v}-$(date +%Y%m%d-%H%M%S)"',
    'git branch "$backup_branch" >/dev/null 2>&1 || true',
    'git checkout -B "autoupdate/${TARGET_TAG#v}" "$TARGET_TAG"',
    ...patchLines,
    'export COMPOSE_PROFILES="$PROFILE"',
    composeInvocation,
    `echo "[AutoUpdate] Successfully switched to ${targetTag} via ${composeCommand}."`,
  ].join("\n");
}

export interface LaunchAutoUpdateOptions {
  latest: string;
  env?: NodeJS.ProcessEnv;
  execFileImpl?: ExecFileLike;
  spawnImpl?: SpawnLike;
  existsImpl?: (targetPath: string) => Promise<boolean>;
  supervisor?: ZavorthResilientUpdateSupervisor;
  criticalSnapshotFiles?: string[];
}

export async function launchAutoUpdate({
  latest,
  env = process.env,
  execFileImpl = execFileAsync,
  spawnImpl = spawn,
  existsImpl = pathExists,
  supervisor,
  criticalSnapshotFiles,
}: LaunchAutoUpdateOptions): Promise<AutoUpdateLaunchResult> {
  const config = getAutoUpdateConfig(env);
  const validation = await validateAutoUpdateRuntime(config, execFileImpl, existsImpl);

  if (!validation.supported) {
    return {
      started: false,
      channel: config.mode,
      logPath: config.logPath,
      composeCommand: validation.composeCommand,
      error: validation.reason || "Auto-update runtime is not available.",
    };
  }

  // Preflight worktree hygiene check for git-based updates
  if (config.mode === "source" || config.mode === "docker-compose") {
    const isClean = await isWorktreeClean(execFileImpl, config.repoDir);
    if (!isClean) {
      return {
        started: false,
        channel: config.mode,
        logPath: config.logPath,
        composeCommand: validation.composeCommand,
        error: "Refusing update: git worktree has uncommitted local changes.",
      };
    }

    // Unshallow clone if running in shallow container / CI environment
    await unshallowRepositoryIfNeeded(execFileImpl, config.repoDir, config.gitRemote);
  }

  // Preflight critical snapshot via ZavorthResilientUpdateSupervisor
  const updateSupervisor = supervisor ?? new ZavorthResilientUpdateSupervisor({ baseDir: config.repoDir });
  try {
    await updateSupervisor.createPreflightSnapshot(criticalSnapshotFiles ?? [".env", "package.json"]);
  } catch (error: unknown) {
    logger.warn('[autoUpdate] Pre-flight snapshot warning', error);
  }

  const script =
    config.mode === "docker-compose"
      ? buildDockerComposeUpdateScript({
          latest,
          config,
          composeCommand: validation.composeCommand || "docker-compose",
        })
      : config.mode === "source"
        ? buildSourceUpdateScript(latest, config.gitRemote)
        : buildNpmUpdateScript(latest);

  mkdirSync(path.dirname(config.logPath), { recursive: true });
  const logFd = openSync(config.logPath, "a");
  const child = spawnImpl("sh", ["-lc", script], {
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: { ...process.env, ...env },
  });
  closeSync(logFd);
  child.unref();

  return {
    started: true,
    channel: config.mode,
    logPath: config.logPath,
    composeCommand: validation.composeCommand,
  };
}

export interface ResilientAutoUpdateOptions {
  targetVersion: string;
  repoDir?: string;
  gitRemote?: string;
  supervisor?: ZavorthResilientUpdateSupervisor;
  criticalSnapshotFiles?: string[];
  execFileImpl?: ExecFileLike;
  applyFn?: () => Promise<{ ok: boolean; newVersion?: string; error?: string }>;
  healthChecks?: Array<() => Promise<{ name: string; ok: boolean; message?: string }>>;
}

export interface ResilientAutoUpdateResult {
  success: boolean;
  applied: boolean;
  previousVersion: string;
  targetVersion: string;
  snapshotId: string | null;
  rolledBack: boolean;
  health?: ZavorthHealthCheckResult;
  error?: string;
}

export async function executeResilientAutoUpdate(
  options: ResilientAutoUpdateOptions
): Promise<ResilientAutoUpdateResult> {
  const repoDir = options.repoDir || process.cwd();
  const execFileImpl = options.execFileImpl || execFileAsync;
  const supervisor =
    options.supervisor ||
    new ZavorthResilientUpdateSupervisor({
      baseDir: repoDir,
      currentVersion: process.env.npm_package_version || "2.0.0",
    });

  // 1. Hygiene check
  const isClean = await isWorktreeClean(execFileImpl, repoDir);
  if (!isClean) {
    return {
      success: false,
      applied: false,
      previousVersion: process.env.npm_package_version || "2.0.0",
      targetVersion: options.targetVersion,
      snapshotId: null,
      rolledBack: false,
      error: "Refusing update: git worktree has uncommitted local changes.",
    };
  }

  // 2. Unshallow if needed
  await unshallowRepositoryIfNeeded(execFileImpl, repoDir, options.gitRemote || "origin");

  // 3. Execution with preflight snapshot and automatic rollback on health or application failure
  const execution = await supervisor.executeResilientUpdate(
    {
      targetVersion: options.targetVersion,
      autoRollbackOnError: true,
      criticalFiles: options.criticalSnapshotFiles || [".env", "package.json"],
    },
    {
      applyFn: options.applyFn
        ? async () => {
            const res = await options.applyFn!();
            return {
              ok: res.ok,
              newVersion: res.newVersion || options.targetVersion,
              error: res.error,
            };
          }
        : undefined,
      healthChecks: options.healthChecks,
    }
  );

  return {
    success: execution.ok,
    applied: execution.applied,
    previousVersion: execution.previousVersion,
    targetVersion: execution.newVersion,
    snapshotId: execution.snapshotId,
    rolledBack: !!execution.rolledBack,
    health: execution.health,
    error: execution.ok ? undefined : execution.message,
  };
}

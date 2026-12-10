import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CockpitDatabase } from './CockpitDatabase.js';
import type { CockpitAdapterResult } from './CockpitSessionBranchAdapter.js';
import { logger } from '../../../../logger.js';

export type UpdateChannel = 'stable' | 'extended-stable' | 'beta' | 'dev';

export type UpdateGitStatus = {
  readonly branch: string | null;
  readonly headSha: string | null;
  readonly dirty: boolean;
};

export type UpdateRunRecordSummary = {
  readonly runId: string;
  readonly ok: boolean;
  readonly status: 'succeeded' | 'failed' | 'skipped';
  readonly channel: UpdateChannel;
  readonly targetVersion: string;
  readonly completedAt: number;
  readonly reason?: string;
  readonly message: string;
};

export type UpdateStatusSnapshot = {
  readonly currentVersion: string;
  readonly latestVersion: string;
  readonly updateAvailable: boolean;
  readonly channel: UpdateChannel;
  readonly lastCheckedAt: number | null;
  readonly running: boolean;
  readonly runnerAvailable: boolean;
  readonly feedConfigured: boolean;
  readonly statusText: string;
  readonly git: UpdateGitStatus | null;
  readonly lastRun: UpdateRunRecordSummary | null;
};

export interface CockpitUpdateAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly currentVersion?: string;
  readonly packageJsonPath?: string;
  readonly repoRoot?: string;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly canRunUpdate?: () => { readonly allowed: boolean; readonly code?: string; readonly message?: string };
  readonly checkLatestRelease?: (channel: UpdateChannel) => Promise<{
    readonly latestVersion: string;
    readonly updateAvailable: boolean;
    readonly notes?: string;
  }>;
  readonly executeUpdate?: (
    channel: UpdateChannel,
    targetVersion: string,
  ) => Promise<{
    readonly ok: boolean;
    readonly code?: string;
    readonly message: string;
    readonly installedVersion?: string;
  }>;
}

const SINGLETON_ROW_ID = 'default';

function readPackageJsonVersion(packageJsonPath?: string): string {
  const candidates = packageJsonPath
    ? [packageJsonPath]
    : [path.join(process.cwd(), 'package.json')];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { version?: unknown };
        if (typeof parsed.version === 'string' && parsed.version.trim()) {
          return parsed.version.trim();
        }
      }
    } catch (error) { logger.debug('Unreadable package manifest yields to fallback version probe.', error); }
  }
  return '0.1.0';
}

function probeGitWorkspaceStatus(repoRoot: string): UpdateGitStatus | null {
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2_000,
    }).trim();
    const headSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2_000,
    }).trim();
    const statusOut = execFileSync('git', ['status', '--porcelain'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2_000,
    }).trim();
    if (!branch && !headSha) return null;
    return {
      branch: branch || null,
      headSha: headSha || null,
      dirty: statusOut.length > 0,
    };
  } catch {
    return null;
  }
}

function isTruthyEnv(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Canonical SQLite-backed update status, release feed probe, and self-update admission adapter.
 */
export class CockpitUpdateAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #packageJsonPath?: string;
  readonly #explicitVersion?: string;
  readonly #repoRoot: string;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #canRunUpdate?: CockpitUpdateAdapterDeps['canRunUpdate'];
  readonly #checkLatestRelease?: CockpitUpdateAdapterDeps['checkLatestRelease'];
  readonly #executeUpdate?: CockpitUpdateAdapterDeps['executeUpdate'];
  #installedVersionOverride: string | null = null;

  constructor(deps: CockpitUpdateAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#explicitVersion = deps.currentVersion?.trim() || undefined;
    this.#packageJsonPath = deps.packageJsonPath;
    this.#repoRoot = deps.repoRoot ?? process.cwd();
    this.#sendEvent = deps.sendEvent;
    this.#canRunUpdate = deps.canRunUpdate;
    this.#checkLatestRelease = deps.checkLatestRelease;
    this.#executeUpdate = deps.executeUpdate;
    this.#ensureRow();
  }

  getStatus(): CockpitAdapterResult<UpdateStatusSnapshot> {
    return { ok: true, result: this.#buildSnapshot() };
  }

  async checkUpdate(channel?: UpdateChannel): Promise<CockpitAdapterResult<UpdateStatusSnapshot>> {
    const currentRow = this.#ensureRow();
    const targetChannel = channel ?? currentRow.channel;
    const currentVersion = this.#resolveCurrentVersion();
    const nowMs = this.#now();

    let latestVersion = currentVersion;
    let updateAvailable = false;
    let statusText = 'No external release feed configured; local version verified.';

    if (this.#checkLatestRelease) {
      try {
        const probed = await this.#checkLatestRelease(targetChannel);
        latestVersion = probed.latestVersion;
        updateAvailable = probed.updateAvailable;
        statusText = probed.updateAvailable
          ? `Update available: ${probed.latestVersion}`
          : probed.notes || 'Up to date';
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Release feed check failed.';
        return { ok: false, code: 'update_check_failed', message };
      }
    }

    this.#db.db
      .prepare(
        `UPDATE cockpit_update_state
         SET channel = ?, latest_version = ?, update_available = ?, last_checked_at = ?, status_text = ?, updated_at = ?
         WHERE id = ?;`,
      )
      .run(
        targetChannel,
        latestVersion,
        updateAvailable ? 1 : 0,
        nowMs,
        statusText,
        nowMs,
        SINGLETON_ROW_ID,
      );

    const snapshot = this.#buildSnapshot();
    this.#sendEvent?.('update.status', snapshot);
    return { ok: true, result: snapshot };
  }

  async runUpdate(params: {
    readonly channel?: UpdateChannel;
    readonly targetVersion?: string;
  }): Promise<CockpitAdapterResult<UpdateStatusSnapshot>> {
    const currentRow = this.#ensureRow();
    if (currentRow.running) {
      return {
        ok: false,
        code: 'update_already_running',
        message: 'An update run is already in progress.',
      };
    }

    const channel = params.channel ?? currentRow.channel;
    const currentVersion = this.#resolveCurrentVersion();
    const targetVersion = params.targetVersion?.trim() || currentRow.latestVersion || currentVersion;
    const startedAt = this.#now();
    const runId = `upd-${crypto.randomUUID().slice(0, 8)}`;

    if (isTruthyEnv(process.env.ZAVORTH_NO_RESPAWN)) {
      const msg = 'Gateway cannot restart/update because ZAVORTH_NO_RESPAWN is enabled.';
      this.#recordRun({
        runId,
        ok: false,
        status: 'skipped',
        channel,
        beforeVersion: currentVersion,
        targetVersion,
        reason: 'restart_unavailable',
        message: msg,
        startedAt,
        completedAt: this.#now(),
      });
      return { ok: false, code: 'update_admission_denied', message: msg };
    }

    if (this.#canRunUpdate) {
      const admission = this.#canRunUpdate();
      if (!admission.allowed) {
        const msg = admission.message || 'Update admission denied by gateway policy.';
        const reason = admission.code || 'update_admission_denied';
        this.#recordRun({
          runId,
          ok: false,
          status: 'skipped',
          channel,
          beforeVersion: currentVersion,
          targetVersion,
          reason,
          message: msg,
          startedAt,
          completedAt: this.#now(),
        });
        return { ok: false, code: reason, message: msg };
      }
    }

    if (!this.#executeUpdate) {
      const msg = 'No self-update runner is configured or available in this gateway runtime.';
      const completedAt = this.#now();
      this.#recordRun({
        runId,
        ok: false,
        status: 'failed',
        channel,
        beforeVersion: currentVersion,
        targetVersion,
        reason: 'update_runner_unavailable',
        message: msg,
        startedAt,
        completedAt,
      });
      this.#db.db
        .prepare('UPDATE cockpit_update_state SET status_text = ?, updated_at = ? WHERE id = ?;')
        .run(msg, completedAt, SINGLETON_ROW_ID);
      const snapshot = this.#buildSnapshot();
      this.#sendEvent?.('update.status', snapshot);
      return { ok: false, code: 'update_runner_unavailable', message: msg };
    }

    this.#db.db
      .prepare('UPDATE cockpit_update_state SET running = 1, channel = ?, updated_at = ? WHERE id = ?;')
      .run(channel, startedAt, SINGLETON_ROW_ID);

    let outcome: {
      readonly ok: boolean;
      readonly code?: string;
      readonly message: string;
      readonly installedVersion?: string;
    };
    try {
      outcome = await this.#executeUpdate(channel, targetVersion);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Update execution failed unexpectedly.';
      const completedAt = this.#now();
      this.#db.db
        .prepare('UPDATE cockpit_update_state SET running = 0, status_text = ?, updated_at = ? WHERE id = ?;')
        .run(msg, completedAt, SINGLETON_ROW_ID);
      this.#recordRun({
        runId,
        ok: false,
        status: 'failed',
        channel,
        beforeVersion: currentVersion,
        targetVersion,
        reason: 'update_execution_failed',
        message: msg,
        startedAt,
        completedAt,
      });
      const snapshot = this.#buildSnapshot();
      this.#sendEvent?.('update.status', snapshot);
      return { ok: false, code: 'update_execution_failed', message: msg };
    }

    const completedAt = this.#now();
    if (outcome.ok && outcome.installedVersion?.trim()) {
      this.#installedVersionOverride = outcome.installedVersion.trim();
    }
    const nextVersion = this.#resolveCurrentVersion();
    const updateAvailable = outcome.ok ? false : currentRow.updateAvailable;
    const failureCode = outcome.code || 'update_execution_failed';

    this.#db.db
      .prepare(
        `UPDATE cockpit_update_state
         SET running = 0, channel = ?, latest_version = ?, update_available = ?, status_text = ?, updated_at = ?
         WHERE id = ?;`,
      )
      .run(
        channel,
        outcome.ok ? nextVersion : currentRow.latestVersion,
        updateAvailable ? 1 : 0,
        outcome.message,
        completedAt,
        SINGLETON_ROW_ID,
      );

    this.#recordRun({
      runId,
      ok: outcome.ok,
      status: outcome.ok ? 'succeeded' : 'failed',
      channel,
      beforeVersion: currentVersion,
      targetVersion,
      installedVersion: outcome.installedVersion,
      reason: outcome.ok ? undefined : failureCode,
      message: outcome.message,
      startedAt,
      completedAt,
    });

    const snapshot = this.#buildSnapshot();
    this.#sendEvent?.('update.status', snapshot);
    if (!outcome.ok) {
      return { ok: false, code: failureCode, message: outcome.message };
    }
    return { ok: true, result: snapshot };
  }

  #resolveCurrentVersion(): string {
    if (this.#installedVersionOverride) {
      return this.#installedVersionOverride;
    }
    return this.#explicitVersion || readPackageJsonVersion(this.#packageJsonPath);
  }

  #ensureRow(): {
    channel: UpdateChannel;
    latestVersion: string;
    updateAvailable: boolean;
    lastCheckedAt: number | null;
    running: boolean;
    statusText: string;
  } {
    const existing = this.#db.db
      .prepare('SELECT * FROM cockpit_update_state WHERE id = ?;')
      .get(SINGLETON_ROW_ID) as Record<string, unknown> | undefined;
    if (existing) {
      return {
        channel: String(existing.channel) as UpdateChannel,
        latestVersion: String(existing.latest_version),
        updateAvailable: Number(existing.update_available) === 1,
        lastCheckedAt:
          existing.last_checked_at === null || existing.last_checked_at === undefined
            ? null
            : Number(existing.last_checked_at),
        running: Number(existing.running) === 1,
        statusText: String(existing.status_text),
      };
    }

    const version = this.#resolveCurrentVersion();
    const nowMs = this.#now();
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_update_state (
          id, channel, latest_version, update_available, last_checked_at, running, status_text, updated_at
        ) VALUES (?, 'stable', ?, 0, NULL, 0, 'Up to date', ?);`,
      )
      .run(SINGLETON_ROW_ID, version, nowMs);

    return {
      channel: 'stable',
      latestVersion: version,
      updateAvailable: false,
      lastCheckedAt: null,
      running: false,
      statusText: 'Up to date',
    };
  }

  #recordRun(input: {
    readonly runId: string;
    readonly ok: boolean;
    readonly status: 'succeeded' | 'failed' | 'skipped';
    readonly channel: UpdateChannel;
    readonly beforeVersion: string;
    readonly targetVersion: string;
    readonly installedVersion?: string;
    readonly reason?: string;
    readonly message: string;
    readonly startedAt: number;
    readonly completedAt: number;
  }): void {
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_update_runs (
          run_id, ok, status, channel, before_version, target_version, installed_version,
          reason, message, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        input.runId,
        input.ok ? 1 : 0,
        input.status,
        input.channel,
        input.beforeVersion,
        input.targetVersion,
        input.installedVersion ?? null,
        input.reason ?? null,
        input.message,
        input.startedAt,
        input.completedAt,
      );
  }

  #readLastRun(): UpdateRunRecordSummary | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_update_runs ORDER BY completed_at DESC LIMIT 1;')
      .get() as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      runId: String(row.run_id),
      ok: Number(row.ok) === 1,
      status: String(row.status) as UpdateRunRecordSummary['status'],
      channel: String(row.channel) as UpdateChannel,
      targetVersion: String(row.target_version),
      completedAt: Number(row.completed_at),
      ...(row.reason !== null && row.reason !== undefined ? { reason: String(row.reason) } : {}),
      message: String(row.message),
    };
  }

  #buildSnapshot(): UpdateStatusSnapshot {
    const row = this.#ensureRow();
    const currentVersion = this.#resolveCurrentVersion();
    const git = probeGitWorkspaceStatus(this.#repoRoot);
    return {
      currentVersion,
      latestVersion: row.latestVersion,
      updateAvailable: row.updateAvailable,
      channel: row.channel,
      lastCheckedAt: row.lastCheckedAt,
      running: row.running,
      runnerAvailable: Boolean(this.#executeUpdate),
      feedConfigured: Boolean(this.#checkLatestRelease),
      statusText: row.statusText,
      git,
      lastRun: this.#readLastRun(),
    };
  }
}

import { CONTRACTS } from '../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ConfigAuditLedger } from './configAuditLedger.js';

/**
 * Out-of-band config change detector.
 *
 * The ConfigAuditLedger records every change that flows through governed
 * channels. A direct edit to cli-config.json (text editor, script, anything
 * outside Zavorth) bypasses those channels — this watcher closes that gap by
 * remembering the last known checksum of the config file and flagging any
 * drift it did not produce itself.
 *
 * Usage contract: governed writers call markWritten() AFTER a successful
 * write; any reader (config.isolation.status, config.audit) calls
 * detectExternalChange() to learn whether the file moved behind the
 * governance layer between writes.
 */

export const CONFIG_WATCH_CONTRACT_VERSION = CONTRACTS.CONFIG_WATCH;

export type ExternalConfigChange = {
  detected: boolean;
  lastKnownChecksum: string;
  currentChecksum: string;
  rule: string;
  reason: string;
};

export type ConfigWatchOptions = {
  projectRoot?: string;
  configFile?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;
};

const WATCH_STATE_VERSION = CONFIG_WATCH_CONTRACT_VERSION;
const NO_BASELINE = 'no-baseline';

function watchStateFile(projectRoot: string): string {
  return path.join(projectRoot, 'data', 'runtime', 'policy', 'config-watch-state.json');
}

function configFilePath(projectRoot: string, override?: string): string {
  return override || path.join(projectRoot, '.zavorth', 'cli-config.json');
}

function checksumOf(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

export class ConfigWatchService {
  private readonly projectRoot: string;
  private readonly configFile: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;

  constructor(options: ConfigWatchOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.configFile = configFilePath(this.projectRoot, options.configFile);
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
    };
  }

  public getConfigPath(): string {
    return this.configFile;
  }

  private currentChecksum(): string {
    try {
      if (!this.fsImpl.existsSync(this.configFile)) {
        return checksumOf('');
      }
      return checksumOf(this.fsImpl.readFileSync(this.configFile, 'utf8'));
    } catch {
      return checksumOf('');
    }
  }

  private readState(): { hasBaseline: boolean; lastKnownChecksum: string } {
    const file = watchStateFile(this.projectRoot);
    try {
      if (!this.fsImpl.existsSync(file)) {
        return { hasBaseline: false, lastKnownChecksum: NO_BASELINE };
      }
      const parsed = JSON.parse(this.fsImpl.readFileSync(file, 'utf8')) as { version?: string; lastKnownChecksum?: string };
      if (parsed.version !== WATCH_STATE_VERSION || typeof parsed.lastKnownChecksum !== 'string') {
        return { hasBaseline: false, lastKnownChecksum: NO_BASELINE };
      }
      return { hasBaseline: true, lastKnownChecksum: parsed.lastKnownChecksum };
    } catch {
      return { hasBaseline: false, lastKnownChecksum: NO_BASELINE };
    }
  }

  private writeState(lastKnownChecksum: string): void {
    const file = watchStateFile(this.projectRoot);
    this.fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    const payload = { version: WATCH_STATE_VERSION, updatedAt: this.now().toISOString(), lastKnownChecksum };
    const temporaryPath = `${file}.${process.pid}.tmp`;
    this.fsImpl.writeFileSync(temporaryPath, JSON.stringify(payload, null, 2));
    this.fsImpl.renameSync(temporaryPath, file);
  }

  /**
   * Called by governed writers after a successful write. Re-baselines the
   * checksum so their own change is not flagged as external.
   */
  public markWritten(): void {
    this.writeState(this.currentChecksum());
  }

  /**
   * Detects drift AND records it in the tamper-evident ledger, so external
   * edits leave an audit trail the same way governed writes do. Re-baselines
   * the checksum, so one external change produces exactly one audit entry.
   */
  public detectAndRecordExternalChange(input: {
    ledger: ConfigAuditLedger;
    actorId?: string | null;
    sourceSurface?: string | null;
  }): ExternalConfigChange & { recorded: boolean } {
    const change = this.detectExternalChange();
    if (!change.detected) {
      return { ...change, recorded: false };
    }
    const entry = input.ledger.append({
      eventType: 'config.external.detected',
      field: this.configFile,
      channel: 'system',
      origin: 'system',
      actorId: input.actorId ?? null,
      sourceSurface: input.sourceSurface ?? null,
      reason: change.reason,
    });
    return { ...change, recorded: Boolean(entry.entryHash) };
  }

  /**
   * Detects drift: the config file checksum differs from the last checksum a
   * governed writer recorded. First observation (no baseline yet) adopts the
   * current state without flagging — history starts now.
   */
  public detectExternalChange(): ExternalConfigChange {
    const current = this.currentChecksum();
    const state = this.readState();
    if (!state.hasBaseline) {
      this.writeState(current);
      return {
        detected: false,
        lastKnownChecksum: state.lastKnownChecksum,
        currentChecksum: current,
        rule: 'config-watch/baseline-adopted',
        reason: 'No prior baseline; current state adopted as the starting point.',
      };
    }
    if (current === state.lastKnownChecksum) {
      return {
        detected: false,
        lastKnownChecksum: state.lastKnownChecksum,
        currentChecksum: current,
        rule: 'config-watch/unchanged',
        reason: 'Config file matches the last governed write.',
      };
    }
    this.writeState(current);
    return {
      detected: true,
      lastKnownChecksum: state.lastKnownChecksum,
      currentChecksum: current,
      rule: 'config-watch/external-change',
      reason: 'Config file changed outside the governed channels since the last governed write.',
    };
  }
}

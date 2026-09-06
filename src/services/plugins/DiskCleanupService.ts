
import fs from 'fs';
import path from 'path';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';

export interface CleanupRule {
  id: string;
  name: string;
  pattern: string;
  max_age_days: number;
  max_size_mb: number;
  directories: string[];
  dry_run: boolean;
  enabled: boolean;
}

export interface CleanupResult {
  files_removed: number;
  bytes_freed: number;
  errors: string[];
  details: Array<{ path: string; size: number; reason: string }>;
}

export interface CleanupChallenge {
  ruleId: string;
  challenge: string;
  files: number;
  bytes: number;
  createdAt: number;
  expiresAt: number;
}

export class DiskCleanupService {
  private readonly storageDir: string;
  private readonly projectRoot: string;
  private rules: CleanupRule[] = [];
  private readonly challenges = new Map<string, CleanupChallenge>();

  constructor(options?: { storageDir?: string; projectRoot?: string }) {
    this.projectRoot = path.resolve(options?.projectRoot || process.cwd());
    this.storageDir = options?.storageDir || path.join(this.projectRoot, 'data', 'runtime', 'disk-cleanup');
    this.ensureStorageDir();
    this.initDefaultRules();
  }

  private ensureStorageDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private initDefaultRules(): void {
    this.rules = [
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      { id: 'temp_files', name: 'Temporary files', pattern: '*.tmp,*.temp,*.bak', max_age_days: 7, max_size_mb: 100, directories: [path.join(process.cwd(), 'data', 'runtime', 'temp'), require('os').tmpdir()], dry_run: false, enabled: true },
      { id: 'screenshots', name: 'Old screenshots', pattern: 'screenshot_*.png', max_age_days: 30, max_size_mb: 500, directories: [path.join(process.cwd(), 'data', 'runtime', 'playwright'), path.join(process.cwd(), 'data', 'runtime', 'computer-use')], dry_run: false, enabled: true },
      { id: 'logs_old', name: 'Old logs', pattern: '*.log', max_age_days: 14, max_size_mb: 200, directories: [path.join(process.cwd(), 'data', 'runtime', 'logs')], dry_run: false, enabled: true },
      { id: 'cache', name: 'Search cache', pattern: 'search_*.json,contents_*.json', max_age_days: 3, max_size_mb: 100, directories: [path.join(process.cwd(), 'data', 'runtime', 'exa-cache'), path.join(process.cwd(), 'data', 'runtime', 'search-cache')], dry_run: false, enabled: true },
      { id: 'otel_exports', name: 'OTEL exports', pattern: 'export_*.json', max_age_days: 7, max_size_mb: 200, directories: [path.join(process.cwd(), 'data', 'runtime', 'otel')], dry_run: false, enabled: true },
      { id: 'ocr_temp', name: 'OCR temp', pattern: 'page-*.png,*.png', max_age_days: 1, max_size_mb: 100, directories: [path.join(process.cwd(), 'data', 'runtime', 'ocr_temp')], dry_run: false, enabled: true },
      { id: 'node_modules_cache', name: 'npm/yarn cache', pattern: '_cacache,*.tgz', max_age_days: 30, max_size_mb: 500, directories: [path.join(process.cwd(), 'node_modules', '.cache')], dry_run: false, enabled: true },
    ];
  }

  public scan(ruleId?: string): string {
    const rules = ruleId ? this.rules.filter((r) => r.id === ruleId) : this.rules.filter((r) => r.enabled);
    if (rules.length === 0) return 'No rules found.';

    let totalSize = 0;
    let totalFiles = 0;
    const lines: string[] = ['Cleanup scan:', ''];

    for (const rule of rules) {
      const icon = rule.dry_run ? 'ðŸ”' : 'ðŸ§¹';
      let ruleSize = 0;
      let ruleFiles = 0;

      for (const dir of rule.directories) {
        if (!fs.existsSync(dir)) continue;

        const files = this.listFiles(dir);
        const patterns = rule.pattern.split(',').map((p) => p.trim());
        const maxAge = rule.max_age_days * 86400000;

        for (const file of files) {
          try {
            const stat = fs.statSync(file);
            const age = Date.now() - stat.mtimeMs;
            const matchesPattern = patterns.some((p) => this.matchGlob(path.basename(file), p));

            if (matchesPattern && age > maxAge) {
              ruleSize += stat.size;
              ruleFiles++;
            }
          } catch (error: unknown) {/* ignore */ logger.warn('[Disk Cleanup] filesystem operation failed', error); }
        }
      }

      const sizeMb = ruleSize / 1024 / 1024;
      const withinLimit = sizeMb <= rule.max_size_mb;
      lines.push(`${icon} ${rule.name}: ${ruleFiles} files, ${sizeMb.toFixed(1)}MB${withinLimit ? '' : ' âš ï¸ above limit'}`);
      totalSize += ruleSize;
      totalFiles += ruleFiles;
    }

    lines.push('', `Total: ${totalFiles} files, ${(totalSize / 1024 / 1024).toFixed(1)}MB potentially removable.`);
    return lines.join('\n');
  }

  public clean(ruleId?: string, options?: { challenge?: string }): CleanupResult {
    const rules = ruleId ? this.rules.filter((r) => r.id === ruleId) : this.rules.filter((r) => r.enabled && !r.dry_run);
    const result: CleanupResult = { files_removed: 0, bytes_freed: 0, errors: [], details: [] };

    for (const rule of rules) {
      // Destructive runs on a specific rule require a fresh one-time challenge
      // bound to the exact candidate set.
      if (options?.challenge !== undefined || ruleId) {
        const recorded = this.challenges.get(rule.id);
        if (!recorded) {
          result.errors.push(`No approval challenge issued for rule ${rule.id}. Approval required before cleanup.`);
          continue;
        }
        if (recorded.expiresAt < Date.now()) {
          this.challenges.delete(rule.id);
          result.errors.push(`Approval challenge for rule ${rule.id} expired; request a new one.`);
          continue;
        }
        if (options?.challenge !== recorded.challenge) {
          result.errors.push(`Approval challenge does not match for rule ${rule.id}; the candidate set may have changed.`);
          continue;
        }
      }

      const candidates = this.collectCandidates(rule);
      const recordedSet = this.challenges.get(rule.id);
      if (recordedSet && options?.challenge === recordedSet.challenge) {
        const currentSignature = candidates
          .map((entry) => `${entry.path}:${entry.size}`)
          .sort()
          .join('|');
        const approvedSignature = recordedSet.challenge.split(':').slice(4).join(':');
        if (currentSignature !== approvedSignature) {
          result.errors.push(`Candidate set for rule ${rule.id} no longer matches the approved challenge; nothing was deleted.`);
          this.challenges.delete(rule.id);
          continue;
        }
      }

      for (const candidate of candidates) {
        try {
          fs.unlinkSync(candidate.path);
          result.files_removed++;
          result.bytes_freed += candidate.size;
          result.details.push({ path: candidate.path, size: candidate.size, reason: `${rule.name}: approved` });
        } catch (error: unknown) {
          const err = asErrorLike(error);
          result.errors.push(`${candidate.path}: ${error instanceof Error ? err.message : String(error)}`);
        }
      }
      if (recordedSet && options?.challenge === recordedSet.challenge) {
        // One-time: the challenge is consumed by a successful run.
        this.challenges.delete(rule.id);
      }
    }

    return result;
  }

  public addRule(rule: Omit<CleanupRule, 'id'>): string {
    // Security boundary: custom rules may only target Zavorth-owned storage
    // under the project root (data/, node_modules/.cache). Allowing arbitrary
    // roots would let a prompt or plugin wipe user files under the guise of
    // "cleanup". The project root itself is always forbidden.
    const allowedRoots = [
      path.resolve(this.projectRoot, 'data'),
      path.resolve(this.projectRoot, 'node_modules', '.cache'),
      path.resolve(this.storageDir),
    ];

    for (const rawDir of rule.directories) {
      const resolved = path.resolve(rawDir);
      const insideAllowed = allowedRoots.some((root) => resolved === root || resolved.startsWith(root + path.sep));
      if (!insideAllowed) {
        return `Error: cleanup directories must live inside Zavorth-owned storage (${allowedRoots.join(', ')}). Rejected: ${resolved}`;
      }
      if (resolved === path.resolve(this.projectRoot)) {
        return `Error: refusing to register a cleanup rule over the project root: ${resolved}`;
      }
    }

    const id = `rule_${Date.now()}`;
    this.rules.push({ ...rule, id });
    return `Rule "${rule.name}" added. ID: ${id}`;
  }

  /**
   * One-time approval challenge for a destructive clean run. The challenge
   * binds to the exact candidate set: if files change between challenge and
   * execution, the clean is invalidated instead of deleting a moving target.
   */
  public createCleanupChallenge(ruleId: string, ttlMs = 5 * 60_000): CleanupChallenge {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (!rule) {
      throw new Error(`Cleanup rule not found: ${ruleId}`);
    }
    const candidates = this.collectCandidates(rule);
    const bytes = candidates.reduce((sum, entry) => sum + entry.size, 0);
    const challenge = `clean:${ruleId}:${candidates.length}:${bytes}:${candidates
      .map((entry) => `${entry.path}:${entry.size}`)
      .sort()
      .join('|')}`;
    const entry: CleanupChallenge = {
      ruleId,
      challenge,
      files: candidates.length,
      bytes,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    };
    this.challenges.set(ruleId, entry);
    return entry;
  }

  private collectCandidates(rule: CleanupRule): Array<{ path: string; size: number }> {
    const candidates: Array<{ path: string; size: number }> = [];
    const patterns = rule.pattern.split(',').map((p) => p.trim());
    const maxAge = rule.max_age_days * 86400000;
    for (const dir of rule.directories) {
      if (!fs.existsSync(dir)) continue;
      for (const file of this.listFiles(dir)) {
        try {
          const stat = fs.statSync(file);
          const age = Date.now() - stat.mtimeMs;
          if (patterns.some((p) => this.matchGlob(path.basename(file), p)) && age > maxAge && stat.size <= rule.max_size_mb * 1024 * 1024) {
            candidates.push({ path: file, size: stat.size });
          }
        } catch (error: unknown) {/* ignore */ logger.warn('[Disk Cleanup] filesystem operation failed', error); }
      }
    }
    return candidates;
  }

  public toggleRule(ruleId: string, enabled: boolean): string {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (!rule) return `Rule "${ruleId}" not found.`;
    rule.enabled = enabled;
    return `Rule "${rule.name}" ${enabled ? 'enabled' : 'disabled'}.`;
  }

  public listRules(): string {
    const lines: string[] = ['Cleanup rules:'];
    for (const rule of this.rules) {
      const status = rule.enabled ? '[on]' : '[off]';
      const dry = rule.dry_run ? ' [DRY RUN]' : '';
      lines.push(`  ${status} ${rule.id}: ${rule.name}${dry} â€” ${rule.pattern} (>${rule.max_age_days}d) â€” APPROVAL REQUIRED before deletion`);
    }
    return lines.join('\n');
  }

  public getUsage(): string {
    const dataDir = path.join(process.cwd(), 'data', 'runtime');
    if (!fs.existsSync(dataDir)) return 'Directory data/runtime not found.';

    const dirs = fs.readdirSync(dataDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    const lines: string[] = ['Disk usage (data/runtime):'];

    let totalSize = 0;
    for (const dir of dirs) {
      const dirPath = path.join(dataDir, dir.name);
      const size = this.getDirSize(dirPath);
      totalSize += size;
      const sizeMb = size / 1024 / 1024;
      if (sizeMb > 0.1) {
        lines.push(`  ${dir.name}: ${sizeMb.toFixed(1)}MB`);
      }
    }

    lines.push('', `Total: ${(totalSize / 1024 / 1024).toFixed(1)}MB`);
    return lines.join('\n');
  }

  public getStats(): string {
    const enabled = this.rules.filter((rule) => rule.enabled).length;
    const dryRun = this.rules.filter((rule) => rule.dry_run).length;
    return [
      'Disk cleanup statistics:',
      `  Rules: ${this.rules.length}`,
      `  Enabled: ${enabled}`,
      `  Dry run: ${dryRun}`,
      '',
      this.getUsage(),
    ].join('\n');
  }

  private listFiles(dir: string): string[] {
    const results: string[] = [];
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isFile()) results.push(fullPath);
        else if (entry.isDirectory() && !entry.name.startsWith('.')) results.push(...this.listFiles(fullPath));
      }
    } catch (error: unknown) {/* ignore */ logger.warn('[Disk Cleanup] filesystem operation failed', error); }
    return results;
  }

  private getDirSize(dir: string): number {
    let size = 0;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isFile()) size += fs.statSync(fullPath).size;
        else if (entry.isDirectory()) size += this.getDirSize(fullPath);
      }
    } catch (error: unknown) {/* ignore */ logger.warn('[Disk Cleanup] filesystem operation failed', error); }
    return size;
  }

  private matchGlob(filename: string, pattern: string): boolean {
    // Escape first, then widen wildcards: '*' becomes '.*'. The escaped-dot
    // placeholder is restored after so '\.' never widens into '.*'.
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '@@STAR@@')
      .replace(/\\\./g, '\\.')
      .replace(/@@STAR@@/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(filename);
  }
}

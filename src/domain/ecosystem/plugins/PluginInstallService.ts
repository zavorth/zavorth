/**
 * Native plugin installer. Sources:
 * - catalog: delegated to SkillInstallPipelineService (preview/apply with consent).
 * - github: git clone/pull into the user plugins dir, manifest validated.
 * - local: local directory copy into the user plugins dir, manifest validated.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { PluginManifestValidator, type PluginManifest } from '../plugin-sdk/manifest.js';
import { SkillInstallPipelineService } from '../application/SkillInstallPipelineService.js';
import { PluginOsTelemetryService } from '../application/PluginOsTelemetryService.js';
import { PluginCatalogService } from './PluginCatalogService.js';

export type PluginSpec =
  | { kind: 'catalog'; id: string }
  | { kind: 'github'; repo: string; ref?: string }
  | { kind: 'local'; path: string };

export type PluginInstallOptions = {
  consent?: boolean;
  /** Explicit operator approval required before executing package.json build scripts (fail-closed). */
  allowBuildScripts?: boolean;
};

export type PluginInstallResult = {
  ok: boolean;
  name: string;
  installedPath: string | null;
  manifest?: PluginManifest;
  warnings: string[];
  notes: string[];
};

export class PluginInstallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PluginInstallError';
  }
}

export type PluginInstallServiceOptions = {
  projectRoot?: string;
  telemetry?: PluginOsTelemetryService;
};

type PackageJson = {
  scripts?: Record<string, string>;
};

export class PluginInstallService {
  private readonly projectRoot: string;
  private readonly catalog: PluginCatalogService;
  private readonly pipeline: SkillInstallPipelineService;
  private readonly telemetry: PluginOsTelemetryService;

  constructor(options: PluginInstallServiceOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.catalog = new PluginCatalogService({ projectRoot: this.projectRoot });
    this.pipeline = new SkillInstallPipelineService({ projectRoot: this.projectRoot });
    this.telemetry = options.telemetry || new PluginOsTelemetryService({ projectRoot: this.projectRoot });
  }

  private getPluginsRoot(): string {
    const home = process.env.ZAVORTH_HOME || process.env.USERPROFILE || this.projectRoot;
    return path.join(home, '.zavorth', 'plugins');
  }

  private safeDir(baseName: string): string {
    const full = path.join(this.getPluginsRoot(), baseName);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    return full;
  }

  private downloadGit(repo: string, ref = 'main'): string {
    const target = this.safeDir(repo.replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (fs.existsSync(path.join(target, '.git'))) {
      const result = spawnSync('git', ['pull'], { cwd: target, encoding: 'utf8' });
      if (result.status !== 0) {
        throw new PluginInstallError(`git pull failed: ${String(result.stderr)}`);
      }
      return target;
    }

    const result = spawnSync('git', ['clone', '--depth', '1', '--branch', ref, repo, target], {
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      throw new PluginInstallError(`git clone failed: ${String(result.stderr)}`);
    }
    return target;
  }

  private copyLocal(source: string, name: string): string {
    const resolved = path.resolve(source);
    if (!fs.existsSync(resolved)) {
      throw new PluginInstallError(`Local plugin source missing: ${resolved}`);
    }
    const target = this.safeDir(name);
    fs.cpSync(resolved, target, { recursive: true });
    return target;
  }

  private readManifest(pluginDir: string): PluginManifest {
    for (const name of ['manifest.json', 'plugin.json', 'zavorth.plugin.json']) {
      const filePath = path.join(pluginDir, name);
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
      const validated = PluginManifestValidator.validate(raw);
      if (!validated.valid || !validated.manifest) {
        throw new PluginInstallError(`Invalid manifest: ${validated.errors.join(', ')}`);
      }
      return validated.manifest;
    }

    throw new PluginInstallError(
      `No plugin manifest found in ${pluginDir} (expected manifest.json, plugin.json or zavorth.plugin.json)`,
    );
  }

  private runHooks(pluginDir: string, allowBuildScripts: boolean): { notes: string[]; warnings: string[] } {
    const notes: string[] = [];
    const warnings: string[] = [];
    const pkgPath = path.join(pluginDir, 'package.json');
    if (!fs.existsSync(pkgPath)) return { notes, warnings };

    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageJson;
    if (!pkg.scripts || typeof pkg.scripts.build !== 'string') return { notes, warnings };

    if (!allowBuildScripts) {
      warnings.push(
        'build script skipped: explicit operator approval (allowBuildScripts=true) is required to run package build hooks.',
      );
      return { notes, warnings };
    }

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const result = spawnSync(npmCmd, ['run', 'build'], { cwd: pluginDir, encoding: 'utf8' });
    notes.push(result.status === 0 ? 'build succeeded' : `build failed: ${String(result.stderr)}`);
    return { notes, warnings };
  }

  private sandboxNote(manifest: PluginManifest | undefined): string {
    const permissions = manifest?.permissions?.length ? manifest.permissions.join(', ') : '(none)';
    return `sandbox precondition: permissions=[${permissions}]`;
  }

  /**
   * Catalog sources are often repo-relative (e.g. "skill-library/native/x").
   * Resolve them to absolute paths so the pipeline scores them as local
   * (unknown schemes are treated as untrusted remote and get denied).
   */
  private resolveEntrySource(source: string): string {
    const trimmed = String(source || '').trim();
    if (!trimmed) return trimmed;
    if (path.isAbsolute(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
    return path.resolve(this.projectRoot, trimmed);
  }

  public async install(
    spec: PluginSpec,
    options: PluginInstallOptions = {},
  ): Promise<PluginInstallResult> {
    if (spec.kind === 'catalog') {
      const entry = this.catalog.getById(spec.id);
      if (!entry) throw new PluginInstallError(`Catalog entry not found: ${spec.id}`);
      if (options.consent !== true) {
        throw new PluginInstallError(
          `Consent required to install catalog plugin "${entry.id}". Re-run with consent=true.`,
        );
      }
      const resolvedSource = this.resolveEntrySource(entry.source);
      const receipt = await this.pipeline.apply({ source: resolvedSource, consent: true });
      try {
        // Ledger/telemetry is soft-fail by design: never blocks installs.
        this.telemetry.recordEvent('catalog-apply', {
          pluginId: entry.id,
          meta: {
            channel: 'native-catalog',
            source: entry.source,
            receiptId: receipt.id,
            status: receipt.status,
            targetDir: receipt.targetDir,
          },
        });
      } catch {
        /* noop */
      }
      return {
        ok: receipt.status === 'applied' || receipt.status === 'partial',
        name: entry.name,
        installedPath: receipt.targetDir,
        warnings: [],
        notes: [
          `catalog install via pipeline: status=${receipt.status} source=${entry.source}`,
          `receipt: ${receipt.id}`,
          ...(receipt.reason ? [`reason: ${receipt.reason}`] : []),
        ],
      };
    }

    const name =
      spec.kind === 'github' ? spec.repo.split('/').slice(-1)[0] : path.basename(spec.path);
    const stagingName = `.staging-${name}-${Date.now()}`;
    const stagingDir =
      spec.kind === 'github'
        ? this.downloadGit(spec.repo, spec.ref)
        : this.copyLocal(spec.path, stagingName);

    const finalDir = spec.kind === 'github' ? stagingDir : this.safeDir(name);
    const backupDir = `${finalDir}.rollback-${Date.now()}`;
    let promoted = false;

    try {
      const manifest = this.readManifest(stagingDir);
      const hookResult = this.runHooks(stagingDir, options.allowBuildScripts === true);

      if (spec.kind === 'local') {
        if (fs.existsSync(finalDir)) {
          fs.renameSync(finalDir, backupDir);
        }
        fs.renameSync(stagingDir, finalDir);
        promoted = true;
        if (fs.existsSync(backupDir)) {
          fs.rmSync(backupDir, { recursive: true, force: true });
        }
      }

      const notes = [this.sandboxNote(manifest), ...hookResult.notes];
      return {
        ok: true,
        name,
        installedPath: finalDir,
        manifest,
        warnings: hookResult.warnings,
        notes,
      };
    } catch (error: unknown) {
      if (spec.kind === 'local') {
        if (promoted && fs.existsSync(finalDir)) {
          fs.rmSync(finalDir, { recursive: true, force: true });
        }
        if (fs.existsSync(backupDir) && !fs.existsSync(finalDir)) {
          fs.renameSync(backupDir, finalDir);
        }
        if (fs.existsSync(stagingDir)) {
          fs.rmSync(stagingDir, { recursive: true, force: true });
        }
      }
      throw error;
    }
  }

  public preview(spec: PluginSpec): PluginInstallResult {
    if (spec.kind !== 'catalog') {
      return {
        ok: false,
        name: spec.kind === 'github' ? spec.repo : spec.path,
        installedPath: null,
        warnings: ['preview available for catalog specs only; install performs full scan'],
        notes: [],
      };
    }

    const entry = this.catalog.getById(spec.id);
    if (!entry) throw new PluginInstallError(`Catalog entry not found: ${spec.id}`);
    const plan = this.pipeline.preview({ source: this.resolveEntrySource(entry.source) });
    const blocked = (plan.risks || []).some(
      (risk) => risk.severity === 'high' || risk.severity === 'critical',
    );

    return {
      ok: !blocked,
      name: entry.name,
      installedPath: null,
      warnings: blocked ? ['high-risk findings in plan; review before consent'] : [],
      notes: [
        `catalog preview: id=${entry.id} source=${entry.source} version=${entry.version}`,
        `plan trust band=${plan.trust.band}`,
      ],
    };
  }
}

export { PluginCatalogService };

/**
 * Plugin installer: conservative orchestration over desktop-install + SDK runtime.
 * Supports: catalog, github, local.
 */
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

import type { PluginManifest } from '../plugin-sdk/manifest.js';
import { PluginCatalogService, type PluginCatalogEntry } from './PluginCatalogService.js';
import { PluginManifestValidator } from '../plugin-sdk/manifest.js';
import { PluginSandbox } from '../plugin-sdk/sandbox.js';
import { resolveCatalogLocalRoot } from './plugin-catalog-local.js';

export type PluginSpec =
  | { kind: 'catalog'; name: string }
  | { kind: 'github'; repo: string; ref?: string }
  | { kind: 'local'; path: string };

export type InstallResult = {
  ok: boolean;
  name: string;
  installedPath: string;
  manifest?: PluginManifest;
  warnings: string[];
  sandboxNote: string;
};

export class PluginInstallService {
  constructor() {}

  private getHome(): string {
    return process.env.ZAVORTH_HOME || process.env.USERPROFILE || path.resolve(process.cwd(), '.zavorth');
  }

  private safeDir(pathName: string): string {
    const full = path.resolve(this.getHome(), 'plugins', pathName);
    fs.mkdirSync(path.join(full, '..'), { recursive: true });
    return full;
  }

  private downloadGit(repo: string, ref = 'main'): string {
    const target = this.safeDir(repo.replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (fs.existsSync(path.join(target, '.git'))) {
      const result = spawnSync('git', ['pull'], { cwd: target, stdio: 'pipe' });
      if (result.status !== 0) throw new Error(`git pull failed: ${String(result.stderr)}`);
      return target;
    }

    const result = spawnSync('git', ['clone', '--depth', '1', `--branch`, ref, repo, target], { stdio: 'pipe' });
    if (result.status !== 0) {
      throw new Error(`git clone failed: ${String(result.stderr)}`);
    }
    return target;
  }

  private copyLocal(source: string, name: string): string {
    const target = this.safeDir(name);
    if (!fs.existsSync(source)) throw new Error(`Local plugin source missing: ${source}`);
    fs.cpSync(source, target, { recursive: true });
    return target;
  }

  private readManifest(pluginDir: string): PluginManifest {
    for (const name of ['manifest.json', 'plugin.json', 'zavorth.plugin.json']) {
      const p = path.join(pluginDir, name);
      if (!fs.existsSync(p)) continue;
      const raw = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
      const validated = PluginManifestValidator.validate(raw);
      if (!validated.valid) throw new Error(`Invalid manifest: ${validated.errors.join(', ')}`);
      return validated.manifest;
    }

    throw new Error('No plugin manifest found (manifest.json or plugin.json rejected)');
  }

  private runHooks(pluginDir: string): string[] {
    const notes: string[] = [];
    const pkg = path.join(pluginDir, 'package.json');
    if (fs.existsSync(pkg)) {
      const pj = JSON.parse(fs.readFileSync(pkg, 'utf8')) as Record<string, unknown>;
      if (pj.scripts?.build) {
        const r = spawnSync('npm', ['run', 'build'], { cwd: pluginDir, stdio: 'pipe' });
        if (r.status !== 0) notes.push(`build failed: ${String(r.stderr)}`);
        else notes.push('build succeeded');
      }
    }
    return notes;
  }

  public install(spec: PluginSpec): InstallResult {
    const catalog = new PluginCatalogService().read();
    const warnings: string[] = [];

    let name = spec.kind === 'catalog' ? spec.name : spec.kind === 'github' ? spec.repo.split('/').slice(-1)[0] : path.basename(spec.path);
    let pluginDir = '';

    if (spec.kind === 'catalog') {
      const entry = catalog.entries.find((e) => e.name === name);
      if (!entry) throw new Error(`Catalog entry not found: ${name}`);
      pluginDir = this.downloadGit(entry.repo, entry.sha);
    } else if (spec.kind === 'github') {
      pluginDir = this.downloadGit(spec.repo, spec.ref);
    } else {
      pluginDir = this.copyLocal(String(spec.path), name);
    }

    const manifest = this.readManifest(pluginDir);
    const sandboxNote = `[sandbox-precondition] manifest perms: ${String(manifest.permissions || [])}`;

    for (const warning of this.runHooks(pluginDir)) {
      warnings.push(warning);
    }

    return {
      ok: true,
      name,
      installedPath: pluginDir,
      manifest,
      warnings,
      sandboxNote,
    };
  }

  public preview(spec: PluginSpec): InstallResult {
    const catalog = new PluginCatalogService().read();
    let name = spec.kind === 'catalog' ? spec.name : String(spec.kind);

    if (spec.kind === 'catalog') {
      const entry = catalog.entries.find((e) => e.name === name);
      if (!entry) throw new Error(`Catalog entry not found: ${name}`);
      const manifest = this.readManifest(resolveCatalogLocalRoot(entry));
      return {
        ok: true,
        name,
        installedPath: resolveCatalogLocalRoot(entry),
        manifest,
        warnings: ['catalog-preview'],
        sandboxNote: sanctuaryNote(manifest),
      };
    }

    throw new Error('Preview is catalog-only today; local/git fetch preview is on the roadmap.');
  }
}

function sanctuaryNote(manifest: PluginManifest): string {
  return `[sandbox-note] permissions requested= ${String(manifest.permissions || [])}`;
}

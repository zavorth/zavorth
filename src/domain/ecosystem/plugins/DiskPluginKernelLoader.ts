import fs from 'node:fs';
import path from 'node:path';
import {
  parseUnifiedPluginManifest,
  type ZavorthUnifiedPluginManifest,
} from './ZavorthPluginManifestContract.js';
import type { ZavorthPluginKernel } from './ZavorthPluginKernel.js';
import {
  mountValidatedDiskPlugin,
  reloadDiskPluginFromDisk,
  type ValidatedDiskPluginMountResult,
} from './BackendPluginModuleRunner.js';
import type { PluginBundleValidationIssue } from './PluginBundleValidator.js';
import { logger } from '../../../logger.js';

export interface RejectedDiskPlugin {
  readonly pluginDir: string;
  readonly issues: readonly PluginBundleValidationIssue[];
}

export interface DiskPluginMountReport {
  readonly discoveredCount: number;
  readonly mountedIds: readonly string[];
  readonly manifests: readonly ZavorthUnifiedPluginManifest[];
  readonly rejectedPlugins: readonly RejectedDiskPlugin[];
}

export interface DiscoveredDiskPluginDirectory {
  readonly pluginDir: string;
  readonly manifest: ZavorthUnifiedPluginManifest;
}

const MANIFEST_FILES = ['zavorth.plugin.json', 'plugin.json', 'manifest.json'] as const;

export function discoverBackendPluginDirectories(
  searchRoots: readonly string[],
): readonly DiscoveredDiskPluginDirectory[] {
  const seenIds = new Set<string>();
  const discovered: DiscoveredDiskPluginDirectory[] = [];

  for (const root of searchRoots) {
    if (!root || !fs.existsSync(root)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const pluginDir = path.join(root, entry.name);
      const manifestPath = MANIFEST_FILES.map((file) => path.join(pluginDir, file)).find((p) =>
        fs.existsSync(p),
      );
      if (!manifestPath) continue;

      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
        const parsed = parseUnifiedPluginManifest(raw);
        if (!parsed || seenIds.has(parsed.id)) continue;
        seenIds.add(parsed.id);
        discovered.push({ pluginDir, manifest: parsed });
      } catch (error) { logger.debug('Skip malformed plugin manifests gracefully.', error); }
    }
  }

  return discovered;
}

export function discoverBackendPluginManifests(
  searchRoots: readonly string[],
): readonly ZavorthUnifiedPluginManifest[] {
  return discoverBackendPluginDirectories(searchRoots).map((item) => item.manifest);
}

/**
 * Discovers, validates, and mounts all disk plugins under workspace `plugins/` and `~/.zavorth/plugins/`
 * into ZavorthPluginKernel, executing declared `backend.entry` modules inside isolated plugin fibers.
 */
export function mountDiskPluginsOnKernel(
  searchRoots: readonly string[],
  kernel: ZavorthPluginKernel,
): DiskPluginMountReport {
  const discovered = discoverBackendPluginDirectories(searchRoots);
  const mountedIds: string[] = [];
  const manifests: ZavorthUnifiedPluginManifest[] = [];
  const rejectedPlugins: RejectedDiskPlugin[] = [];

  for (const entry of discovered) {
    const mountResult = mountValidatedDiskPlugin(entry.pluginDir, kernel);
    if (mountResult.ok && mountResult.validation.manifest) {
      mountedIds.push(mountResult.kernelId);
      manifests.push(mountResult.validation.manifest);
    } else {
      rejectedPlugins.push({
        pluginDir: entry.pluginDir,
        issues: mountResult.validation.issues,
      });
    }
  }

  return {
    discoveredCount: discovered.length,
    mountedIds,
    manifests,
    rejectedPlugins,
  };
}

export function reloadBackendDiskPlugin(
  pluginDir: string,
  kernel: ZavorthPluginKernel,
): ValidatedDiskPluginMountResult {
  return reloadDiskPluginFromDisk(pluginDir, kernel);
}

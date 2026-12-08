import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
  type ZavorthPluginKernelSnapshot,
} from './ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
  type CoreSubsystemRuntimeBindings,
} from './CoreSubsystemKernelPlugins.js';
import { mountDiskPluginsOnKernel } from './DiskPluginKernelLoader.js';
import { watchBackendPluginsDirectory } from './DiskPluginHotReloadWatcher.js';
import { applyPersistedBackendProfile } from './BackendPluginGovernanceBridge.js';
import { DEFAULT_BACKEND_PLUGIN_PROFILE_PATH } from './BackendPluginProfileStore.js';

export const ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION = 'zavorth.plugin-catalog/1' as const;

export const DeclarativePluginEntrySchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().default(true),
  description: z.string().optional(),
});

export const ZavorthPluginCatalogSchema = z.object({
  schemaVersion: z
    .literal(ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION)
    .default(ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION),
  corePlugins: z.array(DeclarativePluginEntrySchema).default([]),
  diskPluginRoots: z.array(z.string().min(1)).default(['plugins']),
  includeUserPluginsDir: z.boolean().default(true),
});

export type DeclarativePluginEntry = z.infer<typeof DeclarativePluginEntrySchema>;
export type ZavorthPluginCatalog = z.infer<typeof ZavorthPluginCatalogSchema>;

export function createDefaultPluginCatalog(): ZavorthPluginCatalog {
  return {
    schemaVersion: ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION,
    corePlugins: Object.values(CORE_SUBSYSTEM_PLUGIN_IDS).map((id) => ({
      id,
      enabled: true,
    })),
    diskPluginRoots: ['plugins'],
    includeUserPluginsDir: true,
  };
}

export function parseZavorthPluginCatalog(raw: unknown): ZavorthPluginCatalog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultPluginCatalog();
  }
  const parsed = ZavorthPluginCatalogSchema.safeParse(raw);
  return parsed.success ? parsed.data : createDefaultPluginCatalog();
}

export function loadPluginCatalogFromDisk(
  projectRoot: string = process.cwd(),
  catalogRelativePath = path.join('config', 'zavorth-plugin-catalog.json'),
): ZavorthPluginCatalog {
  const fullPath = path.isAbsolute(catalogRelativePath)
    ? catalogRelativePath
    : path.join(projectRoot, catalogRelativePath);
  try {
    if (!fs.existsSync(fullPath)) {
      return createDefaultPluginCatalog();
    }
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as unknown;
    return parseZavorthPluginCatalog(raw);
  } catch {
    return createDefaultPluginCatalog();
  }
}

export interface DeclarativeKernelBootOptions {
  readonly kernel?: ZavorthPluginKernel;
  readonly projectRoot?: string;
  readonly catalogPath?: string;
  readonly profilePath?: string;
  readonly subsystemBindings?: CoreSubsystemRuntimeBindings;
  readonly watch?: boolean;
}

export interface DeclarativeKernelBootHandle {
  readonly catalog: ZavorthPluginCatalog;
  readonly snapshot: ZavorthPluginKernelSnapshot;
  readonly dispose: () => void;
}

/**
 * Boots ZavorthPluginKernel strictly from the declarative plugin catalog (`config/zavorth-plugin-catalog.json`),
 * applies catalog `enabled: false` gates, mounts disk plugin roots, and layers persisted user profile overrides.
 */
export function bootDeclarativePluginKernel(
  options: DeclarativeKernelBootOptions = {},
): DeclarativeKernelBootHandle {
  const kernel = options.kernel ?? getSharedZavorthPluginKernel();
  const projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  const catalog = loadPluginCatalogFromDisk(projectRoot, options.catalogPath);
  const profilePath = options.profilePath ?? DEFAULT_BACKEND_PLUGIN_PROFILE_PATH;

  const disposeSubsystems = registerCoreSubsystemPluginsOnKernel(
    kernel,
    options.subsystemBindings,
  );

  for (const entry of catalog.corePlugins) {
    if (!entry.enabled) {
      kernel.disable(entry.id);
    }
  }

  const searchRoots = catalog.diskPluginRoots.map((root) =>
    path.isAbsolute(root) ? root : path.join(projectRoot, root),
  );
  if (catalog.includeUserPluginsDir) {
    searchRoots.push(path.join(os.homedir(), '.zavorth', 'plugins'));
  }

  mountDiskPluginsOnKernel(searchRoots, kernel);
  const stopWatcher = options.watch
    ? watchBackendPluginsDirectory(searchRoots, kernel)
    : null;
  const snapshot = applyPersistedBackendProfile(kernel, profilePath);

  return {
    catalog,
    snapshot,
    dispose: () => {
      stopWatcher?.();
      disposeSubsystems();
    },
  };
}

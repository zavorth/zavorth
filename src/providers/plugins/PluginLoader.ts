import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { logger } from '../../logger.js';
import { ProviderRegistry } from '../ProviderRegistry.js';
import type { ProviderPlugin } from './ProviderPluginManifest.js';
import { ProviderPluginSeam } from '../plugin/ProviderPluginSeam.js';

const loaded = new Set<string>();

function registerPlugin(plugin: ProviderPlugin): void {
  if (loaded.has(plugin.manifest.name)) {
    return;
  }
  loaded.add(plugin.manifest.name);

  ProviderRegistry.register({
    name: plugin.manifest.name,
    aliases: plugin.manifest.aliases,
    factory: plugin.create,
  });

  logger.debug(`Provider plugin "${plugin.manifest.name}" registered.`);
}

function registerBatch(plugins: ProviderPlugin[]): void {
  for (const plugin of plugins) {
    registerPlugin(plugin);
  }
}

export interface DiskProviderPluginLoadOptions {
  customDir?: string;
  importModule?: (filePath: string) => Promise<Record<string, unknown>>;
}

export interface DiskProviderPluginLoadResult {
  loaded: string[];
  failed: Array<{ dir: string; error: string }>;
}

/**
 * Discovers and loads provider plugins from disk directories (ZAVORTH_HOME/plugins/providers/ and ./plugins/providers/).
 * Registers loaded plugins directly into ProviderPluginSeam and ProviderRegistry.
 */
async function loadDiskProviderPlugins(
  options?: string | DiskProviderPluginLoadOptions,
): Promise<DiskProviderPluginLoadResult> {
  const customDir = typeof options === 'string' ? options : options?.customDir;
  const customImportModule = typeof options === 'object' ? options?.importModule : undefined;

  const roots: string[] = [];
  if (customDir) {
    roots.push(path.resolve(customDir));
  } else {
    const userRoot = path.join(process.env.ZAVORTH_HOME || os.homedir(), '.zavorth', 'plugins', 'providers');
    const workspaceRoot = path.resolve('plugins', 'providers');
    roots.push(userRoot, workspaceRoot);
  }

  const result: DiskProviderPluginLoadResult = { loaded: [], failed: [] };

  for (const root of roots) {
    if (!fs.existsSync(root)) {
      continue;
    }
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch (err: unknown) {
      logger.warn(`[PluginLoader] Failed to read plugins directory "${root}":`, err);
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const pluginDir = path.join(root, entry.name);
      const manifestPath = path.join(pluginDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) {
        continue;
      }

      try {
        const manifestRaw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
        const providerId = String(manifestRaw.id || manifestRaw.name || entry.name).trim().toLowerCase();
        if (!providerId) {
          throw new Error('Manifest missing "id" or "name"');
        }

        const candidateFiles = [
          String(manifestRaw.main || ''),
          'index.js',
          'plugin.js',
          'dist/index.js',
          'index.mjs',
        ].filter(Boolean);

        let entrypoint: string | null = null;
        for (const candidate of candidateFiles) {
          const fullPath = path.join(pluginDir, candidate);
          if (fs.existsSync(fullPath)) {
            entrypoint = fullPath;
            break;
          }
        }

        if (!entrypoint) {
          throw new Error(`No entrypoint module found in "${pluginDir}" (tried ${candidateFiles.join(', ')})`);
        }

        let imported: Record<string, unknown>;
        if (customImportModule) {
          imported = await customImportModule(entrypoint);
        } else {
          try {
            imported = await import(pathToFileURL(entrypoint).href) as Record<string, unknown>;
          } catch (importErr: unknown) {
            try {
              if (typeof require === 'function') {
                imported = require(entrypoint) as Record<string, unknown>;
              } else {
                const { createRequire } = await import('node:module');
                const requireFn = createRequire(process.cwd());
                imported = requireFn(entrypoint) as Record<string, unknown>;
              }
            } catch {
              throw importErr;
            }
          }
        }

        const pluginInstance = (imported.default || imported.plugin || imported) as {
          manifest?: Record<string, unknown>;
          metadata?: Record<string, unknown>;
          create?: (target: unknown) => unknown;
          createProvider?: (ctx: unknown) => unknown;
        };

        const createFn = pluginInstance.createProvider || pluginInstance.create;
        if (typeof createFn !== 'function') {
          throw new Error(`Provider plugin module in "${pluginDir}" must export createProvider or create function.`);
        }

        const metadata = (pluginInstance.metadata || pluginInstance.manifest || {}) as Record<string, unknown>;
        const label = String(metadata.label || manifestRaw.label || providerId);
        const defaultModel = String(metadata.defaultModel || manifestRaw.defaultModel || 'default');
        const baseUrl = (metadata.baseUrl || manifestRaw.baseUrl) ? String(metadata.baseUrl || manifestRaw.baseUrl) : null;
        const credentialEnv = (metadata.credentialEnv || manifestRaw.credentialEnv) ? String(metadata.credentialEnv || manifestRaw.credentialEnv) : null;

        // Register into ProviderPluginSeam
        ProviderPluginSeam.register({
          metadata: {
            id: providerId,
            label,
            protocol: (metadata.protocol || manifestRaw.protocol || 'openai_compatible') as any,
            baseUrl,
            credentialEnv,
            defaultModel,
          },
          createProvider: (ctx) => {
            if (pluginInstance.createProvider) {
              return pluginInstance.createProvider(ctx) as any;
            }
            return (pluginInstance.create as any)({
              providerName: providerId,
              baseUrl: ctx.baseUrl || '',
              apiKeyEnv: ctx.credentialEnv || '',
              defaultModel,
            });
          },
        });

        // Also register into in-memory ProviderRegistry
        registerPlugin({
          manifest: {
            name: providerId,
            aliases: Array.isArray(manifestRaw.aliases) ? manifestRaw.aliases.map(String) : [],
            description: String(manifestRaw.description || ''),
            baseUrl: baseUrl || undefined,
            defaultModel,
          },
          create: (target) => {
            return ProviderPluginSeam.get(providerId)!.createProvider({
              baseUrl: target.baseUrl || null,
              credentialEnv: (target as { apiKeyEnv?: string }).apiKeyEnv || credentialEnv || null,
            });
          },
        });

        result.loaded.push(providerId);
        logger.info(`[PluginLoader] Successfully loaded disk provider plugin "${providerId}" from "${pluginDir}".`);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[PluginLoader] Failed to load provider plugin from "${pluginDir}": ${message}`);
        result.failed.push({ dir: pluginDir, error: message });
      }
    }
  }

  return result;
}

export { registerPlugin, registerBatch, loadDiskProviderPlugins };


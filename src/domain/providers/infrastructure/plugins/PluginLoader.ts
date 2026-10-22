import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { logger } from '../../../../logger.js';

const nodeRequire = createRequire(path.join(process.cwd(), 'package.json'));
import { ProviderRegistry } from '../adapters/ProviderRegistry.js';
import type { ProviderPlugin, ProviderPluginFactory } from './ProviderPlugin.js';
import { ProviderPluginSeam, type ProviderPluginMetadata } from '../plugin/ProviderPluginSeam.js';
import { providerPluginSandboxSchema } from '../plugin/ProviderPluginManifestSchema.js';
import { planProviderSandbox } from '../sandbox/ProviderSandboxRuntimePolicy.js';
import { createSupervisedProviderRegistration } from '../sandbox/ProviderSandboxRegistration.js';
import { PackageManifestAdapterService } from '../../../../services/package-manifests/PackageManifestAdapterService.js';
import type { ZavorthPackageManifest } from '../../../../contracts/package/ZavorthPackageManifest.js';
import { toProviderProtocol } from '../../../../contracts/runtime/model/index.js';
import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import {
  ChannelGatewayRegistry,
  defaultChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from '../../../../gateways/ChannelGatewayRegistry.js';
import {
  ChannelDeliveryLedgerService,
  defaultChannelDeliveryLedgerService,
} from '../../../../domain/channels/application/ledger/ChannelDeliveryLedgerService.js';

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
          'index.cjs',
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

        // The sandbox declaration is optional for a plugin that does not carry
        // one, but a plugin that declares one has to declare it in the
        // platform's vocabulary: an invalid declaration fails the load.
        const declaresSandbox =
          manifestRaw.sandboxProfile !== undefined || manifestRaw.permissions !== undefined;
        const sandbox = declaresSandbox
          ? providerPluginSandboxSchema.parse({
              sandboxProfile: manifestRaw.sandboxProfile,
              permissions: manifestRaw.permissions,
            })
          : null;
        const plan = planProviderSandbox({
          sandboxProfile: sandbox?.sandboxProfile ?? null,
          permissions: sandbox?.permissions ?? null,
        });

        if (plan.runtime === 'supervised-process') {
          // The plugin declares a sandbox profile: its code never enters this
          // process, so the module is not imported here.
          const metadata: ProviderPluginMetadata = {
            id: providerId,
            label: String(manifestRaw.label || providerId),
            protocol: toProviderProtocol(String(manifestRaw.protocol || 'openai_compatible'))
              ?? 'openai_compatible',
            baseUrl: manifestRaw.baseUrl ? String(manifestRaw.baseUrl) : null,
            credentialEnv: manifestRaw.credentialEnv ? String(manifestRaw.credentialEnv) : null,
            secretRef: manifestRaw.secretRef ? String(manifestRaw.secretRef) : null,
            defaultModel: String(manifestRaw.defaultModel || 'default'),
          };
          const registration = createSupervisedProviderRegistration({
            providerId,
            pluginDir,
            pluginPath: entrypoint,
            metadata,
            plan,
            manifestEnvVars: manifestRaw.envVars,
          });
          ProviderPluginSeam.register(registration);
          registerPlugin({
            manifest: {
              name: providerId,
              aliases: Array.isArray(manifestRaw.aliases) ? manifestRaw.aliases.map(String) : [],
              description: String(manifestRaw.description || ''),
              baseUrl: metadata.baseUrl ?? undefined,
              defaultModel: metadata.defaultModel,
              sandboxProfile: plan.sandboxProfile ?? undefined,
              permissions: plan.permissions,
            },
            create: (target) => registration.createProvider({
              baseUrl: target.baseUrl || metadata.baseUrl,
              credentialEnv: metadata.credentialEnv,
            }),
          });
          result.loaded.push(providerId);
          logger.info(
            `[PluginLoader] Loaded provider plugin "${providerId}" from "${pluginDir}" (supervised ${plan.basis}).`,
          );
          continue;
        }

        let imported: Record<string, unknown>;
        if (customImportModule) {
          imported = await customImportModule(entrypoint);
        } else {
          try {
            imported = await import(pathToFileURL(entrypoint).href) as Record<string, unknown>;
          } catch (importErr: unknown) {
            try {
              imported = nodeRequire(entrypoint) as Record<string, unknown>;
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
        const secretRef = (metadata.secretRef || manifestRaw.secretRef) ? String(metadata.secretRef || manifestRaw.secretRef) : null;
        const rawProtocol = String(metadata.protocol || manifestRaw.protocol || 'openai_compatible');
        const protocol = toProviderProtocol(rawProtocol) ?? 'openai_compatible';

        // Register into ProviderPluginSeam
        ProviderPluginSeam.register({
          metadata: {
            id: providerId,
            label,
            protocol,
            baseUrl,
            credentialEnv,
            secretRef,
            defaultModel,
          },
          createProvider: (ctx) => {
            if (pluginInstance.createProvider) {
              return (pluginInstance.createProvider(ctx) as unknown) as ILlmProvider;
            }
            return ((pluginInstance.create as (arg: unknown) => unknown)({
              providerName: providerId,
              baseUrl: ctx.baseUrl || '',
              apiKeyEnv: ctx.credentialEnv || '',
              defaultModel,
            }) as unknown) as ILlmProvider;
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
            ...(sandbox
              ? { sandboxProfile: sandbox.sandboxProfile, permissions: sandbox.permissions }
              : {}),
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

export interface DiskChannelPluginLoadOptions {
  customDir?: string;
  importModule?: (filePath: string) => Promise<Record<string, unknown>>;
  registry?: ChannelGatewayRegistry;
  ledgerService?: ChannelDeliveryLedgerService;
}

export interface DiskChannelPluginLoadResult {
  loaded: string[];
  failed: Array<{ dir: string; error: string }>;
}

/**
 * Discovers and loads channel plugins from disk directories (ZAVORTH_HOME/plugins/channels/ and ./plugins/channels/).
 * Registers loaded plugins directly into ChannelGatewayRegistry and records into ledger.
 */
async function loadDiskChannelPlugins(
  options?: string | DiskChannelPluginLoadOptions,
): Promise<DiskChannelPluginLoadResult> {
  const customDir = typeof options === 'string' ? options : options?.customDir;
  const customImportModule = typeof options === 'object' ? options?.importModule : undefined;
  const registry = (typeof options === 'object' ? options?.registry : undefined) ?? defaultChannelGatewayRegistry;
  const ledger = (typeof options === 'object' ? options?.ledgerService : undefined) ?? defaultChannelDeliveryLedgerService;

  const roots: string[] = [];
  if (customDir) {
    roots.push(path.resolve(customDir));
  } else {
    const userRoot = path.join(process.env.ZAVORTH_HOME || os.homedir(), '.zavorth', 'plugins', 'channels');
    const workspaceRoot = path.resolve('plugins', 'channels');
    roots.push(userRoot, workspaceRoot);
  }

  const result: DiskChannelPluginLoadResult = { loaded: [], failed: [] };

  for (const root of roots) {
    if (!fs.existsSync(root)) {
      continue;
    }
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch (err: unknown) {
      logger.warn(`[PluginLoader] Failed to read channel plugins directory "${root}":`, err);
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
        if (manifestRaw.type && manifestRaw.type !== 'channel') {
          continue;
        }

        const channelId = String(manifestRaw.id || manifestRaw.name || entry.name).trim().toLowerCase();
        if (!channelId) {
          throw new Error('Manifest missing "id" or "name"');
        }

        const candidateFiles = [
          String(manifestRaw.main || ''),
          'index.js',
          'channel.js',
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
            imported = (await import(pathToFileURL(entrypoint).href)) as Record<string, unknown>;
          } catch (importErr: unknown) {
            try {
              imported = nodeRequire(entrypoint) as Record<string, unknown>;
            } catch {
              throw importErr;
            }
          }
        }

        const channelPlugin = (imported.default || imported.channel || imported.plugin || imported) as Record<string, unknown>;
        const supportsMedia = Boolean(channelPlugin.supportsMedia ?? manifestRaw.supportsMedia ?? false);
        const supportsInteractiveApprovals = Boolean(
          channelPlugin.supportsInteractiveApprovals ?? manifestRaw.supportsInteractiveApprovals ?? false,
        );
        const descriptor: SurfacePlatformDescriptor = (channelPlugin.descriptor as SurfacePlatformDescriptor) || {
          id: channelId,
          label: String(channelPlugin.label || manifestRaw.label || channelId),
          category: 'channels',
          riskPosture: 'external-gated',
          isPublicSurface: Boolean(channelPlugin.isPublicSurface ?? manifestRaw.isPublicSurface ?? false),
          maxMessageLength: Number(channelPlugin.maxMessageLength || manifestRaw.maxMessageLength || 4000),
          supportsMedia,
          supportsInteractiveApprovals,
          sensory: {
            // Same modality derivation as the UPC manifest descriptor below.
            modalities: supportsInteractiveApprovals
              ? supportsMedia
                ? ['streaming_text', 'interactive_cards', 'file_transfer']
                : ['streaming_text', 'interactive_cards']
              : supportsMedia
                ? ['streaming_text', 'file_transfer']
                : ['streaming_text'],
          },
          probeReadiness:
            typeof channelPlugin.probeReadiness === 'function'
              ? (channelPlugin.probeReadiness as SurfacePlatformDescriptor['probeReadiness']).bind(channelPlugin)
              : async () => ({ ready: true, status: 'pass', mode: 'live' }),
        };

        registry.registerPlatformDescriptor(descriptor);
        ledger.record({
          channel: channelId,
          status: 'sent',
          reason: `Channel plugin "${channelId}" registered via Door 2`,
          transport: 'native-api',
          confirmedDelivery: true,
        });

        result.loaded.push(channelId);
        logger.info(`[PluginLoader] Successfully loaded disk channel plugin "${channelId}" from "${pluginDir}".`);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[PluginLoader] Failed to load channel plugin from "${pluginDir}": ${message}`);
        result.failed.push({ dir: pluginDir, error: message });
      }
    }
  }

  return result;
}

function registerProviderPackage(manifest: ZavorthPackageManifest, factory: ProviderPluginFactory): void {
  registerPlugin({
    manifest: PackageManifestAdapterService.asProviderPlugin(manifest),
    create: factory,
  });
}

export interface RegisterChannelPackageOptions {
  registry?: ChannelGatewayRegistry;
  ledger?: ChannelDeliveryLedgerService;
}

function registerChannelPackage(
  manifest: ZavorthPackageManifest,
  options: RegisterChannelPackageOptions = {},
): void {
  const channelId = manifest.id;
  const channel = manifest.channel;
  const registry = options.registry ?? defaultChannelGatewayRegistry;
  const ledger = options.ledger ?? defaultChannelDeliveryLedgerService;

  const descriptor: SurfacePlatformDescriptor = {
    id: channelId,
    label: manifest.label || channelId,
    category: 'channels',
    riskPosture: 'external-gated',
    isPublicSurface: Boolean(channel?.isPublicSurface),
    maxMessageLength: Number(channel?.maxMessageLength || 4000),
    supportsMedia: Boolean(channel?.supportsMedia),
    supportsInteractiveApprovals: Boolean(channel?.supportsInteractiveApprovals),
    probeReadiness: async () => ({ ready: true, status: 'pass', mode: 'live' }),
    sensory: {
      modalities: channel?.supportsInteractiveApprovals
        ? channel.supportsMedia
          ? ['streaming_text', 'interactive_cards', 'file_transfer']
          : ['streaming_text', 'interactive_cards']
        : channel?.supportsMedia
          ? ['streaming_text', 'file_transfer']
          : ['streaming_text'],
    },
  };

  registry.registerPlatformDescriptor(descriptor);
  ledger.record({
    channel: channelId,
    status: 'sent',
    reason: `Channel package "${channelId}" registered from UPC manifest`,
    transport: 'native-api',
    confirmedDelivery: true,
  });
}

export { registerPlugin, registerBatch, registerProviderPackage, registerChannelPackage, loadDiskProviderPlugins, loadDiskChannelPlugins };



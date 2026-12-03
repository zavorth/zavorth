import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { logger } from '../../../../logger.js';
import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import {
  ProviderPluginSeam,
  type ProviderPlugin,
  type ProviderPluginContext,
  type ProviderPluginMetadata,
} from './ProviderPluginSeam.js';
import { toProviderProtocol } from '../../../../contracts/runtime/model/index.js';
import {
  ZAVORTH_PACKAGE_PERMISSION_KINDS,
  ZAVORTH_PACKAGE_PERMISSION_SCOPES,
  ZAVORTH_PACKAGE_SANDBOX_PROFILES,
  type ZavorthPackagePermission,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import { planProviderSandbox } from '../sandbox/ProviderSandboxRuntimePolicy.js';
import { createSupervisedProviderRegistration } from '../sandbox/ProviderSandboxRegistration.js';
import { ProviderSandboxExecutorRegistry } from '../sandbox/ProviderSandboxExecutorRegistry.js';
import { SupervisedProcessProviderExecutor } from '../sandbox/SupervisedProcessProviderExecutor.js';

const manifestSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
  protocol: z.string().trim().min(1).optional(),
  baseUrl: z.string().trim().min(1).nullable().optional(),
  credentialEnv: z.string().trim().min(1).nullable().optional(),
  defaultModel: z.string().trim().min(1).optional(),
  main: z.string().trim().min(1).optional(),
  aliases: z.array(z.string()).optional(),
  description: z.string().optional(),
  envVars: z.array(z.string().trim().min(1)).optional(),
  secretRef: z.string().trim().min(1).nullable().optional(),
  sandboxProfile: z.enum(ZAVORTH_PACKAGE_SANDBOX_PROFILES).nullable().optional(),
  permissions: z
    .array(
      z.object({
        kind: z.enum(ZAVORTH_PACKAGE_PERMISSION_KINDS),
        scope: z.enum(ZAVORTH_PACKAGE_PERMISSION_SCOPES),
        reason: z.string(),
        required: z.boolean(),
      }),
    )
    .optional(),
  capabilities: z
    .object({
      chat: z.boolean().optional(),
      tools: z.boolean().optional(),
      streaming: z.boolean().optional(),
      vision: z.boolean().optional(),
      visionToolMessages: z.boolean().optional(),
      reasoning: z.boolean().optional(),
      promptCaching: z.boolean().optional(),
      structuredOutput: z.boolean().optional(),
    })
    .passthrough()
    .optional(),
  toolCalling: z.enum(['native', 'emulated', 'unknown']).optional(),
  streamingMode: z.enum(['native', 'unsupported']).optional(),
});

type ManifestShape = z.infer<typeof manifestSchema>;

export interface ProviderPluginDiscoveryOptions {
  enabled?: string[];
  disabled?: string[];
  packages?: string[];
  userDir?: string;
  workspaceDir?: string;
  importModule?: (specifier: string) => Promise<unknown>;
}

export interface ProviderPluginDiscoveryResult {
  loaded: string[];
  failed: Array<{ source: string; error: string }>;
  skipped: string[];
}

interface NormalizedRegistration {
  id: string;
  plugin: ProviderPlugin;
}

function normalizeList(values: string[] | undefined): Set<string> {
  return new Set(
    (values ?? [])
      .map((value) => String(value ?? '').trim().toLowerCase())
      .filter(Boolean),
  );
}

function parseCsv(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function isAllowed(
  id: string,
  enabled: Set<string>,
  disabled: Set<string>,
): boolean {
  if (disabled.has(id)) {
    return false;
  }
  if (enabled.size > 0 && !enabled.has(id)) {
    return false;
  }
  return true;
}

function normalizeId(raw: unknown, fallback: string): string {
  const id = String(raw ?? fallback ?? '').trim().toLowerCase();
  if (!id) {
    throw new Error('Provider plugin manifest requires a non-empty "id" (or "name").');
  }
  return id;
}

function mergeManifest(
  fileManifest: ManifestShape,
  moduleManifest: ManifestShape,
  fallbackId: string,
): ManifestShape & { id: string } {
  const id = normalizeId(
    moduleManifest.id ?? moduleManifest.name ?? fileManifest.id ?? fileManifest.name,
    fallbackId,
  );
  return {
    ...fileManifest,
    ...moduleManifest,
    id,
    label: moduleManifest.label ?? fileManifest.label ?? id,
  };
}

function toSeamPlugin(
  manifest: ManifestShape & { id: string },
  createProvider: (context: ProviderPluginContext) => ILlmProvider,
  isAvailable?: () => boolean,
): ProviderPlugin {
  return {
    metadata: {
      id: manifest.id,
      label: manifest.label ?? manifest.id,
      protocol: toProviderProtocol(manifest.protocol ?? 'openai_compatible') ?? 'openai_compatible',
      baseUrl: manifest.baseUrl ?? null,
      credentialEnv: manifest.credentialEnv ?? null,
      defaultModel: manifest.defaultModel ?? 'default',
      capabilities: manifest.capabilities,
      toolCalling: manifest.toolCalling,
      streamingMode: manifest.streamingMode,
      aliases: manifest.aliases,
      sandboxProfile: manifest.sandboxProfile ?? null,
      permissions: manifest.permissions,
      secretRef: manifest.secretRef ?? null,
    },
    createProvider,
    ...(isAvailable ? { isAvailable } : {}),
  };
}

/**
 * Registers a plugin that declares a sandbox profile without importing it.
 *
 * The manifest is the whole trust boundary here: the discovery reads it, plans
 * the sandbox, and hands the seam a factory backed by the supervised process
 * adapter. The plugin's code runs only when a call opens the session, in its
 * own process. Discovery itself never starts a heavy runtime: the process
 * boundary is the one runtime guaranteed to exist, and stronger runtimes stay
 * an explicit composition-root choice.
 */
function registerSupervisedPlugin(
  id: string,
  pluginDir: string,
  entrypoint: string,
  manifest: ManifestShape,
): void {
  const plan = planProviderSandbox({
    sandboxProfile: manifest.sandboxProfile ?? null,
    permissions: manifest.permissions as ZavorthPackagePermission[] | undefined,
  });
  const metadata: ProviderPluginMetadata = {
    id,
    label: manifest.label ?? id,
    protocol: toProviderProtocol(manifest.protocol ?? 'openai_compatible') ?? 'openai_compatible',
    baseUrl: manifest.baseUrl ?? null,
    credentialEnv: manifest.credentialEnv ?? null,
    defaultModel: manifest.defaultModel ?? 'default',
    capabilities: manifest.capabilities,
    toolCalling: manifest.toolCalling,
    streamingMode: manifest.streamingMode,
    aliases: manifest.aliases,
    secretRef: manifest.secretRef ?? null,
  };
  const registration = createSupervisedProviderRegistration({
    providerId: id,
    pluginDir,
    pluginPath: entrypoint,
    metadata,
    plan,
    manifestEnvVars: manifest.envVars,
    executors: new ProviderSandboxExecutorRegistry([new SupervisedProcessProviderExecutor()]),
  });
  ProviderPluginSeam.register(registration);
}

function normalizeModuleShape(
  exported: unknown,
  fileManifest: ManifestShape,
  fallbackId: string,
): NormalizedRegistration {
  const moduleShape = (
    exported !== null && typeof exported === 'object' ? (exported as Record<string, unknown>) : {}
  ) as {
    default?: unknown;
    plugin?: unknown;
    provider?: unknown;
    metadata?: unknown;
    manifest?: unknown;
    createProvider?: unknown;
    create?: unknown;
    isAvailable?: unknown;
  };
  const candidate =
    (moduleShape.default as Record<string, unknown> | undefined) ??
    (moduleShape.plugin as Record<string, unknown> | undefined) ??
    (moduleShape.provider as Record<string, unknown> | undefined) ??
    (exported as Record<string, unknown>);
  const rawMetadata = (candidate['metadata'] ?? candidate['manifest'] ?? {}) as Record<string, unknown>;
  const parsedModule = manifestSchema.safeParse(rawMetadata);
  if (!parsedModule.success) {
    throw new Error(`Provider plugin module metadata is invalid: ${parsedModule.error.issues[0]?.message ?? 'unknown'}`);
  }
  const merged = mergeManifest(fileManifest, parsedModule.data, fallbackId);
  const createRaw = candidate['createProvider'] ?? candidate['create'];
  if (typeof createRaw !== 'function') {
    throw new Error('Provider plugin module must export "createProvider" (or legacy "create").');
  }
  const isAvailableRaw = candidate['isAvailable'];
  const isAvailable = typeof isAvailableRaw === 'function' ? (isAvailableRaw as () => boolean) : undefined;
  const createProvider = (context: ProviderPluginContext): ILlmProvider => {
    if (candidate['createProvider']) {
      return (createRaw as (ctx: ProviderPluginContext) => ILlmProvider)(context);
    }
    return (createRaw as (arg: {
      providerName: string;
      baseUrl: string;
      apiKeyEnv: string;
      defaultModel: string;
    }) => ILlmProvider)({
      providerName: merged.id,
      baseUrl: context.baseUrl ?? '',
      apiKeyEnv: context.credentialEnv ?? '',
      defaultModel: merged.defaultModel ?? 'default',
    });
  };
  return { id: merged.id, plugin: toSeamPlugin(merged, createProvider, isAvailable) };
}

function resolveRoots(options: ProviderPluginDiscoveryOptions): { workspaceDir: string; userDir: string } {
  const workspaceDir =
    options.workspaceDir ?? path.resolve('plugins', 'providers');
  const userDir =
    options.userDir ??
    path.join(process.env['ZAVORTH_HOME'] || os.homedir(), '.zavorth', 'plugins', 'providers');
  return { workspaceDir, userDir };
}

function resolvePackageList(options: ProviderPluginDiscoveryOptions): string[] {
  if (options.packages) {
    return options.packages;
  }
  return parseCsv(process.env['ZAVORTH_PROVIDER_PLUGIN_PACKAGES']);
}

function resolveGates(options: ProviderPluginDiscoveryOptions): { enabled: Set<string>; disabled: Set<string> } {
  const enabled = options.enabled ?? parseCsv(process.env['ZAVORTH_PROVIDER_PLUGINS_ENABLED']);
  const disabled = options.disabled ?? parseCsv(process.env['ZAVORTH_PROVIDER_PLUGINS_DISABLED']);
  return { enabled: normalizeList(enabled), disabled: normalizeList(disabled) };
}

async function defaultImportModule(specifier: string): Promise<unknown> {
  return import(specifier);
}

async function loadInstalledPackages(
  options: ProviderPluginDiscoveryOptions,
  gates: { enabled: Set<string>; disabled: Set<string> },
  importModule: (specifier: string) => Promise<unknown>,
  result: ProviderPluginDiscoveryResult,
): Promise<void> {
  for (const packageName of resolvePackageList(options)) {
    const name = packageName.trim();
    if (!name) {
      continue;
    }
    try {
      const exported = await importModule(name);
      const registration = normalizeModuleShape(exported, {}, name.replace(/^@[^/]+\//, '').replace(/[^a-z0-9]+/gi, '-'));
      if (!isAllowed(registration.id, gates.enabled, gates.disabled)) {
        result.skipped.push(registration.id);
        continue;
      }
      ProviderPluginSeam.register(registration.plugin);
      result.loaded.push(registration.id);
      logger.info(`[ProviderDiscovery] Loaded installed provider plugin "${registration.id}" from package "${name}".`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[ProviderDiscovery] Failed to load installed provider package "${name}": ${message}`);
      result.failed.push({ source: `package:${name}`, error: message });
    }
  }
}

function listPluginDirs(root: string): string[] {
  if (!fs.existsSync(root)) {
    return [];
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[ProviderDiscovery] Failed to read plugins directory "${root}": ${message}`);
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => path.join(root, entry.name))
    .sort();
}

function resolveEntrypoint(pluginDir: string, main: string | undefined): string {
  const candidates = [main ?? '', 'index.js', 'plugin.js', 'dist/index.js', 'index.mjs'].filter(Boolean);
  for (const candidate of candidates) {
    const fullPath = path.join(pluginDir, candidate);
    if (fs.existsSync(fullPath)) {
      return fullPath;
    }
  }
  throw new Error(`No entrypoint module found in "${pluginDir}" (tried ${candidates.join(', ')})`);
}

async function loadDiskRoot(
  root: string,
  gates: { enabled: Set<string>; disabled: Set<string> },
  importModule: (specifier: string) => Promise<unknown>,
  result: ProviderPluginDiscoveryResult,
): Promise<void> {
  for (const pluginDir of listPluginDirs(root)) {
    const manifestPath = path.join(pluginDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      continue;
    }
    const fallbackId = path.basename(pluginDir);
    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
      const parsed = manifestSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Invalid manifest.json: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
      }
      const dirId = normalizeId(parsed.data.id ?? parsed.data.name, fallbackId);
      if (!isAllowed(dirId, gates.enabled, gates.disabled)) {
        result.skipped.push(dirId);
        continue;
      }
      const entrypoint = resolveEntrypoint(pluginDir, parsed.data.main as string | undefined);
      // A plugin that declares an execution sandbox profile is never
      // imported by the runtime. The manifest is enough to register the
      // supervised adapter; the code waits for its own process.
      if (parsed.data.sandboxProfile && parsed.data.sandboxProfile !== 'metadata-only') {
        registerSupervisedPlugin(dirId, pluginDir, entrypoint, parsed.data);
        result.loaded.push(dirId);
        logger.info(
          `[ProviderDiscovery] Registered supervised provider plugin "${dirId}" from "${pluginDir}" `
          + `(profile ${parsed.data.sandboxProfile}); its code was not imported.`,
        );
        continue;
      }
      const exported = await importModule(pathToFileURL(entrypoint).href);
      const registration = normalizeModuleShape(exported, parsed.data, fallbackId);
      if (!isAllowed(registration.id, gates.enabled, gates.disabled)) {
        result.skipped.push(registration.id);
        continue;
      }
      ProviderPluginSeam.register(registration.plugin);
      result.loaded.push(registration.id);
      logger.info(`[ProviderDiscovery] Loaded provider plugin "${registration.id}" from "${pluginDir}".`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[ProviderDiscovery] Failed to load provider plugin from "${pluginDir}": ${message}`);
      result.failed.push({ source: pluginDir, error: message });
    }
  }
}

let discoveryState: Promise<ProviderPluginDiscoveryResult> | null = null;
let discoveryCompleted = false;

export async function discoverProviderPlugins(
  options: ProviderPluginDiscoveryOptions = {},
): Promise<ProviderPluginDiscoveryResult> {
  const gates = resolveGates(options);
  const importModule = options.importModule ?? defaultImportModule;
  const result: ProviderPluginDiscoveryResult = { loaded: [], failed: [], skipped: [] };
  await loadInstalledPackages(options, gates, importModule, result);
  const { workspaceDir, userDir } = resolveRoots(options);
  await loadDiskRoot(workspaceDir, gates, importModule, result);
  await loadDiskRoot(userDir, gates, importModule, result);
  return result;
}

export function ensureProviderPluginsLoaded(
  options: ProviderPluginDiscoveryOptions = {},
): Promise<ProviderPluginDiscoveryResult> {
  if (discoveryCompleted && discoveryState) {
    return discoveryState;
  }
  if (!discoveryState) {
    discoveryState = discoverProviderPlugins(options).then((result) => {
      discoveryCompleted = true;
      return result;
    });
  }
  return discoveryState;
}

export function resetProviderPluginDiscoveryForTests(): void {
  discoveryState = null;
  discoveryCompleted = false;
}

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { z } from 'zod';
import { findProjectRoot } from './configHelpers.js';

export const ProviderSettingsSchema = z.object({
  apiKey: z.string().optional(),
  keyPool: z.array(z.string()).default([]),
  baseUrl: z.string().optional(),
  extra: z.record(z.string(), z.unknown()).default({}),
});

export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;

export const ZavorthYamlSchema = z
  .object({
    version: z.number().default(1),
    project: z
      .object({
        name: z.string().default('zavorth-core'),
        root: z.string().default('.'),
        description: z.string().optional(),
      })
      .partial()
      .default({}),
    agent: z
      .object({
        provider: z.string().optional(),
        model: z.string().optional(),
        profile: z.string().default('power-user'),
        uiMode: z.string().default('operational'),
        capabilityPolicy: z.string().default('owner_trusted'),
        language: z.string().default('en'),
        ttsVoice: z.string().default('en-US-BrianNeural'),
      })
      .partial()
      .default({}),
    providers: z
      .object({
        default: z.string().default('auto'),
        model: z.string().optional(),
        echoFallbackOrder: z.array(z.string()).default([]),
        settings: z.record(z.string(), ProviderSettingsSchema).default({}),
      })
      .partial()
      .default({}),
    channels: z
      .object({
        defaultTargets: z.record(z.string(), z.string()).default({}),
        whatsapp: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
        slack: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
        signal: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
        imessage: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
        teams: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
        email: z.object({ enabled: z.boolean().default(false) }).partial().default({}),
      })
      .partial()
      .default({}),
    memory: z
      .object({
        recallScoring: z.enum(['live', 'flag', 'off']).optional(),
        windowSize: z.number().int().positive().optional(),
        vaultDir: z.string().optional(),
      })
      .partial()
      .default({}),
    processes: z.array(z.record(z.string(), z.unknown())).default([]),
    mcp: z.record(z.string(), z.unknown()).default({}),
    hooks: z.array(z.record(z.string(), z.unknown())).default([]),
    policy: z.record(z.string(), z.unknown()).default({}),
  })
  .passthrough();

export type ZavorthYamlConfig = z.infer<typeof ZavorthYamlSchema>;

let cachedConfig: ZavorthYamlConfig | null = null;
let cachedRoot: string | null = null;

export function loadZavorthYaml(projectRoot?: string): ZavorthYamlConfig {
  const root = projectRoot || findProjectRoot();
  if (cachedConfig && cachedRoot === root && process.env.NODE_ENV !== 'test') {
    return cachedConfig;
  }

  const candidateFiles = [
    path.join(root, 'zavorth.yml'),
    path.join(root, 'zavorth.yaml'),
  ];

  for (const filePath of candidateFiles) {
    if (fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const raw = yaml.load(content);
        const parsed = ZavorthYamlSchema.parse(raw ?? {});
        cachedConfig = parsed;
        cachedRoot = root;
        return parsed;
      } catch {
        // Fall back gracefully to defaults if the file cannot be parsed
        break;
      }
    }
  }

  const fallback = ZavorthYamlSchema.parse({});
  cachedConfig = fallback;
  cachedRoot = root;
  return fallback;
}

export function getDefaultChannelTarget(platform: string, projectRoot?: string): string | undefined {
  const config = loadZavorthYaml(projectRoot);
  const targets = config.channels?.defaultTargets || {};
  const target = targets[platform] || targets[platform.toLowerCase()];
  return typeof target === 'string' ? target : undefined;
}

export function updateProviderInZavorthYaml(
  providerId: string,
  settings: Partial<ProviderSettings> & { defaultModel?: string },
  projectRoot?: string,
): ZavorthYamlConfig {
  const root = projectRoot || findProjectRoot();
  const filePath = path.join(root, 'zavorth.yml');
  let currentRaw: Record<string, unknown> = {};

  if (fs.existsSync(filePath)) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const loaded = yaml.load(content);
      if (typeof loaded === 'object' && loaded !== null) {
        currentRaw = loaded as Record<string, unknown>;
      }
    } catch {
      currentRaw = {};
    }
  }

  if (!currentRaw.providers || typeof currentRaw.providers !== 'object') {
    currentRaw.providers = {};
  }
  const providersObj = currentRaw.providers as Record<string, unknown>;
  if (!providersObj.settings || typeof providersObj.settings !== 'object') {
    providersObj.settings = {};
  }
  const settingsMap = providersObj.settings as Record<string, unknown>;
  const prevSettings = (settingsMap[providerId] as Record<string, unknown>) || {};

  settingsMap[providerId] = {
    ...prevSettings,
    ...(settings.baseUrl ? { baseUrl: settings.baseUrl } : {}),
    ...(settings.apiKey ? { apiKey: settings.apiKey } : {}),
    ...(settings.keyPool && settings.keyPool.length > 0 ? { keyPool: settings.keyPool } : {}),
    ...(settings.extra ? { extra: settings.extra } : {}),
  };

  if (settings.defaultModel) {
    if (!currentRaw.agent || typeof currentRaw.agent !== 'object') {
      currentRaw.agent = {};
    }
    (currentRaw.agent as Record<string, unknown>).model = settings.defaultModel;
    (currentRaw.agent as Record<string, unknown>).provider = providerId;
  }

  fs.writeFileSync(filePath, yaml.dump(currentRaw, { indent: 2 }), 'utf8');
  cachedConfig = null;
  cachedRoot = null;
  return loadZavorthYaml(root);
}


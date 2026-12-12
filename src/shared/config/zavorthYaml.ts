import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { z } from 'zod';
import { findProjectRoot } from './configHelpers.js';
import { logger } from '../../logger.js';

export const ProviderSettingsSchema = z.object({
  apiKey: z.string().optional(),
  keyPool: z.array(z.string()).default([]),
  baseUrl: z.string().optional(),
  extra: z.record(z.string(), z.unknown()).default({}),
  /** Vault reference to the primary credential — the secret itself never lands in YAML. */
  secretRef: z.string().optional(),
  /** Vault references for the rotated credential pool. */
  keyPoolRefs: z.array(z.string()).optional(),
});

export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;

/**
 * The only shape a provider entry may have in `zavorth.yml`.
 *
 * Credentials are vault references: the strict object refuses plaintext
 * `apiKey` / `keyPool` and any unknown field, so a secret can never be
 * persisted by accident.
 */
export const PersistedProviderSettingsSchema = z
  .object({
    secretRef: z.string().optional(),
    keyPoolRefs: z.array(z.string()).optional(),
    baseUrl: z.string().optional(),
    extra: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type PersistedProviderSettings = z.infer<typeof PersistedProviderSettingsSchema>;

/**
 * Raised when `zavorth.yml` still carries plaintext provider credentials.
 * Failing closed is deliberate: the operator migrates the secrets into the
 * encrypted vault instead of the runtime silently using an unmanaged key.
 */
export class PlaintextProviderKeyError extends Error {
  /** Provider ids whose entry still carries a plaintext credential. */
  public readonly providers: string[];

  constructor(providers: string[]) {
    super(
      `zavorth.yml still carries plaintext provider credentials for: ${providers.join(', ')}. ` +
        'Run the providers secret migrate command to move them into the encrypted vault.',
    );
    this.name = 'PlaintextProviderKeyError';
    this.providers = providers;
  }
}

/**
 * Explicit Memory Dreaming phases (light / deep / REM) under `memory.dreaming`.
 * Every field is optional — services resolve defaults per phase.
 */
export const MemoryDreamingPhaseSchema = z
  .object({
    enabled: z.boolean().optional(),
    cron: z.string().optional(),
    minimumIntervalHours: z.number().positive().optional(),
    minimumSessions: z.number().int().min(0).optional(),
    approval: z.enum(['preview', 'review']).optional(),
    model: z.string().optional(),
  })
  .partial();

export const MemoryDreamingConfigSchema = z
  .object({
    light: MemoryDreamingPhaseSchema.optional(),
    deep: MemoryDreamingPhaseSchema.optional(),
    rem: MemoryDreamingPhaseSchema.optional(),
  })
  .partial();

export type MemoryDreamingPhaseYaml = z.infer<typeof MemoryDreamingPhaseSchema>;
export type MemoryDreamingYamlConfig = z.infer<typeof MemoryDreamingConfigSchema>;

export const WorktreeConfigSchema = z
  .object({
    sharedPaths: z.array(z.string().min(1)).default([]),
  })
  .partial();

export type WorktreeYamlConfig = z.infer<typeof WorktreeConfigSchema>;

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
        // Operation-scoped selections (`agent.providers.text: gemini/model`).
        // Declared here so the strict YAML object keeps them instead of
        // silently stripping operator intent.
        providers: z
          .record(
            z.string(),
            z.union([
              z.string(),
              z.object({
                provider: z.string(),
                model: z.string().optional(),
              }),
            ]),
          )
          .optional(),
        profile: z.string().default('power-user'),
        uiMode: z.string().default('operational'),
        capabilityPolicy: z.string().default('owner_trusted'),
        language: z.string().default('en'),
        ttsVoice: z.string().default('en-US-BrianNeural'),
        reasoningEffort: z.string().optional(),
      })
      .partial()
      .default({}),
    reasoning: z.string().optional(),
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
        dreaming: MemoryDreamingConfigSchema.optional(),
      })
      .partial()
      .default({}),
    worktree: WorktreeConfigSchema.default({}),
    computerUse: z
      .object({
        enabled: z.boolean().optional(),
        profile: z.string().optional(),
        browserIsolation: z.string().optional(),
      })
      .partial()
      .default({}),
    companion: z
      .object({
        mobileLeaseTtlMs: z.number().int().positive().optional(),
        echoEdgeRateLimitWindowMs: z.number().int().positive().optional(),
        meshBaseUrl: z.string().optional(),
        nodeId: z.string().optional(),
        label: z.string().optional(),
        surface: z.string().optional(),
        heartbeatIntervalMs: z.number().int().positive().optional(),
        capabilities: z.string().optional(),
        deviceModel: z.string().optional(),
        appVersion: z.string().optional(),
        networkType: z.string().optional(),
        locationLabel: z.string().optional(),
      })
      .partial()
      .default({}),
    context: z
      .object({
        conversationSummaryEnabled: z.boolean().optional(),
        conversationSummaryMaxTurns: z.number().int().positive().optional(),
        conversationSummaryKeepTurns: z.number().int().positive().optional(),
        conversationSummaryMaxChars: z.number().int().positive().optional(),
        autoCompactTrajectory: z.boolean().optional(),
        promptCacheMaxSize: z.number().int().positive().optional(),
        promptCacheMaxBytes: z.number().int().positive().optional(),
        promptCacheTtlMs: z.number().int().positive().optional(),
        semanticCacheMaxSize: z.number().int().positive().optional(),
        semanticCacheMaxBytes: z.number().int().positive().optional(),
        semanticCacheTtlMs: z.number().int().positive().optional(),
        maxBodySizeBytes: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    wake: z
      .object({
        ttlSeconds: z.number().int().positive().optional(),
        embedded: z.boolean().optional(),
        command: z.string().optional(),
        args: z.string().optional(),
      })
      .partial()
      .default({}),
    ui: z
      .object({
        skin: z.string().optional(),
        reducedMotion: z.boolean().optional(),
        asciiLogo: z.boolean().optional(),
        quiet: z.boolean().optional(),
      })
      .partial()
      .default({}),
    desktop: z
      .object({
        resourceHistoryMaxEntries: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    voice: z
      .object({
        whisperModelPath: z.string().optional(),
        whisperLanguage: z.string().optional(),
        whisperBinary: z.string().optional(),
        whisperTempDir: z.string().optional(),
        whisperArgs: z.string().optional(),
        micCommand: z.string().optional(),
        micArgs: z.string().optional(),
        duplexDurable: z.boolean().optional(),
        duplexStorePath: z.string().optional(),
        metricsPath: z.string().optional(),
        metricsPersist: z.boolean().optional(),
        sttGlobalTimeoutMs: z.number().int().positive().optional(),
        allowLegacyEchoTts: z.boolean().optional(),
        ttsVoice: z.string().optional(),
        ttsVoiceEn: z.string().optional(),
        ttsVoiceEs: z.string().optional(),
        ttsVoicesByLanguage: z.record(z.string(), z.string()).optional(),
        sttProvidersDir: z.string().optional(),
        ttsProvidersDir: z.string().optional(),
        audioDeliveryUrl: z.string().optional(),
        vocabulary: z
          .array(
            z.object({
              term: z.string().min(1),
              kind: z.enum(['proper-noun', 'technical', 'identifier']).default('proper-noun'),
            }),
          )
          .optional(),
      })
      .partial()
      .default({}),
    gateway: z
      .object({
        acpxBridgeEnabled: z.boolean().optional(),
        acpxBridgeServerId: z.string().optional(),
        acpxBridgeStdioCommand: z.string().optional(),
        acpxBridgeStdioArgs: z.string().optional(),
        acpxBridgeSessionTimeoutMs: z.number().int().positive().optional(),
        codexAcpBridgeEnabled: z.boolean().optional(),
        claudeCodeCliBridgeEnabled: z.boolean().optional(),
        aigatewayGatewayEnabled: z.boolean().optional(),
        externalAgentGatewayRegistry: z.string().optional(),
        firecrackerWslBridgeIdleMs: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    bridge: z
      .object({
        profileName: z.string().optional(),
        mode: z.string().optional(),
        windowTitle: z.string().optional(),
        windowStrategy: z.string().optional(),
        reuseLiveSession: z.boolean().optional(),
        startNewConversationPerTask: z.boolean().optional(),
        autoCleanBeforeTask: z.boolean().optional(),
        cli: z.string().optional(),
        cliPath: z.string().optional(),
        mcpServer: z.string().optional(),
        endpoint: z.string().optional(),
        remoteSidecarEnabled: z.boolean().optional(),
        remoteDoctorRepairCooldownMinutes: z.number().int().positive().optional(),
        remoteDoctorFlappingWindowMinutes: z.number().int().positive().optional(),
        remoteDoctorFlappingThreshold: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    automations: z
      .object({
        goalLoopDaemonEnabled: z.boolean().optional(),
        goalLoopDaemonIntervalMs: z.number().int().positive().optional(),
        goalLoopDaemonLeaseMs: z.number().int().positive().optional(),
        goalLoopDaemonStaleAfterMs: z.number().int().positive().optional(),
        goalLoopDaemonMaxItems: z.number().int().min(0).optional(),
        maintenanceAutomationEnabled: z.boolean().optional(),
        maintenanceAutomationHour: z.number().int().min(0).optional(),
        maintenanceAutomationMinute: z.number().int().min(0).optional(),
        maintenanceAutomationPriorityCooldownMs: z.number().int().positive().optional(),
        maintenanceAutomationStateFile: z.string().optional(),
        maintenanceAutomationReportFile: z.string().optional(),
        automationDeliveryReportFile: z.string().optional(),
        automationWebhookOutboxFile: z.string().optional(),
        dailyReportEnabled: z.boolean().optional(),
        dailyReportHour: z.number().int().min(0).optional(),
        dailyReportMinute: z.number().int().min(0).optional(),
        dailyReportRoles: z.string().optional(),
        bridgeAutomationEnabled: z.boolean().optional(),
        bridgeAutomationDelaySeconds: z.number().int().positive().optional(),
        bridgeAutomationMaxAttempts: z.number().int().positive().optional(),
        cronDrainTimeoutMs: z.number().int().min(0).optional(),
      })
      .partial()
      .default({}),
    causality: z
      .object({
        recordEnabled: z.boolean().optional(),
        notifyEnabled: z.boolean().optional(),
        minRiskLevel: z.enum(['low', 'medium', 'high']).optional(),
        noticeTtlHours: z.number().int().positive().optional(),
        maxNotices: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    guardian: z
      .object({
        inspectEnabled: z.boolean().optional(),
        injectEnabled: z.boolean().optional(),
        scorecardCooldownHours: z.number().int().positive().optional(),
        findingTtlHours: z.number().int().positive().optional(),
        maxFindings: z.number().int().positive().optional(),
      })
      .partial()
      .default({}),
    intelligence: z
      .object({
        routingPolicy: z
          .object({
            tieBreakEnabled: z.boolean().optional(),
            fallbackOrderEnabled: z.boolean().optional(),
            autoSelectEnabled: z.boolean().optional(),
            minSamples: z.number().int().positive().optional(),
            recencyDays: z.number().int().positive().optional(),
            securityIssueRateLimit: z.number().min(0).max(1).optional(),
          })
          .partial()
          .optional(),
      })
      .partial()
      .default({}),
    skills: z
      .object({
        governanceMode: z.string().optional(),
        operatorMode: z.boolean().optional(),
        allowForce: z.boolean().optional(),
        publishRepo: z.string().optional(),
        publishDryRun: z.boolean().optional(),
        learnMinTools: z.number().int().positive().optional(),
        learnLlmCompact: z.boolean().optional(),
        learnLoop: z.boolean().optional(),
        learnNudgeCooldownMs: z.number().int().positive().optional(),
        toolExposureIncludeMarketplace: z.boolean().optional(),
        toolExposureProfile: z.string().optional(),
        registryUrl: z.string().optional(),
        trustedDomains: z.string().optional(),
        trustProfile: z.string().optional(),
        profileRoot: z.string().optional(),
        catalogUrl: z.string().optional(),
        sourcePaths: z.string().optional(),
        hotPathCache: z.boolean().optional(),
        curator: z
          .object({
            enabled: z.boolean().optional(),
            archiveAfterDays: z.number().int().positive().optional(),
            backup: z.boolean().optional(),
            stateFile: z.string().optional(),
            reportsDir: z.string().optional(),
            intervalHours: z.number().positive().optional(),
            minIdleHours: z.number().positive().optional(),
            staleAfterDays: z.number().int().positive().optional(),
            llmReviewEnabled: z.boolean().optional(),
            llmProvider: z.string().optional(),
            llmModel: z.string().optional(),
            llmMaxProposals: z.number().int().positive().optional(),
          })
          .partial()
          .optional(),
        curation: z
          .object({
            enabled: z.boolean().optional(),
            archiveAfterDays: z.number().int().positive().optional(),
            backup: z.boolean().optional(),
          })
          .partial()
          .optional(),
      })
      .partial()
      .default({}),
    observability: z
      .object({
        debug: z.boolean().optional(),
        debugBoot: z.boolean().optional(),
        debugFailures: z.boolean().optional(),
        inkDebug: z.boolean().optional(),
        logLevel: z.string().optional(),
        logFormat: z.string().optional(),
        logMaxFileSize: z.string().optional(),
        logRetentionDays: z.number().int().positive().optional(),
        logMaxFiles: z.number().int().positive().optional(),
        callLogRetentionDays: z.number().int().positive().optional(),
        callLogMaxEntries: z.number().int().positive().optional(),
        runtimeLogRotationMaxBytes: z.number().int().positive().optional(),
        runtimeLogRotationMaxFiles: z.number().int().positive().optional(),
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

/** Provider ids whose persisted entry still carries a plaintext credential. */
function findPlaintextProviderIds(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') {
    return [];
  }
  const providers = (raw as Record<string, unknown>).providers;
  if (!providers || typeof providers !== 'object') {
    return [];
  }
  const settings = (providers as Record<string, unknown>).settings;
  if (!settings || typeof settings !== 'object') {
    return [];
  }
  return Object.entries(settings as Record<string, unknown>)
    .filter(([, entry]) => {
      if (!entry || typeof entry !== 'object') {
        return false;
      }
      const candidate = entry as Record<string, unknown>;
      const hasApiKey = typeof candidate.apiKey === 'string' && candidate.apiKey.trim().length > 0;
      const hasKeyPool =
        Array.isArray(candidate.keyPool) &&
        candidate.keyPool.some((key) => typeof key === 'string' && key.trim().length > 0);
      return hasApiKey || hasKeyPool;
    })
    .map(([providerId]) => providerId);
}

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
      let raw: unknown = null;
      try {
        raw = yaml.load(fs.readFileSync(filePath, 'utf8'));
      } catch {
        // Fall back gracefully to defaults if the file cannot be read
        break;
      }

      // Fail closed on plaintext credentials — never swallowed by the fallback.
      const plaintextProviders = findPlaintextProviderIds(raw);
      if (plaintextProviders.length > 0) {
        throw new PlaintextProviderKeyError(plaintextProviders);
      }

      try {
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

/**
 * Write path for a provider entry.
 *
 * Only the vault reference is persisted — a plaintext credential is never
 * accepted here and legacy plaintext entries are stripped on every write.
 */
export type UpdateProviderSettingsInput = {
  baseUrl?: string;
  secretRef?: string;
  keyPoolRefs?: string[];
  /** Removes the stored reference on purpose (credential disabled). */
  clearSecretRef?: boolean;
  extra?: Record<string, unknown>;
  defaultModel?: string;
};

export function updateProviderInZavorthYaml(
  providerId: string,
  settings: UpdateProviderSettingsInput,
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

  // Plaintext credentials never survive a write: the vault reference is the
  // only credential this file may carry.
  const { apiKey: _legacyApiKey, keyPool: _legacyKeyPool, ...safePrevSettings } = prevSettings;
  const nextSettings: Record<string, unknown> = { ...safePrevSettings };
  if (settings.baseUrl) {
    nextSettings.baseUrl = settings.baseUrl;
  }
  if (settings.extra) {
    const previousExtra =
      safePrevSettings.extra && typeof safePrevSettings.extra === 'object'
        ? (safePrevSettings.extra as Record<string, unknown>)
        : {};
    nextSettings.extra = { ...previousExtra, ...settings.extra };
  }
  if (settings.clearSecretRef === true) {
    delete nextSettings.secretRef;
    delete nextSettings.keyPoolRefs;
  } else {
    if (settings.secretRef) {
      nextSettings.secretRef = settings.secretRef;
    }
    if (settings.keyPoolRefs && settings.keyPoolRefs.length > 0) {
      nextSettings.keyPoolRefs = settings.keyPoolRefs;
    }
  }
  settingsMap[providerId] = nextSettings;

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


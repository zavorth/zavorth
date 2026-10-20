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
  /** Vault reference resolved to `apiKey` at the runtime boundary. Never persisted. */
  secretRef: z.string().optional(),
  /** Vault references resolved to `keyPool` at the runtime boundary. Never persisted. */
  keyPoolRefs: z.array(z.string()).default([]),
});

export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;

/**
 * Provider settings as persisted in `zavorth.yml` (Phase 3 vault migration).
 *
 * Strict by design: `apiKey` and plaintext `keyPool` entries are rejected at
 * parse time. Credentials live in the AES-256-GCM `ProviderSecretStore` and
 * are referenced through `secretRef` / `keyPoolRefs`.
 */
export const PersistedProviderSettingsSchema = z
  .object({
    secretRef: z.string().trim().min(1).optional(),
    keyPoolRefs: z.array(z.string().trim().min(1)).default([]),
    baseUrl: z.string().optional(),
    extra: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type PersistedProviderSettings = z.infer<typeof PersistedProviderSettingsSchema>;

/** Field names that must never appear inside `providers.settings` entries. */
const FORBIDDEN_PERSISTED_PROVIDER_FIELDS = ['apiKey', 'keyPool'] as const;

/**
 * Raised when `providers.settings` in zavorth.yml still carries plaintext
 * credentials. Fail-closed on purpose: silently falling back to defaults
 * would drop the operator's credentials without a trace.
 */
export class PlaintextProviderKeyError extends Error {
  public constructor(
    public readonly filePath: string,
    public readonly providers: string[],
  ) {
    super(
      `zavorth.yml still contains plaintext provider credentials in providers.settings ` +
      `(${providers.join(', ')}). Plaintext apiKey/keyPool are no longer accepted. ` +
      `Run \`zavorth providers secret migrate\` to move them into the encrypted vault ` +
      `(use --dry-run to preview).`,
    );
    this.name = 'PlaintextProviderKeyError';
  }
}

/** Detects plaintext credential fields in a raw (unparsed-schema) providers.settings map. */
export function findPlaintextProviderKeys(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') {
    return [];
  }
  const providers = (raw as { providers?: { settings?: unknown } }).providers;
  const settings = providers?.settings;
  if (!settings || typeof settings !== 'object') {
    return [];
  }
  const offenders: string[] = [];
  for (const [providerId, entry] of Object.entries(settings as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const hasForbidden = FORBIDDEN_PERSISTED_PROVIDER_FIELDS.some((field) =>
      Object.prototype.hasOwnProperty.call(entry, field),
    );
    if (hasForbidden) {
      offenders.push(providerId);
    }
  }
  return offenders;
}

/**
 * Explicit provider selection declaration.
 *
 * Short form:  "agnes-ai/agnes-2.5-pro"
 * Long form:   { provider: "agnes-ai", model: "agnes-2.5-pro" }
 *
 * The provider-only form ("agnes-ai") is allowed and resolves the provider's
 * declared default model; it fails with MODEL_REQUIRED when none is declared.
 */
export const ProviderOperationSchema = z.enum([
  'text',
  'image',
  'video',
  'speech',
  'transcription',
  'music',
  'embedding',
]);

export type ProviderOperationYaml = z.infer<typeof ProviderOperationSchema>;

export const ProviderSelectionSchema = z.union([
  z.string().trim().min(1),
  z
    .object({
      provider: z.string().trim().min(1),
      model: z.string().trim().min(1).optional(),
    })
    .strict(),
]);

export type ProviderSelectionYaml = z.infer<typeof ProviderSelectionSchema>;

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
        providers: z.partialRecord(ProviderOperationSchema, ProviderSelectionSchema).optional(),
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
        default: z.string().optional(),
        model: z.string().optional(),
        echoFallbackOrder: z.array(z.string()).default([]),
        settings: z.record(z.string(), PersistedProviderSettingsSchema).default({}),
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
        sttProvidersDir: z.string().optional(),
        ttsProvidersDir: z.string().optional(),
        audioDeliveryUrl: z.string().optional(),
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

        // Phase 3: fail-closed on plaintext credentials. The strict schema
        // would reject them anyway, but the generic catch below would swallow
        // that rejection into a silent defaults fallback — losing the
        // operator's credentials without a trace.
        const plaintextProviders = findPlaintextProviderKeys(raw);
        if (plaintextProviders.length > 0) {
          throw new PlaintextProviderKeyError(filePath, plaintextProviders);
        }

        const parsed = ZavorthYamlSchema.parse(raw ?? {});
        cachedConfig = parsed;
        cachedRoot = root;
        return parsed;
      } catch (error: unknown) {
        if (error instanceof PlaintextProviderKeyError) {
          // Never swallow: an un-migrated workspace must stop here with the
          // migration command, not boot with credentials silently dropped.
          console.error(`[zavorthYaml] ${error.message}`);
          throw error;
        }
        // Do not fail silently: an invalid selection must be visible, even
        // though the rest of the file falls back to schema defaults.
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[zavorthYaml] Failed to parse '${filePath}'. Falling back to defaults. ${message}`);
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
  settings: Partial<PersistedProviderSettings> & { defaultModel?: string; clearSecretRef?: boolean },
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

  // Phase 3: the YAML write path only ever persists vault references.
  // Legacy plaintext fields are stripped so a re-registration after migration
  // cannot reintroduce credentials into the file.
  const sanitizedPrev: Record<string, unknown> = { ...(prevSettings as Record<string, unknown>) };
  delete sanitizedPrev.apiKey;
  delete sanitizedPrev.keyPool;
  if (settings.clearSecretRef) {
    // Explicit credential removal (e.g. auth disabled during the interview):
    // the stored reference must not survive, otherwise the runtime would keep
    // resolving the old credential for this provider.
    delete sanitizedPrev.secretRef;
    delete sanitizedPrev.keyPoolRefs;
  }
  settingsMap[providerId] = {
    ...sanitizedPrev,
    ...(settings.baseUrl ? { baseUrl: settings.baseUrl } : {}),
    ...(settings.secretRef ? { secretRef: settings.secretRef } : {}),
    ...(settings.keyPoolRefs ? { keyPoolRefs: settings.keyPoolRefs } : {}),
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


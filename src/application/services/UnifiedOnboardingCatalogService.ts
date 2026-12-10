import fs from 'node:fs';
import path from 'node:path';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';
import { PROVIDER_ID_TO_ALIAS, PROVIDER_MODELS } from '../../ai-gateway/open-sse/config/providerModels.js';
import { ONBOARDING_JOURNEY_CONTRACT_VERSION } from '../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import { ExperienceProfileValue } from '../../domain/onboarding/domain/value-objects/ExperienceProfileValue.js';
import {
  UNIVERSAL_PROVIDER_CATALOG,
  isProviderConfigured,
  type ProviderCatalogEntry,
} from '../../domain/providers/catalog/UniversalProviderCatalog.js';
import {
  DynamicModelCatalogService,
  type ModelDefinition,
  type ProviderDefinition,
} from '../../domain/providers/catalog/DynamicModelCatalogService.js';
import {
  ProviderMeshDiscoveryService,
  type DiscoveredProviderDescriptor,
} from '../../domain/onboarding/domain/services/ProviderMeshDiscoveryService.js';
import {
  PluginMeshDiscoveryService,
  type DiscoveredPluginDescriptor,
} from '../../domain/onboarding/domain/services/PluginMeshDiscoveryService.js';
import { listSecurityOperationalPresets } from '../../domain/security/SecurityOperationalPreset.js';
import {
  PLATFORM_KEYS,
  type ChannelIdValue,
} from '../../domain/channels/catalog/ChannelIdentifiers.js';
import { INTEGRATION_CHANNEL_MANIFESTS } from '../../domain/ecosystem/infrastructure/integration-registry/IntegrationRegistryCatalogChannels.js';
import type { IntegrationManifest } from '../../contracts/core/IntegrationHubContract.js';
import { buildDefaultZavorthGuidedMissionTemplates } from '../../contracts/release/ZavorthFirstRunProductJourneyContract.js';
import {
  LOCALE_ENDONYMS,
  RTL_LOCALES,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from '../../i18n/localization/localeContracts.js';
import { BUILTIN_CATALOGS } from '../../i18n/catalogs/index.js';
import {
  getShippedChannelTranslation,
  resolveOnboardingCatalogLocale,
} from '../../i18n/catalogs/onboardingChannelCatalog.js';
import type {
  UnifiedOnboardingCatalogPayload,
  UnifiedOnboardingChannelCatalogItem,
  UnifiedOnboardingProfileCatalogItem,
  UnifiedOnboardingProviderCatalogItem,
  UnifiedOnboardingProviderCategory,
  UnifiedOnboardingProviderModelItem,
  UnifiedOnboardingProviderRuntimeStatus,
  UnifiedOnboardingSecurityPresetItem,
} from '../../ai-gateway/app/(zavorthControl)/control/onboarding/onboardingTypes.js';
import { logger } from '../../logger.js';

export interface BuildUnifiedOnboardingCatalogOptions {
  projectRoot?: string;
  probeTimeoutMs?: number;
  refresh?: boolean;
  locale?: string;
  onDebug?: (message: string) => void;
}

const CHANNEL_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  telegram: 'Telegram',
  discord: 'Discord',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  slack: 'Slack',
  signal: 'Signal',
  imessage: 'iMessage',
  teams: 'Microsoft Teams',
  email: 'Email',
  matrix: 'Matrix',
  feishu: 'Feishu',
  'google-chat': 'Google Chat',
  irc: 'IRC',
  zalo: 'Zalo',
  wecom: 'WeCom',
  weixin: 'Weixin',
  yuanbao: 'Yuanbao',
  sms: 'SMS',
  'home-assistant': 'Home Assistant',
  'voice-call': 'Voice Call',
  'google-meet': 'Google Meet',
  line: 'LINE',
  twitch: 'Twitch',
  qq: 'QQ',
  'nextcloud-talk': 'Nextcloud Talk',
  mattermost: 'Mattermost',
  'synology-chat': 'Synology Chat',
  clickclack: 'ClickClack',
  nostr: 'Nostr',
  a2a: 'A2A',
  ntfy: 'ntfy',
  x: 'X',
  twilio: 'Twilio',
  zulip: 'Zulip',
};

const DYNAMIC_CATALOG_PROVIDER_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'anthropic-direct': [PROVIDER_IDS.anthropic],
  'anthropic-vertex': ['google-vertex-anthropic', PROVIDER_IDS.anthropic],
  'bedrock-claude': ['amazon-bedrock'],
  'google-genai': ['google'],
  vertex: ['google-vertex', 'google'],
  together: ['togetherai'],
  fireworks: ['fireworks-ai'],
  kimi: ['moonshotai'],
  zhipu: ['zhipuai'],
  qwen: ['alibaba'],
  'github-models': ['github-copilot', 'github'],
  cloudflare: ['cloudflare-workers-ai'],
  'vercel-ai-gateway': ['vercel'],
};

const POPULAR_PROVIDER_PRIORITY: Readonly<Record<string, number>> = {
  openai: 1,
  anthropic: 2,
  gemini: 3,
  deepseek: 4,
  openrouter: 5,
  groq: 6,
  ollama: 7,
  lmstudio: 8,
  xai: 9,
  mistral: 10,
  together: 11,
  cohere: 12,
  perplexity: 13,
  fireworks: 14,
  cerebras: 15,
  sambanova: 16,
  kimi: 17,
  qwen: 18,
  'google-genai': 19,
  'anthropic-direct': 20,
  azure: 21,
  vertex: 22,
};

const CANONICAL_CHANNEL_IDS = new Set<string>(PLATFORM_KEYS);
const CANONICAL_MISSION_TEMPLATE_IDS = new Set<string>(
  buildDefaultZavorthGuidedMissionTemplates().map((template) => template.id),
);

type RawDynamicModel = Omit<ModelDefinition, 'providerId' | 'providerName'>;

interface SortableModelRecord {
  item: UnifiedOnboardingProviderModelItem;
  tier: number;
  knowledgeDate: string;
  isDatedSnapshot: boolean;
  reasoning: boolean;
  toolCall: boolean;
  versionTuple: number[];
}

function loadDynamicModelCatalogSafely(
  onDebug?: (message: string) => void,
): Map<string, ProviderDefinition> | null {
  try {
    return DynamicModelCatalogService.loadCatalog();
  } catch {
    onDebug?.(
      '[Unified Onboarding Catalog] dynamic model catalog cache unavailable; using static models only; error details suppressed',
    );
    return null;
  }
}

async function discoverProvidersSafely(
  projectRoot: string,
  probeTimeoutMs: number,
  onDebug?: (message: string) => void,
): Promise<Map<string, DiscoveredProviderDescriptor>> {
  const byId = new Map<string, DiscoveredProviderDescriptor>();
  try {
    const discovery = new ProviderMeshDiscoveryService({
      projectRoot,
      probeTimeoutMs,
    });
    const report = await discovery.discover();
    for (const provider of report.providers) {
      const normalized = provider.id.toLowerCase();
      byId.set(normalized, provider);
      if (normalized === 'llama_cpp') {
        byId.set('llama.cpp', provider);
      }
    }
  } catch {
    onDebug?.('[Unified Onboarding Catalog] provider mesh discovery failed; error details suppressed');
  }
  return byId;
}

async function discoverPluginsSafely(
  projectRoot: string,
  onDebug?: (message: string) => void,
): Promise<DiscoveredPluginDescriptor[]> {
  try {
    const discovery = new PluginMeshDiscoveryService({ projectRoot });
    return await discovery.discover();
  } catch {
    onDebug?.('[Unified Onboarding Catalog] plugin mesh discovery failed; error details suppressed');
    return [];
  }
}

function normalizeKnowledgeDate(value: string | undefined): string {
  if (!value) {
    return '0000-00-00';
  }
  const match = value.trim().match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!match) {
    return '0000-00-00';
  }
  const year = match[1];
  const month = match[2] ?? '00';
  const day = match[3] ?? '00';
  return `${year}-${month}-${day}`;
}

function extractVersionTuple(id: string): number[] {
  const withoutTrailingDate = id.replace(/-\d{4}-?\d{2}-?\d{2}$/, '');
  const matches = withoutTrailingDate.match(/\d+/g);
  if (!matches) {
    return [0];
  }
  return matches.slice(0, 4).map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersionTuplesDesc(left: number[], right: number[]): number {
  const maxLength = Math.max(left.length, right.length);
  for (let index = 0; index < maxLength; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) {
      return b - a;
    }
  }
  return 0;
}

function computeModelTier(model: RawDynamicModel): number {
  if (model.status === 'deprecated') {
    return 3;
  }
  const idLower = (model.id || '').toLowerCase();
  const familyLower = (model.family || '').toLowerCase();
  if (
    familyLower.includes('embedding') ||
    familyLower.includes('rerank') ||
    idLower.includes('embedding') ||
    idLower.includes('rerank')
  ) {
    return 2;
  }
  const outputModalities = model.modalities?.output;
  if (Array.isArray(outputModalities) && outputModalities.length > 0 && !outputModalities.includes('text')) {
    return 2;
  }
  if (
    idLower.startsWith('dall-e') ||
    idLower.startsWith('tts-') ||
    idLower.startsWith('whisper-') ||
    idLower.startsWith('gpt-image') ||
    idLower.startsWith('chatgpt-image') ||
    idLower.startsWith('sora-') ||
    idLower.startsWith('lyria-')
  ) {
    return 2;
  }
  return 0;
}

function collectDynamicCandidateKeys(providerId: string): string[] {
  const normalizedId = providerId.toLowerCase();
  const keys = new Set<string>([normalizedId]);
  const primaryAlias = PROVIDER_ID_TO_ALIAS[normalizedId];
  if (primaryAlias) {
    keys.add(primaryAlias.toLowerCase());
  }
  const extraAliases = DYNAMIC_CATALOG_PROVIDER_ALIASES[normalizedId];
  if (extraAliases) {
    for (const alias of extraAliases) {
      keys.add(alias.toLowerCase());
    }
  }
  return Array.from(keys);
}

function collectDynamicRecordsFromProviders(
  providers: readonly ProviderDefinition[],
): Map<string, SortableModelRecord> {
  const dynamicRecords = new Map<string, SortableModelRecord>();

  for (const dynamicProvider of providers) {
    if (!dynamicProvider?.models) {
      continue;
    }
    for (const model of Object.values(dynamicProvider.models)) {
      const modelId = model.id || '';
      if (!modelId || dynamicRecords.has(modelId)) {
        continue;
      }
      const rawMaxInputTokens = model.limit?.input;
      const maxInputTokens =
        typeof rawMaxInputTokens === 'number' &&
        Number.isFinite(rawMaxInputTokens) &&
        rawMaxInputTokens > 0
          ? rawMaxInputTokens
          : undefined;

      dynamicRecords.set(modelId, {
        item: {
          id: modelId,
          name: model.name || modelId,
          description: model.description,
          family: model.family,
          contextLength: model.limit?.context,
          ...(maxInputTokens !== undefined ? { maxInputTokens } : {}),
          maxOutputTokens: model.limit?.output,
          ...(Array.isArray(model.modalities?.input)
            ? { inputModalities: [...model.modalities.input] }
            : {}),
          ...(Array.isArray(model.modalities?.output)
            ? { outputModalities: [...model.modalities.output] }
            : {}),
          ...(typeof model.attachment === 'boolean' ? { attachment: model.attachment } : {}),
          reasoning: model.reasoning,
          toolCall: model.tool_call,
          structuredOutput: model.structured_output,
          source: 'dynamic',
        },
        tier: computeModelTier(model),
        knowledgeDate: normalizeKnowledgeDate(model.knowledge),
        isDatedSnapshot: /(?:^|-)\d{4}(?:-?\d{2})(?:-?\d{2})?$/.test(modelId),
        reasoning: Boolean(model.reasoning),
        toolCall: Boolean(model.tool_call),
        versionTuple: extractVersionTuple(modelId),
      });
    }
  }

  return dynamicRecords;
}

function sortAndMapDynamicModels(
  dynamicRecords: Map<string, SortableModelRecord>,
): UnifiedOnboardingProviderModelItem[] {
  return Array.from(dynamicRecords.values())
    .sort((left, right) => {
      if (left.tier !== right.tier) {
        return left.tier - right.tier;
      }
      if (left.knowledgeDate !== right.knowledgeDate) {
        return right.knowledgeDate.localeCompare(left.knowledgeDate);
      }
      if (left.isDatedSnapshot !== right.isDatedSnapshot) {
        return left.isDatedSnapshot ? 1 : -1;
      }
      if (left.reasoning !== right.reasoning) {
        return left.reasoning ? -1 : 1;
      }
      if (left.toolCall !== right.toolCall) {
        return left.toolCall ? -1 : 1;
      }
      const versionCmp = compareVersionTuplesDesc(left.versionTuple, right.versionTuple);
      if (versionCmp !== 0) {
        return versionCmp;
      }
      return left.item.id.localeCompare(right.item.id);
    })
    .map((record) => record.item);
}

function buildProviderModels(
  providerId: string,
  dynamicCatalog: Map<string, ProviderDefinition> | null,
  discoveredProvider?: DiscoveredProviderDescriptor,
): UnifiedOnboardingProviderModelItem[] {
  const normalizedId = providerId.toLowerCase();

  if (dynamicCatalog) {
    const dynamicKeys = collectDynamicCandidateKeys(normalizedId);
    const matchingProviders: ProviderDefinition[] = [];
    for (const key of dynamicKeys) {
      const dynamicProvider = dynamicCatalog.get(key);
      if (dynamicProvider) {
        matchingProviders.push(dynamicProvider);
      }
    }
    const dynamicRecords = collectDynamicRecordsFromProviders(matchingProviders);
    if (dynamicRecords.size > 0) {
      return sortAndMapDynamicModels(dynamicRecords);
    }
  }

  if (
    discoveredProvider?.kind === 'local_loopback' &&
    discoveredProvider.status === 'ready' &&
    discoveredProvider.availableModels.length > 0
  ) {
    return discoveredProvider.availableModels.map((modelId) => ({
      id: modelId,
      name: modelId,
      source: 'dynamic',
    }));
  }

  const staticModelsById = new Map<string, UnifiedOnboardingProviderModelItem>();
  const primaryAlias = PROVIDER_ID_TO_ALIAS[normalizedId];
  const staticKeys =
    primaryAlias && primaryAlias !== normalizedId ? [normalizedId, primaryAlias] : [normalizedId];

  for (const key of staticKeys) {
    const staticModels = PROVIDER_MODELS[key] ?? [];
    for (const model of staticModels) {
      if (!staticModelsById.has(model.id)) {
        staticModelsById.set(model.id, {
          id: model.id,
          name: model.name,
          contextLength: model.contextLength,
          source: 'static',
        });
      }
    }
  }

  return Array.from(staticModelsById.values());
}

function runtimeStatusSortRank(status: UnifiedOnboardingProviderRuntimeStatus | undefined): number {
  if (status === 'ready') return 0;
  if (status === 'configured') return 1;
  if (status === 'needs_probe') return 2;
  if (status === 'missing_auth') return 3;
  return 4;
}

function mapProfiles(): UnifiedOnboardingProfileCatalogItem[] {
  return ExperienceProfileValue.listAll().map((profile) => ({
    id: profile.id,
    label: profile.label,
    audience: profile.audience,
    summary: profile.summary,
    posture: profile.posture.toSnapshot(),
    firstMissionIds: profile.firstMissionIds.filter((id) => CANONICAL_MISSION_TEMPLATE_IDS.has(id)),
    suggestedChannels: profile.suggestedChannels.filter((id) => CANONICAL_CHANNEL_IDS.has(id)),
    suggestedCapabilities: [...profile.suggestedCapabilities],
    approvalTone: profile.approvalTone,
    riskBoundary: profile.riskBoundary,
  }));
}

function inferExtendedProviderCategory(providerId: string): UnifiedOnboardingProviderCategory {
  const lower = providerId.toLowerCase();
  if (lower.includes('router') || lower.includes('gateway')) {
    return 'aggregator';
  }
  if (lower === 'ollama' || lower === 'lmstudio' || lower === 'vllm' || lower === 'llama.cpp') {
    return 'local';
  }
  return 'cloud';
}

function resolveDynamicProviderReadiness(
  providerId: string,
  category: UnifiedOnboardingProviderCategory,
  discovered: DiscoveredProviderDescriptor | undefined,
  models: UnifiedOnboardingProviderModelItem[],
): {
  configured: boolean;
  runtimeStatus: UnifiedOnboardingProviderRuntimeStatus;
  detectedModel: string | null;
} {
  let providerConfigured = false;
  try {
    providerConfigured = isProviderConfigured(providerId);
  } catch {
    providerConfigured = false;
  }

  if (category === 'local') {
    if (discovered?.status === 'ready') {
      return {
        configured: true,
        runtimeStatus: 'ready',
        detectedModel: discovered.detectedModel ?? models[0]?.id ?? null,
      };
    }
    if (providerId === 'aigateway' && providerConfigured) {
      return {
        configured: true,
        runtimeStatus: 'configured',
        detectedModel: models[0]?.id ?? null,
      };
    }
    return {
      configured: false,
      runtimeStatus: 'needs_probe',
      detectedModel: null,
    };
  }

  if (discovered?.status === 'ready') {
    return {
      configured: true,
      runtimeStatus: 'ready',
      detectedModel: models[0]?.id ?? discovered.detectedModel ?? null,
    };
  }

  if (providerConfigured) {
    return {
      configured: true,
      runtimeStatus: 'configured',
      detectedModel: models[0]?.id ?? null,
    };
  }

  if (discovered?.status === 'needs_key') {
    return {
      configured: false,
      runtimeStatus: 'missing_auth',
      detectedModel: null,
    };
  }

  return {
    configured: false,
    runtimeStatus: 'unconfigured',
    detectedModel: null,
  };
}

function mapProviders(
  dynamicCatalog: Map<string, ProviderDefinition> | null,
  discoveredById: Map<string, DiscoveredProviderDescriptor>,
): UnifiedOnboardingProviderCatalogItem[] {
  const coveredDynamicKeys = new Set<string>();
  const indexed = UNIVERSAL_PROVIDER_CATALOG.map((entry: ProviderCatalogEntry, index: number) => {
    coveredDynamicKeys.add(entry.id.toLowerCase());
    for (const candidateKey of collectDynamicCandidateKeys(entry.id)) {
      coveredDynamicKeys.add(candidateKey);
    }

    const discovered = discoveredById.get(entry.id.toLowerCase());
    const models = buildProviderModels(entry.id, dynamicCatalog, discovered);
    const readiness = resolveDynamicProviderReadiness(
      entry.id,
      entry.category,
      discovered,
      models,
    );

    const item: UnifiedOnboardingProviderCatalogItem = {
      id: entry.id,
      name: entry.name,
      category: entry.category,
      protocol: entry.protocol,
      runtimeSupported: entry.runtimeSupported,
      selectableInDraft: true,
      authType: entry.authType ?? null,
      configured: readiness.configured,
      runtimeStatus: readiness.runtimeStatus,
      detectedModel: readiness.detectedModel,
      models,
    };

    return {
      item,
      index,
      popularRank: POPULAR_PROVIDER_PRIORITY[entry.id] ?? 999,
    };
  });

  if (dynamicCatalog) {
    let extendedIndex = UNIVERSAL_PROVIDER_CATALOG.length;
    for (const [dynamicKey, dynamicProvider] of dynamicCatalog.entries()) {
      const normalizedKey = dynamicKey.toLowerCase();
      const normalizedProviderId = (dynamicProvider.id || dynamicKey).toLowerCase();
      if (
        coveredDynamicKeys.has(normalizedKey) ||
        coveredDynamicKeys.has(normalizedProviderId)
      ) {
        continue;
      }

      const models = sortAndMapDynamicModels(
        collectDynamicRecordsFromProviders([dynamicProvider]),
      );
      if (models.length === 0) {
        continue;
      }

      coveredDynamicKeys.add(normalizedKey);
      coveredDynamicKeys.add(normalizedProviderId);

      const providerId = dynamicProvider.id || dynamicKey;
      const category = inferExtendedProviderCategory(providerId);
      const discovered = discoveredById.get(normalizedProviderId);
      const readiness = resolveDynamicProviderReadiness(
        providerId,
        category,
        discovered,
        models,
      );

      indexed.push({
        item: {
          id: providerId,
          name: dynamicProvider.name || providerId,
          category,
          protocol: 'openai_compatible',
          runtimeSupported: false,
          selectableInDraft: false,
          authType: null,
          configured: readiness.configured,
          runtimeStatus: readiness.runtimeStatus,
          detectedModel: readiness.detectedModel,
          models,
        },
        index: extendedIndex,
        popularRank: 1000,
      });
      extendedIndex += 1;
    }
  }

  indexed.sort((left, right) => {
    const leftSelectable = left.item.selectableInDraft !== false ? 0 : 1;
    const rightSelectable = right.item.selectableInDraft !== false ? 0 : 1;
    if (leftSelectable !== rightSelectable) {
      return leftSelectable - rightSelectable;
    }
    if (left.item.runtimeSupported !== right.item.runtimeSupported) {
      return left.item.runtimeSupported ? -1 : 1;
    }
    const leftConfigured = left.item.configured ? 0 : 1;
    const rightConfigured = right.item.configured ? 0 : 1;
    if (leftConfigured !== rightConfigured) {
      return leftConfigured - rightConfigured;
    }
    const leftStatusRank = runtimeStatusSortRank(left.item.runtimeStatus);
    const rightStatusRank = runtimeStatusSortRank(right.item.runtimeStatus);
    if (leftStatusRank !== rightStatusRank) {
      return leftStatusRank - rightStatusRank;
    }
    if (left.popularRank !== right.popularRank) {
      return left.popularRank - right.popularRank;
    }
    if (leftSelectable === 1 && left.item.models.length !== right.item.models.length) {
      return right.item.models.length - left.item.models.length;
    }
    return left.index - right.index;
  });

  return indexed.map((entry) => entry.item);
}

function mapSecurityPresets(): UnifiedOnboardingSecurityPresetItem[] {
  return listSecurityOperationalPresets().map((preset) => ({
    id: preset.id,
    aliases: [...preset.aliases],
    label: preset.label,
    audience: preset.audience,
    summary: preset.summary,
    securityProfile: preset.securityProfile,
    mcpPolicy: {
      profile: preset.mcpPolicy.profile,
      allowlist: [...preset.mcpPolicy.allowlist],
    },
    skillPolicy: {
      defaultPolicy: preset.skillPolicy.defaultPolicy,
      allowedSourceIds: [...preset.skillPolicy.allowedSourceIds],
      rules: preset.skillPolicy.rules.map((rule) => ({
        sourceId: rule.sourceId,
        mode: rule.mode,
        ...(rule.skillNames ? { skillNames: [...rule.skillNames] } : {}),
        reason: rule.reason,
      })),
    },
    continuousSecurity: {
      strictByDefault: preset.continuousSecurity.strictByDefault,
      requireBaseline: preset.continuousSecurity.requireBaseline,
    },
    operatorNotes: [...preset.operatorNotes],
  }));
}

function formatChannelLabel(channelId: ChannelIdValue): string {
  const override = CHANNEL_LABEL_OVERRIDES[channelId];
  if (override) {
    return override;
  }
  return channelId
    .split('-')
    .map((segment) => CHANNEL_LABEL_OVERRIDES[segment] ?? `${segment.charAt(0).toUpperCase()}${segment.slice(1)}`)
    .join(' ');
}

function readEnvMapSafely(projectRoot: string): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = { ...process.env };
  const envFiles = [path.join(projectRoot, '.env'), path.join(projectRoot, '.env.local')];
  for (const filePath of envFiles) {
    try {
      if (!fs.existsSync(filePath)) {
        continue;
      }
      const text = fs.readFileSync(filePath, 'utf8');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) {
          continue;
        }
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) {
          continue;
        }
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!merged[key]) {
          merged[key] = val;
        }
      }
    } catch (error) { logger.debug('Ignore unreadable env files', error); }
  }
  return merged;
}

function isChannelConfiguredSafely(
  channelId: ChannelIdValue,
  manifest: IntegrationManifest | undefined,
  plugins: DiscoveredPluginDescriptor[],
  envMap: Record<string, string | undefined>,
): boolean {
  const identifiers = new Set<string>([
    channelId.toLowerCase(),
    ...(manifest?.aliases.map((alias) => alias.toLowerCase()) ?? []),
  ]);

  const hasEnabledPlugin = plugins.some(
    (plugin) =>
      plugin.installed &&
      plugin.enabled &&
      identifiers.has(plugin.id.toLowerCase()),
  );
  if (hasEnabledPlugin) {
    return true;
  }

  if (manifest?.requirements && manifest.requirements.length > 0) {
    const requiredEnvReqs = manifest.requirements.filter(
      (requirement) =>
        requirement.type === 'env' &&
        requirement.required !== false &&
        typeof requirement.envKey === 'string' &&
        requirement.envKey.trim().length > 0,
    );
    if (
      requiredEnvReqs.length > 0 &&
      requiredEnvReqs.every((requirement) => {
        const key = requirement.envKey ?? '';
        const value = envMap[key];
        return typeof value === 'string' && value.trim().length > 0;
      })
    ) {
      return true;
    }
  }

  return false;
}

function mapChannels(
  plugins: DiscoveredPluginDescriptor[],
  envMap: Record<string, string | undefined>,
): UnifiedOnboardingChannelCatalogItem[] {
  const manifestById = new Map<string, IntegrationManifest>(
    INTEGRATION_CHANNEL_MANIFESTS.map((manifest) => [manifest.id, manifest]),
  );

  return PLATFORM_KEYS.map((channelId) => {
    const manifest = manifestById.get(channelId);
    const configured = isChannelConfiguredSafely(channelId, manifest, plugins, envMap);
    const requirementLabels = (manifest?.requirements ?? [])
      .map((requirement) => requirement.label)
      .filter((label): label is string => Boolean(label && label.trim().length > 0));

    if (!manifest) {
      return {
        id: channelId,
        label: formatChannelLabel(channelId),
        aliases: [],
        summary: '',
        description: '',
        hasManifest: false,
        supportLevel: null,
        category: null,
        tags: [],
        capabilities: [],
        defaultMode: null,
        safetyNotes: [],
        goodFor: [],
        requirementLabels: [],
        onboardingQuestions: [],
        configured,
      };
    }

    return {
      id: channelId,
      label: CHANNEL_LABEL_OVERRIDES[channelId] ?? manifest.label,
      aliases: [...manifest.aliases],
      summary: manifest.summary,
      description: manifest.description,
      hasManifest: true,
      supportLevel: manifest.supportLevel,
      category: manifest.category,
      tags: [...manifest.tags],
      capabilities: [...manifest.capabilities],
      defaultMode: manifest.defaultMode,
      safetyNotes: [...manifest.safetyNotes],
      goodFor: [...manifest.goodFor],
      requirementLabels,
      onboardingQuestions: manifest.onboardingQuestions.map((question) => ({
        id: question.id,
        label: question.label,
        type: question.type,
        required: question.required,
        help: question.help,
        ...(question.choices
          ? { choices: question.choices.map((entry) => ({ ...entry })) }
          : {}),
      })),
      configured,
    };
  });
}

async function refreshDynamicModelCatalogSafely(
  onDebug?: (message: string) => void,
): Promise<void> {
  const SYNC_TIMEOUT_MS = 2500;
  try {
    const { createDefaultModelCatalogSource } = await import(
      '../../domain/providers/infrastructure/catalog/defaultModelCatalogSource.js'
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      DynamicModelCatalogService.ensureFreshCatalog({
        force: true,
        source: createDefaultModelCatalogSource(),
      }),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SYNC_TIMEOUT_MS);
      }),
    ]).finally(() => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    });
    DynamicModelCatalogService.invalidateCache();
  } catch {
    onDebug?.(
      '[Unified Onboarding Catalog] live catalog refresh failed; falling back to local cache',
    );
  }
}

export async function localizeChannelsForLocale(
  channels: UnifiedOnboardingChannelCatalogItem[],
  locale: SupportedLocale,
  onDebug?: (message: string) => void,
): Promise<UnifiedOnboardingChannelCatalogItem[]> {
  if (locale === 'en') {
    return channels;
  }

  const missingEntries: Record<string, string> = {};
  const registerMissing = (english: string) => {
    const trimmed = english.trim();
    if (!trimmed) {
      return;
    }
    if (!getShippedChannelTranslation(locale, trimmed)) {
      missingEntries[`ch:${trimmed}`] = trimmed;
    }
  };

  for (const channel of channels) {
    registerMissing(channel.summary);
    registerMissing(channel.description);
    for (const label of channel.requirementLabels ?? []) {
      registerMissing(label);
    }
  }

  let dynamicTranslations: Record<string, string> = {};
  if (Object.keys(missingEntries).length > 0) {
    const ON_DEMAND_TIMEOUT_MS = 1200;
    try {
      const { ZavorthOnDemandTranslationService } = await import(
        '../../i18n/localization/ZavorthOnDemandTranslationService.js'
      );
      const service = new ZavorthOnDemandTranslationService();
      let timer: ReturnType<typeof setTimeout> | undefined;
      dynamicTranslations = await Promise.race([
        service.getOrTranslateStrings(locale, missingEntries),
        new Promise<Record<string, string>>((resolve) => {
          timer = setTimeout(() => resolve({}), ON_DEMAND_TIMEOUT_MS);
        }),
      ]).finally(() => {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      });
    } catch {
      onDebug?.('[Unified Onboarding Catalog] on-demand channel translation skipped; using shipped translations');
    }
  }

  const resolveText = (english: string): string => {
    const trimmed = english.trim();
    if (!trimmed) {
      return english;
    }
    return (
      getShippedChannelTranslation(locale, trimmed) ??
      dynamicTranslations[`ch:${trimmed}`] ??
      english
    );
  };

  return channels.map((channel) => ({
    ...channel,
    summary: resolveText(channel.summary),
    description: resolveText(channel.description),
    requirementLabels: (channel.requirementLabels ?? []).map((label) => resolveText(label)),
  }));
}

export async function buildUnifiedOnboardingCatalogPayload(
  options: BuildUnifiedOnboardingCatalogOptions = {},
): Promise<UnifiedOnboardingCatalogPayload> {
  const projectRoot = path.resolve(options.projectRoot || process.cwd());
  const probeTimeoutMs = options.probeTimeoutMs ?? 80;
  const resolvedLocale = resolveOnboardingCatalogLocale(options.locale);

  if (options.refresh === true) {
    await refreshDynamicModelCatalogSafely(options.onDebug);
  }

  const dynamicCatalog = loadDynamicModelCatalogSafely(options.onDebug);
  const [discoveredProviders, discoveredPlugins] = await Promise.all([
    discoverProvidersSafely(projectRoot, probeTimeoutMs, options.onDebug),
    discoverPluginsSafely(projectRoot, options.onDebug),
  ]);
  const envMap = readEnvMapSafely(projectRoot);
  const rawChannels = mapChannels(discoveredPlugins, envMap);
  const localizedChannels = await localizeChannelsForLocale(
    rawChannels,
    resolvedLocale,
    options.onDebug,
  );

  return {
    contractVersion: ONBOARDING_JOURNEY_CONTRACT_VERSION,
    generatedAt: new Date().toISOString(),
    modelCatalog: {
      dynamicAvailable: dynamicCatalog !== null,
      usingStaticFallback: dynamicCatalog === null,
    },
    profiles: mapProfiles(),
    providers: mapProviders(dynamicCatalog, discoveredProviders),
    securityPresets: mapSecurityPresets(),
    channels: localizedChannels,
    missionTemplates: buildDefaultZavorthGuidedMissionTemplates(),
    locales: {
      supported: [...SUPPORTED_LOCALES],
      catalogBacked: SUPPORTED_LOCALES.filter((locale) =>
        Object.prototype.hasOwnProperty.call(BUILTIN_CATALOGS, locale),
      ),
      rtl: Array.from(RTL_LOCALES),
      endonyms: { ...LOCALE_ENDONYMS },
    },
  };
}

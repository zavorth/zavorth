import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';
import type {
  PlatformCapability,
  PlatformKey,
  PlatformReadiness,
} from '../../../../contracts/core/PlatformContract.js';
import { PlatformCapabilityService } from '../../../ecosystem/application/PlatformCapabilityService.js';

import { EnvFileService, type EnvFileEntry, type EnvFileWriteReport } from '../../../workspace/application/EnvFileService.js';
import { ChannelScaffoldStrategyRegistry } from './ChannelScaffoldStrategyRegistry.js';
import type { ChannelInstallMode } from './ChannelScaffoldStrategy.js';

export type { ChannelInstallMode } from './ChannelScaffoldStrategy.js';

export type ChannelInstallPlan = {
  channelId: PlatformKey;
  label: string;
  readiness: PlatformReadiness;
  configured: boolean;
  implementationState: PlatformCapability['implementationState'];
  transport: PlatformCapability['transport'];
  currentMode: ChannelInstallMode | null;
  modes: ChannelInstallMode[];
  recommendedMode: ChannelInstallMode;
  summary: string;
  webhookPath: string | null;
  localWebhookUrl: string | null;
  publicWebhookUrl: string | null;
  requiredEnvKeys: string[];
  missingEnvKeys: string[];
  scaffoldEntries: Array<{ key: string; value: string }>;
  notes: string[];
  commands: {
    inspect: string;
    apply: string;
    doctor: string;
  };
};

export type ChannelInstallReport = {
  generatedAt: string;
  envFilePath: string;
  localBaseUrl: string;
  publicBaseUrl: string | null;
  channels: ChannelInstallPlan[];
};

export type ChannelInstallApplyReport = {
  generatedAt: string;
  channelId: PlatformKey;
  mode: ChannelInstallMode;
  env: EnvFileWriteReport;
  directoriesCreated: string[];
  report: ChannelInstallReport;
  nextSteps: string[];
};

type ChannelInstallScaffoldDeps = {
  now?: () => Date;
  envFilePath?: string;
  localBaseUrl?: string;
  publicBaseUrl?: string | null;
  projectRoot?: string;
  platformCapabilityService?: Pick<PlatformCapabilityService, 'getCapabilities'>;
  envFileService?: EnvFileService;
  channelScaffoldStrategyRegistry?: ChannelScaffoldStrategyRegistry;
  existsSync?: typeof fs.existsSync;
  mkdirSync?: typeof fs.mkdirSync;
};

const CHANNEL_LABELS: Partial<Record<PlatformKey, string>> = {
  telegram: 'Telegram',
  discord: 'Discord',
  slack: 'Slack',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  signal: 'Signal',
  imessage: 'iMessage',
  teams: 'Microsoft Teams',
  email: 'Email',
};

export class ChannelInstallScaffoldService {
  private readonly now: () => Date;
  private readonly envFilePath: string;
  private readonly localBaseUrl: string;
  private readonly publicBaseUrl: string | null;
  private readonly projectRoot: string;
  private readonly platforms: Pick<PlatformCapabilityService, 'getCapabilities'>;
  private readonly envFiles: EnvFileService;
  private readonly strategies: ChannelScaffoldStrategyRegistry;
  private readonly existsSync: typeof fs.existsSync;
  private readonly mkdirSync: typeof fs.mkdirSync;

  constructor(deps: ChannelInstallScaffoldDeps = {}) {
    this.now = deps.now || (() => new Date());
    this.envFilePath = path.resolve(deps.envFilePath || path.join(config.projectRoot, '.env'));
    this.localBaseUrl = String(
      deps.localBaseUrl
      || `http://${config.zavorthWebHost}:${config.zavorthWebPort}`,
    )
      .trim()
      .replace('://0.0.0.0:', '://127.0.0.1:');
    this.publicBaseUrl = String((deps.publicBaseUrl ?? config.zavorthPublicBaseUrl) || '').trim() || null;
    this.projectRoot = path.resolve(deps.projectRoot || config.projectRoot);
    this.platforms = deps.platformCapabilityService || new PlatformCapabilityService();
    this.envFiles = deps.envFileService || new EnvFileService();
    this.strategies = deps.channelScaffoldStrategyRegistry || new ChannelScaffoldStrategyRegistry();
    this.existsSync = deps.existsSync || fs.existsSync.bind(fs);
    this.mkdirSync = deps.mkdirSync || fs.mkdirSync.bind(fs);
  }

  public buildReport(): ChannelInstallReport {
    const capabilities = this.platforms.getCapabilities();
    const envMap = this.envFiles.readMap(this.envFilePath);
    return {
      generatedAt: this.now().toISOString(),
      envFilePath: this.envFilePath,
      localBaseUrl: this.localBaseUrl,
      publicBaseUrl: this.publicBaseUrl,
      channels: capabilities.map((capability) => this.buildPlan(capability, envMap)),
    };
  }

  public buildPlanForChannel(channelId: PlatformKey, mode?: ChannelInstallMode | null): ChannelInstallPlan {
    const capability = this.platforms.getCapabilities().find((entry) => entry.platform === channelId);
    if (!capability) {
      throw new Error(`Unsupported channel: ${channelId}.`);
    }
    const envMap = this.envFiles.readMap(this.envFilePath);
    return this.buildPlan(capability, envMap, mode || null);
  }

  public applyScaffold(input: {
    channelId: PlatformKey;
    mode: ChannelInstallMode;
    extraEntries?: EnvFileEntry[];
  }): ChannelInstallApplyReport {
    const definition = this.strategies.get(input.channelId).buildModeDefinition(input.mode);
    const baseEntries = definition.scaffoldEntries(this.projectRoot);
    const extraEntries = Array.isArray(input.extraEntries) ? input.extraEntries : [];

    // Security Defense-in-Depth: whitelist extraEntries keys to prevent env pollution/hijack
    const allowedKeys = new Set(baseEntries.map((entry) => entry.key));
    const filteredExtraEntries = extraEntries.filter((entry) => allowedKeys.has(entry.key));

    const env = this.envFiles.upsertEntries(this.envFilePath, [...baseEntries, ...filteredExtraEntries]);
    const directoriesCreated: string[] = [];

    for (const directory of definition.directories(this.projectRoot)) {
      const target = path.resolve(directory);
      if (!this.existsSync(target)) {
        this.mkdirSync(target, { recursive: true });
        directoriesCreated.push(target);
      }
    }

    return {
      generatedAt: this.now().toISOString(),
      channelId: input.channelId,
      mode: input.mode,
      env,
      directoriesCreated,
      report: this.buildReport(),
      nextSteps: definition.nextSteps(this.buildWebhookUrl(definition.webhookPath, true)),
    };
  }

  public buildScaffoldEntries(channelId: PlatformKey, mode: ChannelInstallMode): EnvFileEntry[] {
    return this.strategies.get(channelId).buildModeDefinition(mode).scaffoldEntries(this.projectRoot);
  }

  private buildPlan(
    capability: PlatformCapability,
    envMap: Record<string, string>,
    forcedMode: ChannelInstallMode | null = null,
  ): ChannelInstallPlan {
    const strategy = this.strategies.get(capability.platform);
    const currentMode = strategy.detectCurrentMode(envMap);
    const recommendedMode = strategy.recommendedMode;
    const activeMode = forcedMode || currentMode || recommendedMode;
    const definition = strategy.buildModeDefinition(activeMode);

    return {
      channelId: capability.platform,
      label: CHANNEL_LABELS[capability.platform] || capability.platform,
      readiness: capability.readiness,
      configured: capability.configured,
      implementationState: capability.implementationState,
      transport: capability.transport,
      currentMode,
      modes: [...strategy.modes],
      recommendedMode,
      summary: definition.summary,
      webhookPath: definition.webhookPath,
      localWebhookUrl: this.buildWebhookUrl(definition.webhookPath, false),
      publicWebhookUrl: this.buildWebhookUrl(definition.webhookPath, true),
      requiredEnvKeys: definition.requiredEnvKeys,
      missingEnvKeys: definition.requiredEnvKeys.filter((key) => !String(envMap[key] || '').trim()),
      scaffoldEntries: definition.scaffoldEntries(this.projectRoot).map((entry) => ({
        key: entry.key,
        value: entry.value,
      })),
      notes: [...capability.notes, ...definition.nextSteps(this.buildWebhookUrl(definition.webhookPath, true))],
      commands: {
        inspect: 'npm run channels:install -- --json',
        apply: `npm run channels:install -- --channel ${capability.platform} --mode ${activeMode} --apply`,
        doctor: 'npm run test:channels:smoke',
      },
    };
  }

  private buildWebhookUrl(webhookPath: string | null, preferPublic: boolean): string | null {
    if (!webhookPath) {
      return null;
    }
    const baseUrl = preferPublic ? this.publicBaseUrl : this.localBaseUrl;
    if (!baseUrl) {
      return null;
    }
    return `${String(baseUrl).replace(/\/+$/, '')}${webhookPath}`;
  }
}

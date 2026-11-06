import type { WorkspaceTaskKind, WorkspaceTaskSubtype } from '../../../../contracts/runtime/ProviderControlPlaneOpsPort.js';
import type { ModelPickerContract } from '../../../../contracts/provider/ModelPickerContract.js';
import { ModelPickerContractService } from '../../infrastructure/ModelPickerContractService.js';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../catalog/UniversalProviderCatalog.js';
import type {
  ProviderStatusSummary,
  ContentNegotiationAudit,
  ProviderDoctorReport as UniversalProviderDoctorReport,
} from '../../domain/models/ProviderDoctorModels.js';
import {
  ProviderControlPlaneService,
  type ProviderCatalogEntry,
  type ProviderProfile,
  type ProviderProfileRecommendation,
} from './ProviderControlPlaneService.js';

export type ProviderDoctorReport = {
  activeProviderName: string;
  activeModelName: string;
  preferredZavorthBridgeModel: string | null;
  providers: ProviderCatalogEntry[];
  readyProviders: ProviderCatalogEntry[];
  pendingConfigProviders: ProviderCatalogEntry[];
  probeProviders: ProviderCatalogEntry[];
  profiles: ProviderProfile[];
  recommendedProfile: ProviderProfileRecommendation;
  modelPicker: ModelPickerContract;
  recommendations: string[];
};

type ProviderDoctorRuntime = {
  providerControlPlane?: ProviderControlPlaneService;
};

export class ProviderDoctorService {
  private readonly providerControlPlane: ProviderControlPlaneService;

  constructor(runtime: ProviderDoctorRuntime = {}) {
    this.providerControlPlane = runtime.providerControlPlane || new ProviderControlPlaneService();
  }

  public inspect(
    options: {
      taskKind?: WorkspaceTaskKind;
      taskSubtype?: WorkspaceTaskSubtype;
      workspaceMemory?: Record<string, unknown> | null | undefined;
      preferredZavorthBridgeModel?: string | null;
      includeAdvanced?: boolean;
    } = {},
  ): ProviderDoctorReport {
    const taskKind = options.taskKind || 'code';
    const taskSubtype = options.taskSubtype || 'general';
    const providers = this.providerControlPlane.listProviders({
      includeAdvanced: options.includeAdvanced,
    });
    const readyProviders = providers.filter((entry) => entry.readiness === 'ready');
    const pendingConfigProviders = providers.filter((entry) => entry.readiness === 'needs_config');
    const probeProviders = providers.filter((entry) => entry.readiness === 'needs_probe');
    const profiles = this.providerControlPlane.listProfiles();
    const recommendedProfile = this.providerControlPlane.recommendProfileForTask(taskKind, taskSubtype, {
      workspaceMemory: options.workspaceMemory,
    });
    const modelPicker = new ModelPickerContractService({
      providerControlPlane: this.providerControlPlane,
    }).buildContract({
      includeAdvanced: options.includeAdvanced === true,
    });
    const activeProviderName = this.providerControlPlane.getCurrentConversationalProvider();
    const activeModelName = this.providerControlPlane.getCurrentConversationalModel();
    const preferredZavorthBridgeModel = String(options.preferredZavorthBridgeModel || '').trim() || null;

    return {
      activeProviderName,
      activeModelName,
      preferredZavorthBridgeModel,
      providers,
      readyProviders,
      pendingConfigProviders,
      probeProviders,
      profiles,
      recommendedProfile,
      modelPicker,
      recommendations: this.buildRecommendations({
        activeProviderName,
        readyProviders,
        pendingConfigProviders,
        probeProviders,
        recommendedProfile,
      }),
    };
  }

  public renderStatusReport(
    options: {
      taskKind?: WorkspaceTaskKind;
      taskSubtype?: WorkspaceTaskSubtype;
      workspaceMemory?: Record<string, unknown> | null | undefined;
      preferredZavorthBridgeModel?: string | null;
      includeAdvanced?: boolean;
    } = {},
  ): string {
    const report = this.inspect(options);
    const lines = [
      'Zavorth models and providers',
      '',
      `Current primary provider: ${report.activeProviderName}`,
      `Current conversational model: ${report.activeModelName}`,
      `Preferred ZavorthBridge model: ${report.preferredZavorthBridgeModel || 'not set yet'}`,
      '',
      `Providers ready now: ${this.formatProviderList(report.readyProviders)}`,
      `Providers needing configuration: ${this.formatProviderList(report.pendingConfigProviders)}`,
      `Providers needing local/runtime probe: ${this.formatProviderList(report.probeProviders)}`,
      '',
      `Recommended profile for this stage: ${report.recommendedProfile.profile.label}`,
      `Suggested route: ${this.formatPreferredOrder(report.recommendedProfile.profile)}`,
      `Current learned strategy: ${report.recommendedProfile.strategy.providerName}${report.recommendedProfile.strategy.modelName ? `/${report.recommendedProfile.strategy.modelName}` : ''}`,
      '',
      'Useful profiles:',
    ];

    for (const profile of report.profiles) {
      lines.push(`- ${profile.label}: ${profile.summary} | order ${this.capRoute(profile.preferredOrder)}`);
    }

    if (report.recommendations.length > 0) {
      lines.push('', 'Recommendations:');
      for (const recommendation of report.recommendations) {
        lines.push(`- ${recommendation}`);
      }
    }

    return lines.join('\n');
  }

  private buildRecommendations(input: {
    activeProviderName: string;
    readyProviders: ProviderCatalogEntry[];
    pendingConfigProviders: ProviderCatalogEntry[];
    probeProviders: ProviderCatalogEntry[];
    recommendedProfile: ProviderProfileRecommendation;
  }): string[] {
    const lines: string[] = [];
    const activeReady = input.readyProviders.some((entry) => {
      return entry.id === input.activeProviderName || entry.effectiveProviderName === input.activeProviderName;
    });

    if (!input.readyProviders.length) {
      lines.push('No cloud provider is ready right now; configure at least one provider credential first.');
    } else if (!activeReady) {
      const fallback = input.readyProviders[0];
      lines.push(
        `The current provider is not ready; consider switching to ${fallback.label.toLowerCase()} with /model ${fallback.id}.`,
      );
    }

    if (input.probeProviders.length > 0) {
      lines.push('local/hybrid routes need an operational probe before becoming the runtime default.');
    }

    if (input.recommendedProfile.profile.id === 'coding') {
      lines.push('For heavy coding, keep a high-capability coding provider ready and a second configured provider as fallback.');
    }

    if (input.recommendedProfile.profile.id === 'budget') {
      lines.push('For low cost, choose the ready provider profile with the lowest configured cost tier.');
    }

    return lines;
  }

  private formatProviderList(entries: ProviderCatalogEntry[]): string {
    if (!entries.length) {
      return 'none';
    }

    return entries
      .map((entry) => {
        const alias = entry.aliases.length ? ` (alias: ${entry.aliases.join(', ')})` : '';
        const model = entry.currentModel ? `/${entry.currentModel}` : '';
        return `${entry.id}${model}${alias}`;
      })
      .join(', ');
  }

  private formatPreferredOrder(profile: ProviderProfile): string {
    return this.capRoute(profile.preferredOrder);
  }

  /** Keeps doctor output inside channel render limits: head of the chain + honest count. */
  private capRoute(order: string[], limit = 8): string {
    if (order.length <= limit) {
      return order.join(' -> ');
    }
    return `${order.slice(0, limit).join(' -> ')} -> (+${order.length - limit} more configured)`;
  }

  public auditUniversalProviders(env: NodeJS.ProcessEnv = process.env): UniversalProviderDoctorReport {
    const multimodalKnown = new Set([
      'openai',
      'anthropic',
      'anthropic-direct',
      'anthropic-vertex',
      'bedrock-claude',
      'gemini',
      'google-genai',
    ]);

    const summaries: ProviderStatusSummary[] = [];
    const multimodalReady: string[] = [];
    const textOnlyReady: string[] = [];

    for (const entry of UNIVERSAL_PROVIDER_CATALOG) {
      const secretEnvKeys = entry.envKeys && entry.envKeys.length ? entry.envKeys : [entry.envKey];
      const activeKey = secretEnvKeys.find((k) => Boolean(env[k] && String(env[k]).trim().length > 0));
      const configured = Boolean(activeKey);
      const supportsVision = multimodalKnown.has(entry.id);

      if (configured) {
        if (supportsVision) {
          multimodalReady.push(entry.name);
        } else {
          textOnlyReady.push(entry.name);
        }
      }

      summaries.push({
        id: entry.id,
        name: entry.name,
        category: entry.category,
        configured,
        secretEnvKeys,
        activeSecretKey: activeKey,
        defaultModel: entry.defaultModel,
        modelHint: entry.defaultModel || 'auto',
        source: configured ? 'env' : 'missing',
        protocol: entry.protocol,
        supportsVision,
        healthStatus: configured ? 'healthy' : 'unconfigured',
      });
    }

    const configuredCount = summaries.filter((s) => s.configured).length;
    const ready = configuredCount > 0;
    const recommendations: string[] = [];
    const nextActions: string[] = [];

    if (!ready) {
      recommendations.push('No AI provider credentials detected in environment.');
      recommendations.push('Run `zavorth setup` to configure a provider (e.g. Gemini, OpenAI, or Anthropic).');
      nextActions.push('zavorth setup');
    } else {
      recommendations.push(`${configuredCount} provider(s) configured and ready for execution.`);
      nextActions.push('zavorth chat');
    }

    const contentNegotiationRecommendations: string[] = [];
    if (multimodalReady.length === 0 && ready) {
      contentNegotiationRecommendations.push(
        'No native multimodal provider is active. Image inputs will be converted or routed via text representations.',
      );
    }

    const contentNegotiation: ContentNegotiationAudit = {
      active: multimodalReady.length > 0,
      multimodalReadyProviders: multimodalReady,
      textOnlyProviders: textOnlyReady,
      extractorReady: true,
      recommendations: contentNegotiationRecommendations,
    };

    return {
      timestamp: new Date().toISOString(),
      ready,
      configuredCount,
      totalProvidersCount: summaries.length,
      providers: summaries,
      recommendations,
      nextActions,
      contentNegotiation,
    };
  }
}

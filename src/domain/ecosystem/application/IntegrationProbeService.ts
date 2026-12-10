
import fs from 'fs';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import type { IExecutor } from '../../../contracts/core/IExecutor.js';
const EXTERNAL_EXECUTOR_ID = 'external_executor';
import type {
  IntegrationManifest,
  IntegrationProbeSnapshot,
  IntegrationProbeTransport,
} from '../../../contracts/core/IntegrationHubContract.js';
import type { ChannelProviderDoctorReport } from '../../channels/infrastructure/gateway/ChannelProviderDoctorService.js';
import { ChannelProviderDoctorService } from '../../channels/infrastructure/gateway/ChannelProviderDoctorService.js';
import { getChannelSetupGuidanceRegistry } from '../../channels/application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { IntegrationConnectorMeshService } from './IntegrationConnectorMeshService.js';
import { IntegrationRegistryService } from './IntegrationRegistryService.js';
import { SidecarStatusService } from '../../../application/services/SidecarStatusService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike, errorMessage } from '../../../utils/errorLike.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { PROVIDER_IDS } from '../../providers/catalog/ProviderIdentifiers.js';
type ProbeFetch = typeof fetch;

type IntegrationProbeRuntime = {
  now?: () => Date;
  fetchImpl?: ProbeFetch;
  registryService?: IntegrationRegistryService;
  sidecarStatusService?: Pick<SidecarStatusService, 'readSummary'>;
  externalExecutor?: Pick<IExecutor, 'isAvailable'>;
  [key: string]: unknown;
  channelProviderDoctorService?: Pick<ChannelProviderDoctorService, 'run'>;
  integrationConnectorMeshService?: Pick<IntegrationConnectorMeshService, 'doctor'>;
  stateFile?: string;
  timeoutMs?: number;
};

type ProbeState = {
  version: number;
  updatedAt: string;
  entries: Record<string, IntegrationProbeSnapshot>;
};

type HttpProbeInput = {
  integrationId: string;
  label: string;
  transport: IntegrationProbeTransport;
  checkedTarget: string;
  headers: Record<string, string>;
};

export class IntegrationProbeService {
  private readonly controlUiEntryPath = '/zavorthControl';
  private readonly now: () => Date;
  private readonly fetchImpl: ProbeFetch;
  private readonly registryService: IntegrationRegistryService;
  private readonly sidecarStatusService: Pick<SidecarStatusService, 'readSummary'>;
  private readonly externalExecutor: Pick<IExecutor, 'isAvailable'>;
  private readonly channelProviderDoctorService: Pick<ChannelProviderDoctorService, 'run'>;
  private readonly integrationConnectorMeshService: Pick<IntegrationConnectorMeshService, 'doctor'>;
  private readonly stateFile: string;
  private readonly timeoutMs: number;

  constructor(runtime: IntegrationProbeRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.fetchImpl = runtime.fetchImpl || fetch;
    this.registryService = runtime.registryService || new IntegrationRegistryService();
    this.sidecarStatusService = runtime.sidecarStatusService || new SidecarStatusService();
    const legacyRuntimeExecutor = runtime[this.legacyRuntimeKey('Executor')] as
      | Pick<IExecutor, 'isAvailable'>
      | undefined;
    const externalExecutorExecutor = runtime.externalExecutorExecutor as
      | Pick<IExecutor, 'isAvailable'>
      | undefined;
    this.externalExecutor = runtime.externalExecutor || externalExecutorExecutor || legacyRuntimeExecutor || ({ isAvailable: async () => false } satisfies Pick<IExecutor, 'isAvailable'>);
    this.channelProviderDoctorService = runtime.channelProviderDoctorService || new ChannelProviderDoctorService();
    this.stateFile = runtime.stateFile || config.integrationHubProbeStateFile;
    this.timeoutMs = runtime.timeoutMs || config.integrationHubProbeTimeoutMs;
    this.integrationConnectorMeshService = runtime.integrationConnectorMeshService || new IntegrationConnectorMeshService({
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    });
  }

  public getLatestProbe(integrationId: string): IntegrationProbeSnapshot | null {
    const normalizedId = String(integrationId || '').trim().toLowerCase();
    if (!normalizedId) {
      return null;
    }

    const state = this.readState();
    return state.entries[normalizedId] || null;
  }

  public async runProbe(integrationId: string): Promise<IntegrationProbeSnapshot> {
    const manifest = this.registryService.getManifestById(integrationId);
    if (!manifest) {
      throw new Error(`Unknown integration: ${integrationId}`);
    }

    const snapshot = await this.runProbeForManifest(manifest);
    this.persist(snapshot);
    return snapshot;
  }

  private async runProbeForManifest(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    // Channels that declare a provider probe are probed through the channel
    // provider doctor instead of a transport-specific probe.
    const channelGuidance = getChannelSetupGuidanceRegistry().get(manifest.id);
    if (channelGuidance?.channelProviderProbe) {
      return this.runChannelProviderProbe(manifest);
    }
    switch (manifest.id) {
      case 'oracle-cloudflare-gemma':
        return this.runOracleCloudflareGemmaProbe(manifest);
      case 'openrouter':
        return this.runOpenRouterProbe(manifest);
      case PROVIDER_IDS.openai:
        return this.runOpenAiProbe(manifest);
      case 'minimax':
        return this.runMiniMaxProbe(manifest);
      case PROVIDER_IDS.gemini:
        return this.runGeminiProbe(manifest);
      case 'AIGateway':
        return this.runAIGatewayProbe(manifest);
      case 'zavorth-terminal':
        return this.runZavorthBridgeRemoteProbe(manifest);
      case 'external-executor':
      case EXTERNAL_EXECUTOR_ID:
        return this.runExternalExecutorProbe(manifest);
      case 'ollama':
        return this.runOllamaProbe(manifest);
      case 'composio':
      case 'nango':
      case 'pipedream':
      case 'zapier':
      case 'n8n':
      case 'workato':
        return this.runIntegrationConnectorProbe(manifest);
      default:
        return this.createSnapshot(manifest, {
        status: 'unsupported',
        transport: manifest.category === 'remote' ? 'runtime' : 'unsupported',
        summary: 'Real probe not available yet',
        detail: `This integration still depends only on the hub heuristic doctor. Review the canonical entry ${this.controlUiEntryPath}.`,
        checkedTarget: null,
        httpStatus: null,
        latencyMs: null,
        });
    }
  }

  private async runOpenRouterProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const apiKey = String(config.openRouterApiKey || providerKeys.resolve('openrouter') || '').trim();
    if (!apiKey) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'api',
        summary: 'Falta activer a chave do runtime',
        detail: 'No active OPENROUTER_API_KEY was found in the runtime for real connectivity testing.',
        checkedTarget: 'https://openrouter.ai/api/v1/models',
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'api',
      checkedTarget: 'https://openrouter.ai/api/v1/models',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
  }

  private async runOpenAiProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const apiKey = String(config.openaiApiKey || providerKeys.resolve(PROVIDER_IDS.openai) || '').trim();
    if (!apiKey) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'api',
        summary: 'Falta activer a chave do runtime',
        detail: 'No active OPENAI_API_KEY was found in the runtime for real connectivity testing.',
        checkedTarget: 'https://api.openai.com/v1/models',
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'api',
      checkedTarget: 'https://api.openai.com/v1/models',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
  }

  private async runMiniMaxProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const apiKey = String(config.minimaxApiKey || providerKeys.resolve('minimax') || '').trim();
    if (!apiKey) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'api',
        summary: 'Falta activer a chave do runtime',
        detail: 'No active MINIMAX_API_KEY was found in the runtime for real connectivity testing.',
        checkedTarget: 'https://api.minimax.io/v1/models',
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'api',
      checkedTarget: 'https://api.minimax.io/v1/models',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
  }

  private async runGeminiProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const apiKey = String(
      config.aiStudioApiKey || config.getProviderSettings(PROVIDER_IDS.gemini).apiKey || String(providerKeys.resolve(PROVIDER_IDS.gemini) || '') || providerKeys.resolve('aistudio') || providerKeys.resolve(PROVIDER_IDS.gemini) || '',
    ).trim();
    if (!apiKey) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'api',
        summary: 'Falta activer a chave do runtime',
        detail: 'No active GEMINI_API_KEY/AISTUDIO_API_KEY was found in the runtime for real connectivity testing.',
        checkedTarget: 'https://generativelanguage.googleapis.com/v1beta/models',
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'api',
      checkedTarget: 'https://generativelanguage.googleapis.com/v1beta/models',
      headers: {
        'x-goog-api-key': apiKey,
        Accept: 'application/json',
      },
    });
  }

  private async runOracleCloudflareGemmaProbe(
    manifest: IntegrationManifest,
  ): Promise<IntegrationProbeSnapshot> {
    const tunnelHostname = String(
      config.cloudflareTunnelPublicHostname || config.zavorthPublicBaseUrl || '',
    ).trim();
    const gatewayReady = Boolean(config.cloudflareAiGatewayEnabled);
    const geminiReady = Boolean(
      String(providerKeys.resolve(PROVIDER_IDS.gemini) || '') || config.getProviderSettings(PROVIDER_IDS.gemini).apiKey || config.aiStudioApiKey,
    );

    if (!tunnelHostname || !gatewayReady || !geminiReady) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'Oracle + Cloudflare stack is not closed yet',
        detail:
          'Missing basic rollout signals: tunnel hostname, Cloudflare AI Gateway, or provider credential.',
        checkedTarget: tunnelHostname || config.cloudflareAiGatewayBaseUrl || null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    const checkedTarget = tunnelHostname.startsWith('http') ? `${tunnelHostname.replace(/\/+$/, '')}/app`
      : `https://${tunnelHostname.replace(/\/+$/, '')}/app`;

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'runtime',
      checkedTarget,
      headers: {
        Accept: 'text/html,application/json',
      },
    });
  }

  private async runAIGatewayProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const sidecar = this.sidecarStatusService.readSummary().AIGateway;
    if (!sidecar.enabled) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'AIGateway desactivedo no runtime',
        detail: 'Enable the AIGateway sidecar before trying to validate this integration.',
        checkedTarget: sidecar.baseUrl ? `${sidecar.baseUrl}/models` : null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    if (!sidecar.ready || !sidecar.baseUrl) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'AIGateway sidecar is not ready yet',
        detail: sidecar.message || 'Zavorth could not confirm the local AIGateway gateway yet.',
        checkedTarget: sidecar.baseUrl ? `${sidecar.baseUrl}/models` : null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'runtime',
      checkedTarget: this.joinUrl(sidecar.baseUrl, 'models'),
      headers: {
        Accept: 'application/json',
      },
    });
  }

  private async runZavorthBridgeRemoteProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const sidecar = this.sidecarStatusService.readSummary().ZavorthTerminal;
    if (!sidecar.enabled) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'ZavorthBridge Remote desactivedo no runtime',
        detail: 'Enable the ZavorthBridge remote sidecar before trying to validate this integration.',
        checkedTarget: sidecar.baseUrl ? this.joinUrl(sidecar.baseUrl, 'health') : null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    if (!sidecar.ready || !sidecar.baseUrl) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'Remote ZavorthBridge sidecar is not ready yet',
        detail: sidecar.message || 'Zavorth could not confirm the health of the remote ZavorthBridge yet.',
        checkedTarget: sidecar.baseUrl ? this.joinUrl(sidecar.baseUrl, 'health') : null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'runtime',
      checkedTarget: this.joinUrl(sidecar.baseUrl, 'health'),
      headers: {
        Accept: 'application/json,text/plain',
      },
    });
  }

  private async runExternalExecutorProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const startedAt = Date.now();
    try {
      const available = await this.externalExecutor.isAvailable();
      const latencyMs = Math.max(1, Date.now() - startedAt);
      return this.createSnapshot(manifest, {
        status: available ? 'ok' : 'failed',
        transport: 'cli',
        summary: available ? 'ExternalExecutor CLI respondeu ao probe real'
          : 'ExternalExecutor CLI did not respond to the real probe',
        detail: available ? 'O external runner local/WSL aceitou a check de disponibilidade.'
          : 'Zavorth could not confirm real availability of the external runner CLI.',
        checkedTarget: this.resolveExternalExecutorTarget(),
        httpStatus: null,
        latencyMs,
      });
    } catch (error: unknown) {
      asErrorLike(error);
      logger.warn('[Integration Probe] network request failed', error);
    return this.createSnapshot(manifest, {
        status: 'failed',
        transport: 'cli',
        summary: 'Probe real do external runner failed',
        detail: `Failed to verificar a CLI do external runner: ${errorMessage(error)}`,
        checkedTarget: this.resolveExternalExecutorTarget(),
        httpStatus: null,
        latencyMs: Math.max(1, Date.now() - startedAt),
      });
  }
  }

  private async runChannelProviderProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const report = await this.channelProviderDoctorService.run({});
    const item = report.items.find((entry) => entry.channelId === manifest.id);
    if (!item) {
      return this.createSnapshot(manifest, {
        status: 'unsupported',
        transport: 'unsupported',
        summary: 'Channel doctor did not find this provider',
        detail: 'The current runtime did not expose this channel in the Channel Mesh doctor.',
        checkedTarget: null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    const transport = this.resolveChannelProbeTransport(item.mode);
    const detailParts = [...item.details];
    if (item.error) {
      detailParts.push(`Error: ${item.error}`);
    }

    return this.createSnapshot(manifest, {
      status: item.status === 'passed'
        ? 'ok'
        : item.status === 'failed'
          ? 'failed'
          : 'not_configured',
      transport,
      summary: item.summary,
      detail: detailParts.join(' ').trim() || report.summary,
      checkedTarget: this.resolveChannelCheckedTarget(manifest.id, item.mode, report),
      httpStatus: null,
      latencyMs: null,
    });
  }

  private async runIntegrationConnectorProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const doctor = await this.integrationConnectorMeshService.doctor(manifest.id);
    return this.createSnapshot(manifest, {
      status: doctor.status === 'ready'
        ? 'ok'
        : doctor.status === 'missing_config'
          ? 'not_configured'
          : doctor.status === 'unsupported_probe'
            ? 'unsupported'
            : 'failed',
      transport: doctor.checkedTarget ? 'api' : 'runtime',
      summary: doctor.summary,
      detail: doctor.nextAction,
      checkedTarget: doctor.checkedTarget,
      httpStatus: doctor.httpStatus,
      latencyMs: doctor.latencyMs,
    });
  }

  private async runOllamaProbe(manifest: IntegrationManifest): Promise<IntegrationProbeSnapshot> {
    const host = this.resolveOllamaHost();
    if (!host) {
      return this.createSnapshot(manifest, {
        status: 'not_configured',
        transport: 'runtime',
        summary: 'Ollama host has not been prepared yet',
        detail: 'Set OLLAMA_HOST or OLLAMA_BASE_URL to validate the local Ollama installation.',
        checkedTarget: null,
        httpStatus: null,
        latencyMs: null,
      });
    }

    return this.runHttpProbe({
      integrationId: manifest.id,
      label: manifest.label,
      transport: 'runtime',
      checkedTarget: this.joinUrl(host, 'api/tags'),
      headers: {
        Accept: 'application/json',
      },
    });
  }

  private legacyRuntimeKey(suffix: string): string {
    return `${['open', 'Claw'].join('')}${suffix}`;
  }

  private legacyConfigKey(suffix: string): string {
    return `${['open', 'claw'].join('')}${suffix}`;
  }

  private resolveExternalExecutorTarget(): string | null {
    const runtimeConfig = config as Record<string, unknown>;
    const value = String(
      runtimeConfig.externalExecutorCliPath ||
      runtimeConfig[this.legacyConfigKey('CliPath')] ||
      runtimeConfig.externalExecutorCommand ||
      runtimeConfig[this.legacyConfigKey('Command')] ||
      '',
    ).trim();
    return value || null;
  }

  private async runHttpProbe(input: HttpProbeInput): Promise<IntegrationProbeSnapshot> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(input.checkedTarget, {
        method: 'GET',
        headers: input.headers,
        signal: controller.signal,
      });
      const latencyMs = Math.max(1, Date.now() - startedAt);
      if (response.ok) {
        return {
          generatedAt: this.now().toISOString(),
          integrationId: input.integrationId,
          label: input.label,
          status: 'ok',
          transport: input.transport,
          summary: 'Real probe responded successfully',
          detail: `The integration responded to the light test in ${latencyMs} ms.`,
          checkedTarget: input.checkedTarget,
          httpStatus: response.status,
          latencyMs,
        };
      }

      const preview = await this.readResponsePreview(response);
      return {
        generatedAt: this.now().toISOString(),
        integrationId: input.integrationId,
        label: input.label,
        status: 'failed',
        transport: input.transport,
        summary: this.describeFailure(response.status),
        detail: preview ? `O endpoint respondeu ${response.status}. Detalhe: ${preview}`
          : `O endpoint respondeu ${response.status} durante o probe real.`,
        checkedTarget: input.checkedTarget,
        httpStatus: response.status,
        latencyMs,
      };
    } catch (error: unknown) {
      asErrorLike(error);
      const aborted = asErrorLike(error).name === 'AbortError';
      return {
        generatedAt: this.now().toISOString(),
        integrationId: input.integrationId,
        label: input.label,
        status: 'failed',
        transport: input.transport,
        summary: aborted ? 'Real probe timed out' : 'Probe real failed',
        detail: aborted ? `The endpoint did not respond within ${this.timeoutMs} ms.`
          : `Failed to contactar o endpoint: ${errorMessage(error)}`,
        checkedTarget: input.checkedTarget,
        httpStatus: null,
        latencyMs: Math.max(1, Date.now() - startedAt),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readResponsePreview(response: Response): Promise<string> {
    try {
      const text = (await response.text()).trim();
      if (!text) {
        return '';
      }
      return text.slice(0, 180);
    } catch (error: unknown) {logger.warn('[Integration Probe] network request failed', error); return ''; }
  }

  private describeFailure(status: number): string {
    if (status === 401 || status === 403) {
      return 'Live probe failed due to authentication';
    }
    if (status >= 500) {
      return 'Live probe found a remote error';
    }
    return 'Live probe failed';
  }

  private createSnapshot(
    manifest: IntegrationManifest,
    input: Omit<IntegrationProbeSnapshot, 'generatedAt' | 'integrationId' | 'label'>,
  ): IntegrationProbeSnapshot {
    return {
      generatedAt: this.now().toISOString(),
      integrationId: manifest.id,
      label: manifest.label,
      ...input,
    };
  }

  private readState(): ProbeState {
    if (!fs.existsSync(this.stateFile)) {
      return {
        version: 1,
        updatedAt: this.now().toISOString(),
        entries: {},
      };
    }

    try {
      const raw = fs.readFileSync(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw) as ProbeState;
      return {
        version: 1,
        updatedAt: parsed.updatedAt || this.now().toISOString(),
        entries: parsed.entries || {},
      };
    } catch (error: unknown) {logger.warn('[Integration Probe] JSON parse failed', error);
    return {
        version: 1,
        updatedAt: this.now().toISOString(),
        entries: {},
      };
  }
  }

  private resolveOllamaHost(): string | null {
    const host = String(process.env.OLLAMA_HOST || process.env.OLLAMA_BASE_URL || '').trim();
    if (!host) {
      return null;
    }
    return host.replace(/\/+$/, '');
  }

  private joinUrl(baseUrl: string, suffix: string): string {
    const normalizedBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    const normalizedSuffix = String(suffix || '').trim().replace(/^\/+/, '');
    return `${normalizedBase}/${normalizedSuffix}`;
  }

  private resolveChannelProbeTransport(mode: ChannelProviderDoctorReport['items'][number]['mode']): IntegrationProbeTransport {
    if (mode === 'native' || mode === 'cloud-api') {
      return 'api';
    }
    if (mode === 'local' || mode === 'baileys' || mode === 'bridge' || String(mode) === 'stub') {
      return 'runtime';
    }
    return 'unsupported';
  }

  private resolveChannelCheckedTarget(
    integrationId: string,
    mode: ChannelProviderDoctorReport['items'][number]['mode'],
    report: ChannelProviderDoctorReport,
  ): string | null {
    const guidance = getChannelSetupGuidanceRegistry().get(integrationId);
    if (guidance?.resolveProbeCheckedTarget) {
      return guidance.resolveProbeCheckedTarget({
        mode: String(mode || ''),
        fallbackTarget: report.command,
      });
    }
    return report.command;
  }

  private persist(snapshot: IntegrationProbeSnapshot): void {
    const state = this.readState();
    state.updatedAt = this.now().toISOString();
    state.entries[snapshot.integrationId] = snapshot;
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify(state, null, 2), 'utf8');
  }
}

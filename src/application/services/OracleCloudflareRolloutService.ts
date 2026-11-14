import fs from 'fs';
import path from 'path';
import { config } from '../../shared/config/index.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';

export type OracleCloudflareRolloutStep = {
  id: string;
  title: string;
  status: 'done' | 'pending';
  detail: string;
  command: string;
};

export type OracleCloudflareRolloutSnapshot = {
  generatedAt: string;
  readyForRemoteRollout: boolean;
  summary: string;
  target: {
    host: 'oracle-always-free';
    edge: 'cloudflare';
    modelProvider: typeof PROVIDER_IDS.gemini;
    modelName: string;
  };
  templates: {
    oracleSystemd: string;
    cloudflared: string;
  };
  steps: OracleCloudflareRolloutStep[];
};

type OracleCloudflareRolloutOptions = {
  now?: () => Date;
  existsSync?: typeof fs.existsSync;
  projectRoot?: string;
  llmProvider?: string;
  geminiCredentialReady?: boolean;
  cloudflareAiGatewayEnabled?: boolean;
  cloudflareAiGatewayAccountId?: string;
  cloudflareAiGatewayId?: string;
  cloudflareTunnelPublicHostname?: string;
  publicBaseUrl?: string;
  gemmaModel?: string;
};

export class OracleCloudflareRolloutService {
  private readonly now: () => Date;
  private readonly existsSync: typeof fs.existsSync;
  private readonly projectRoot: string;
  private readonly llmProvider: string;
  private readonly geminiCredentialReady: boolean;
  private readonly cloudflareAiGatewayEnabled: boolean;
  private readonly cloudflareAiGatewayAccountId: string;
  private readonly cloudflareAiGatewayId: string;
  private readonly cloudflareTunnelPublicHostname: string;
  private readonly publicBaseUrl: string;
  private readonly gemmaModel: string;

  constructor(options: OracleCloudflareRolloutOptions = {}) {
    this.now = options.now || (() => new Date());
    this.existsSync = options.existsSync || fs.existsSync.bind(fs);
    this.projectRoot = options.projectRoot || config.projectRoot;
    this.llmProvider = String(options.llmProvider || (config.llmProvider || '')).trim().toLowerCase();
    this.geminiCredentialReady = typeof options.geminiCredentialReady === 'boolean'
      ? options.geminiCredentialReady
      : Boolean(String(providerKeys.resolve(PROVIDER_IDS.gemini) || '') || config.aiStudioApiKey);
    this.cloudflareAiGatewayEnabled = typeof options.cloudflareAiGatewayEnabled === 'boolean'
      ? options.cloudflareAiGatewayEnabled
      : Boolean(config.cloudflareAiGatewayEnabled);
    this.cloudflareAiGatewayAccountId = String(
      options.cloudflareAiGatewayAccountId ?? config.cloudflareAiGatewayAccountId ?? '',
    ).trim();
    this.cloudflareAiGatewayId = String(
      options.cloudflareAiGatewayId ?? config.cloudflareAiGatewayId ?? '',
    ).trim();
    this.cloudflareTunnelPublicHostname = String(
      options.cloudflareTunnelPublicHostname ?? config.cloudflareTunnelPublicHostname ?? '',
    ).trim();
    this.publicBaseUrl = String(options.publicBaseUrl ?? config.zavorthPublicBaseUrl ?? '').trim();
    this.gemmaModel = String(options.gemmaModel || config.gemmaModel || 'gemma-2-27b-it').trim();
  }

  public inspect(): OracleCloudflareRolloutSnapshot {
    const oracleSystemdTemplate = path.join(
      this.projectRoot,
      'config',
      'deploy',
      'zavorth-oracle.service.example',
    );
    const cloudflaredTemplate = path.join(
      this.projectRoot,
      'config',
      'deploy',
      'cloudflared.oracle.example.yml',
    );

    const steps: OracleCloudflareRolloutStep[] = [
      {
        id: 'oracle-template',
        title: 'Template systemd da Oracle',
        status: this.existsSync(oracleSystemdTemplate) ? 'done' : 'pending',
        detail: this.existsSync(oracleSystemdTemplate) ? 'Template ready for subir o Zavorth como service na VM.'
          : 'missing o template systemd para a VM da Oracle.',
        command: `usar ${oracleSystemdTemplate}`,
      },
      {
        id: 'cloudflared-template',
        title: 'Template do cloudflared',
        status: this.existsSync(cloudflaredTemplate) ? 'done' : 'pending',
        detail: this.existsSync(cloudflaredTemplate) ? 'Template ready to publish /zavorthControl through tunnel.'
          : 'missing cloudflared template to publish /zavorthControl.',
        command: `usar ${cloudflaredTemplate}`,
      },
      {
        id: 'gemini-provider',
        title: 'Provider Gemini/Gemma',
        status: this.llmProvider === PROVIDER_IDS.gemini ? 'done' : 'pending',
        detail: this.llmProvider === PROVIDER_IDS.gemini
          ? 'O Zavorth is apontando para o provider certo para usar Gemma via Gemini API.'
          : 'Troque LLM_PROVIDER para gemini para seguir a arquitetura recomendada.',
        command: 'definir LLM_PROVIDER=gemini',
      },
      {
        id: 'gemini-credential',
        title: 'Gemini credential',
        status: this.geminiCredentialReady ? 'done' : 'pending',
        detail: this.geminiCredentialReady ? 'already existe credential Gemini/AI Studio configurada.'
          : 'missing GEMINI_API_KEY or AISTUDIO_API_KEY para o provider Gemini.',
        command: 'definir GEMINI_API_KEY or AISTUDIO_API_KEY',
      },
      {
        id: 'cloudflare-ai-gateway',
        title: 'Cloudflare AI Gateway',
        status: this.cloudflareAiGatewayEnabled ? 'done' : 'pending',
        detail: this.cloudflareAiGatewayEnabled ? `Gateway ready em ${this.cloudflareAiGatewayAccountId}/${this.cloudflareAiGatewayId}.`
          : 'missing CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID e CLOUDFLARE_AI_GATEWAY_ID.',
        command: 'definir CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID e CLOUDFLARE_AI_GATEWAY_ID',
      },
      {
        id: 'cloudflare-tunnel',
        title: 'Public Cloudflare Tunnel hostname',
        status: this.resolvePublicHostname() ? 'done' : 'pending',
        detail: this.resolvePublicHostname() ? `URL public prevista: ${this.publicBaseUrl || `https://${this.cloudflareTunnelPublicHostname}`}.`
          : 'missing CLOUDFLARE_TUNNEL_PUBLIC_HOSTNAME or ZAVORTH_PUBLIC_BASE_URL.',
        command: 'definir CLOUDFLARE_TUNNEL_PUBLIC_HOSTNAME',
      },
      {
        id: 'validate-runtime',
        title: 'validate rollout',
        status: 'pending',
        detail: 'after de setup Oracle, Cloudflare e Gemini, valide o runtime supervised.',
        command: 'npm run build && npm run ops:access',
      },
    ];

    const readyForRemoteRollout = steps
      .filter((step) => step.id !== 'validate-runtime')
      .every((step) => step.status === 'done');

    return {
      generatedAt: this.now().toISOString(),
      readyForRemoteRollout,
      summary: readyForRemoteRollout ? 'Arquitetura Oracle + Cloudflare + Gemini/Gemma ready for rollout.'
        : `Rollout still pending: ${steps.find((step) => step.status === 'pending' && step.id !== 'validate-runtime')?.detail || 'External steps still need completion.'}`,
      target: {
        host: 'oracle-always-free',
        edge: 'cloudflare',
        modelProvider: PROVIDER_IDS.gemini,
        modelName: this.gemmaModel,
      },
      templates: {
        oracleSystemd: oracleSystemdTemplate,
        cloudflared: cloudflaredTemplate,
      },
      steps,
    };
  }

  public renderText(snapshot: OracleCloudflareRolloutSnapshot = this.inspect()): string {
    const lines = [
      'Rollout Oracle + Cloudflare + Gemini/Gemma',
      '',
      snapshot.summary,
      `Modelo alvo: ${snapshot.target.modelName}`,
      `Templates:`,
      `- Oracle: ${snapshot.templates.oracleSystemd}`,
      `- Cloudflared: ${snapshot.templates.cloudflared}`,
      '',
      'Passos:',
    ];

    for (const step of snapshot.steps) {
      lines.push(`- [${step.status}] ${step.title}`);
      lines.push(`  ${step.detail}`);
      lines.push(`  command: ${step.command}`);
    }

    return lines.join('\n');
  }

  private resolvePublicHostname(): string | null {
    if (this.publicBaseUrl) {
      return this.publicBaseUrl;
    }

    if (this.cloudflareTunnelPublicHostname) {
      return `https://${this.cloudflareTunnelPublicHostname}`;
    }

    return null;
  }
}

import type {
  ChannelPluginCommandSurface,
  ChannelPluginHooks,
  ChannelPluginModule,
  ChannelRepairPolicy,
  ChannelRepairReport,
} from '../../application/plugins/ChannelPluginContract.js';
import type { LiveChannelGatewayContract } from '../../../../contracts/core/PlatformContract.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

export interface ZulipGatewayOptions {
  siteUrl?: string;
  botEmail?: string;
  apiKey?: string;
}

export class ZulipChannelGateway implements LiveChannelGatewayContract {
  public readonly platform = 'zulip';
  private started = false;
  private readonly siteUrl: string;
  private readonly botEmail: string;
  private readonly apiKey: string;

  public constructor(options: ZulipGatewayOptions = {}) {
    this.siteUrl = options.siteUrl ?? envString('ZULIP_SITE_URL') ?? '';
    this.botEmail = options.botEmail ?? envString('ZULIP_BOT_EMAIL') ?? '';
    this.apiKey = options.apiKey ?? connectorCredentials.zulip() ?? '';
  }

  public isStarted(): boolean {
    return this.started;
  }

  public async start(): Promise<void> {
    this.started = true;
  }

  public async stop(): Promise<void> {
    this.started = false;
  }

  public async broadcast(message: string, roles?: string[]): Promise<void> {
    if (!this.started) {
      throw new Error('ZulipChannelGateway is not started');
    }
    // Deliver message across Zulip stream/topic
  }

  public getIdentityHints(): { linkedBy: string; verificationMethod: string } {
    return {
      linkedBy: 'zulip-email',
      verificationMethod: 'api-key-auth',
    };
  }

  public readStatus(): Record<string, unknown> {
    return {
      configured: Boolean(this.siteUrl && this.botEmail && this.apiKey),
      started: this.started,
      siteUrl: this.siteUrl,
      botEmail: this.botEmail,
    };
  }
}

export class ZulipRepairPolicy implements ChannelRepairPolicy {
  public inspect(_snapshot?: unknown): ChannelRepairReport {
    const siteUrl = envString('ZULIP_SITE_URL');
    const botEmail = envString('ZULIP_BOT_EMAIL');
    const apiKey = connectorCredentials.zulip();

    const missing: string[] = [];
    if (!siteUrl) missing.push('ZULIP_SITE_URL');
    if (!botEmail) missing.push('ZULIP_BOT_EMAIL');
    if (!apiKey) missing.push('ZULIP_API_KEY');

    if (missing.length > 0) {
      return {
        status: 'attention',
        summary: `Missing credentials for Zulip: ${missing.join(', ')}`,
        recommendedActions: missing.map((env) => `Define environment variable ${env}`),
        nextStep: 'Set environment variables in your .env configuration file',
      };
    }

    return {
      status: 'healthy',
      summary: 'Zulip channel credentials configured and healthy',
      recommendedActions: [],
      nextStep: null,
    };
  }
}

export const repairPolicy: ChannelRepairPolicy = new ZulipRepairPolicy();

export const commandSurface: ChannelPluginCommandSurface = {
  commands: [
    {
      name: 'zulip-streams',
      description: 'List subscribed Zulip streams and recent topics',
    },
  ],
};

export const hooks: ChannelPluginHooks = {
  onReady: () => {
    // Lifecycle initialization
  },
  onError: (_error: unknown) => {
    // Lifecycle error logging
  },
};

export const module: ChannelPluginModule = {
  createGateway: (options?: unknown) => new ZulipChannelGateway((options as ZulipGatewayOptions) ?? {}),
  createSurfaceGateway: (_context?: unknown) => ({
    renderMessage: async (msg: unknown) => msg,
  }),
  isConfigured: () => Boolean(connectorCredentials.zulip() && envString('ZULIP_SITE_URL') && envString('ZULIP_BOT_EMAIL')),
  repairPolicy,
};

export default module;

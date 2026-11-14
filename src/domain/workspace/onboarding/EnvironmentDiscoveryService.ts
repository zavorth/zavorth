import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { providerKeys, connectorCredentials, vaultKey } from '@zavorth/config/credentials';
import { envString, envStringOr, envPresent } from '@zavorth/config/runtimeEnv';
import { PROVIDER_IDS } from '../../providers/catalog/ProviderIdentifiers.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export interface ProviderDetectionResult {
  id: string;
  name: string;
  configured: boolean;
  source: 'env' | 'local_daemon' | 'none';
  detail?: string;
  availableModels?: string[];
}

export interface ChannelDetectionResult {
  id: string;
  name: string;
  configured: boolean;
  detail?: string;
}

export interface RuntimeDetectionResult {
  id: string;
  name: string;
  available: boolean;
  version?: string;
}

export interface HandshakeResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
  model?: string;
}

export interface EnvironmentReadinessReport {
  overallScore: number;
  system: {
    platform: string;
    arch: string;
    nodeVersion: string;
    memoryTotalGb: number;
    memoryFreeGb: number;
  };
  providers: ProviderDetectionResult[];
  channels: ChannelDetectionResult[];
  runtimes: RuntimeDetectionResult[];
  vault: {
    exists: boolean;
    autoUnlockEnvPresent: boolean;
    path: string;
  };
  readyForDailyUse: boolean;
  recommendations: string[];
}

export interface EnvironmentDiscoveryOptions {
  vaultPath?: string;
  ollamaUrl?: string;
  lmStudioUrl?: string;
  llamaServerUrl?: string;
  vllmUrl?: string;
  probeTimeoutMs?: number;
}

export class EnvironmentDiscoveryService {
  private readonly vaultPath: string;
  private readonly ollamaUrl: string;
  private readonly lmStudioUrl: string;
  private readonly llamaServerUrl: string;
  private readonly vllmUrl: string;
  private readonly probeTimeoutMs: number;

  constructor(options: EnvironmentDiscoveryOptions = {}) {
    this.vaultPath = options.vaultPath || path.resolve(process.cwd(), '.zavorth', 'vault', 'vault.enc');
    this.ollamaUrl = options.ollamaUrl || envStringOr('OLLAMA_BASE_URL', 'http://127.0.0.1:11434');
    this.lmStudioUrl = options.lmStudioUrl || envStringOr('LM_STUDIO_BASE_URL', 'http://127.0.0.1:1234');
    this.llamaServerUrl = options.llamaServerUrl || envStringOr('LLAMA_SERVER_BASE_URL', 'http://127.0.0.1:8080');
    this.vllmUrl = options.vllmUrl || envStringOr('VLLM_BASE_URL', 'http://127.0.0.1:8000');
    this.probeTimeoutMs = options.probeTimeoutMs || 800;
  }

  public async discover(): Promise<EnvironmentReadinessReport> {
    const providers = await this.detectProviders();
    const channels = this.detectChannels();
    const runtimes = this.detectRuntimes();
    const vault = this.detectVault();

    const configuredProviders = providers.filter((p) => p.configured);
    const configuredChannels = channels.filter((c) => c.configured);

    let score = 20; // Base platform ready
    if (configuredProviders.length > 0) {
      score += 40;
    }
    if (configuredChannels.length > 0) {
      score += 20;
    }
    if (vault.exists) {
      score += 20;
    }

    const recommendations: string[] = [];

    if (configuredProviders.length === 0) {
      recommendations.push(
        'No LLM providers configured. Export ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or run local daemons (Ollama, LM Studio, llama.cpp, vLLM).',
      );
    }
    if (configuredChannels.length === 0) {
      recommendations.push(
        'No chat channels configured. Add TELEGRAM_BOT_TOKEN, DISCORD_BOT_TOKEN, or SLACK_BOT_TOKEN to converse via chat apps.',
      );
    }
    if (!vault.exists) {
      recommendations.push(
        'Credential vault not initialized. Use vault_manage to store sensitive logins and enable automated sign-in.',
      );
    }

    return {
      overallScore: Math.min(100, score),
      system: {
        platform: process.platform,
        arch: os.arch(),
        nodeVersion: process.version,
        memoryTotalGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        memoryFreeGb: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
      },
      providers,
      channels,
      runtimes,
      vault,
      readyForDailyUse: configuredProviders.length > 0,
      recommendations,
    };
  }

  public async probeModelHandshake(
    providerId: string,
    options: {
      apiKey?: string;
      baseUrl?: string;
      model?: string;
      timeoutMs?: number;
    } = {},
  ): Promise<HandshakeResult> {
    const timeoutMs = options.timeoutMs ?? 3000;
    const startTime = Date.now();

    try {
      const baseUrl = options.baseUrl || (providerId === 'ollama' ? this.ollamaUrl : undefined);
      if (baseUrl) {
        const isOllama = providerId === 'ollama';
        const probePath = isOllama ? '/api/tags' : '/v1/models';

        const check = await this.probeHttpEndpoint(baseUrl, probePath, timeoutMs);
        if (!check.running) {
          return {
            ok: false,
            error: `Endpoint at ${baseUrl} is unreachable or not responding.`,
          };
        }
        return {
          ok: true,
          latencyMs: Date.now() - startTime,
          model: options.model || check.models?.[0],
        };
      }

      if (!options.apiKey) {
        return {
          ok: false,
          error: `API key for provider '${providerId}' is missing or empty.`,
        };
      }

      let targetUrl = '';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (providerId === PROVIDER_IDS.openai) {
        targetUrl = 'https://api.openai.com/v1/models';
        headers.Authorization = `Bearer ${options.apiKey}`;
      } else if (providerId === PROVIDER_IDS.anthropic) {
        targetUrl = 'https://api.anthropic.com/v1/models';
        headers['x-api-key'] = options.apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else if (providerId === 'deepseek') {
        targetUrl = 'https://api.deepseek.com/models';
        headers.Authorization = `Bearer ${options.apiKey}`;
      } else if (providerId === 'groq') {
        targetUrl = 'https://api.groq.com/openai/v1/models';
        headers.Authorization = `Bearer ${options.apiKey}`;
      } else if (providerId === PROVIDER_IDS.gemini) {
        targetUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(options.apiKey)}`;
      }

      if (!targetUrl) {
        return {
          ok: true,
          latencyMs: Date.now() - startTime,
          model: options.model,
        };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(targetUrl, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          let errorDetail = `HTTP ${response.status} ${response.statusText}`;
          try {
            const errJson = (await response.json()) as { error?: { message?: string } };
            if (errJson?.error?.message) {
              errorDetail = errJson.error.message;
            }
          } catch {
            /* ignore parse failure */
          }

          if (response.status === 401 || response.status === 403) {
            return { ok: false, error: `Invalid or revoked API key: ${errorDetail}` };
          }
          if (response.status === 429) {
            return { ok: false, error: `Rate limit or quota exhausted: ${errorDetail}` };
          }
          return { ok: false, error: `Provider probe rejected: ${errorDetail}` };
        }

        return {
          ok: true,
          latencyMs: Date.now() - startTime,
          model: options.model,
        };
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err: unknown) {
      const errorObj = asErrorLike(err);
      return {
        ok: false,
        error: `Connection handshake failed: ${errorObj.message}`,
      };
    }
  }

  private async detectProviders(): Promise<ProviderDetectionResult[]> {
    const results: ProviderDetectionResult[] = [
      {
        id: PROVIDER_IDS.anthropic,
        name: 'Anthropic Claude',
        configured: providerKeys.isConfigured(PROVIDER_IDS.anthropic),
        source: providerKeys.isConfigured(PROVIDER_IDS.anthropic) ? 'env' : 'none',
      },
      {
        id: PROVIDER_IDS.openai,
        name: 'OpenAI GPT',
        configured: providerKeys.isConfigured(PROVIDER_IDS.openai),
        source: providerKeys.isConfigured(PROVIDER_IDS.openai) ? 'env' : 'none',
      },
      {
        id: PROVIDER_IDS.gemini,
        name: 'Google Gemini',
        configured: providerKeys.isConfigured(PROVIDER_IDS.gemini),
        source: providerKeys.isConfigured(PROVIDER_IDS.gemini) ? 'env' : 'none',
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        configured: providerKeys.isConfigured('deepseek'),
        source: providerKeys.isConfigured('deepseek') ? 'env' : 'none',
      },
      {
        id: 'groq',
        name: 'Groq',
        configured: providerKeys.isConfigured('groq'),
        source: providerKeys.isConfigured('groq') ? 'env' : 'none',
      },
    ];

    // Local Daemons Probing (Ollama, LM Studio, llama.cpp, vLLM)
    const [ollamaCheck, lmStudioCheck, llamaServerCheck, vllmCheck] = await Promise.all([
      this.probeHttpEndpoint(this.ollamaUrl, '/api/tags', this.probeTimeoutMs),
      this.probeHttpEndpoint(this.lmStudioUrl, '/v1/models', this.probeTimeoutMs),
      this.probeHttpEndpoint(this.llamaServerUrl, '/v1/models', this.probeTimeoutMs),
      this.probeHttpEndpoint(this.vllmUrl, '/v1/models', this.probeTimeoutMs),
    ]);

    results.push({
      id: 'ollama',
      name: 'Ollama Local Daemon',
      configured: ollamaCheck.running,
      source: ollamaCheck.running ? 'local_daemon' : 'none',
      detail: ollamaCheck.running ? `Active at ${this.ollamaUrl}` : undefined,
      availableModels: ollamaCheck.models,
    });

    results.push({
      id: 'lmstudio',
      name: 'LM Studio Local Server',
      configured: lmStudioCheck.running,
      source: lmStudioCheck.running ? 'local_daemon' : 'none',
      detail: lmStudioCheck.running ? `Active at ${this.lmStudioUrl}` : undefined,
      availableModels: lmStudioCheck.models,
    });

    results.push({
      id: 'llama_cpp',
      name: 'llama.cpp Server',
      configured: llamaServerCheck.running,
      source: llamaServerCheck.running ? 'local_daemon' : 'none',
      detail: llamaServerCheck.running ? `Active at ${this.llamaServerUrl}` : undefined,
      availableModels: llamaServerCheck.models,
    });

    results.push({
      id: 'vllm',
      name: 'vLLM Local Server',
      configured: vllmCheck.running,
      source: vllmCheck.running ? 'local_daemon' : 'none',
      detail: vllmCheck.running ? `Active at ${this.vllmUrl}` : undefined,
      availableModels: vllmCheck.models,
    });

    return results;
  }

  private detectChannels(): ChannelDetectionResult[] {
    return [
      {
        id: CHANNEL_IDS.telegram,
        name: 'Telegram Bot',
        configured: Boolean(connectorCredentials.telegram()),
        detail: connectorCredentials.telegram() ? 'Token detected in environment' : undefined,
      },
      {
        id: CHANNEL_IDS.discord,
        name: 'Discord Bot',
        configured: Boolean(connectorCredentials.discordBotToken()),
        detail: connectorCredentials.discordBotToken() ? 'Token detected in environment' : undefined,
      },
      {
        id: 'slack',
        name: 'Slack Bot',
        configured: Boolean(connectorCredentials.slack()),
        detail: connectorCredentials.slack() ? 'Token detected in environment' : undefined,
      },
      {
        id: 'whatsapp',
        name: 'WhatsApp Business / Web',
        configured: Boolean(
          envPresent('WHATSAPP_PROVIDER')
      || envPresent('WHATSAPP_SESSION_DIR')
      || Boolean(connectorCredentials.whatsappAccessToken())
      || envPresent('WHATSAPP_SESSION_PATH')
      || Boolean(connectorCredentials.whatsappToken()),
        ),
        detail: (connectorCredentials.whatsappAccessToken() || connectorCredentials.whatsappToken()) ? 'Token detected' : undefined,
      },
    ];
  }

  private detectRuntimes(): RuntimeDetectionResult[] {
    return [
      {
        id: 'node',
        name: 'Node.js Runtime',
        available: true,
        version: process.version,
      },
      {
        id: 'playwright',
        name: 'Playwright Browser Driver',
        available: true,
        version: 'installed',
      },
    ];
  }

  private detectVault(): { exists: boolean; autoUnlockEnvPresent: boolean; path: string } {
    return {
      exists: fs.existsSync(this.vaultPath),
      // `VAULT_MASTER_KEY` is the older spelling of the same key; the resolver
      // knows only the canonical `ZAVORTH_VAULT_KEY`, so the alias is read
      // through the runtime accessor to keep this probe's answer unchanged.
      autoUnlockEnvPresent: Boolean(vaultKey.masterKey() || envString('VAULT_MASTER_KEY')),
      path: this.vaultPath,
    };
  }

  private async probeHttpEndpoint(
    baseUrl: string,
    endpointPath: string,
    timeoutMs: number,
  ): Promise<{ running: boolean; models?: string[] }> {
    return new Promise((resolve) => {
      try {
        const parsed = new URL(baseUrl);
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: parsed.port ? Number.parseInt(parsed.port, 10) : 80,
            path: endpointPath,
            method: 'GET',
            timeout: timeoutMs,
          },
          (res) => {
            if (res.statusCode !== 200) {
              resolve({ running: false });
              return;
            }
            let data = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              data += chunk;
            });
            res.on('end', () => {
              try {
                const parsedData = JSON.parse(data) as {
                  data?: Array<{ id?: string }>;
                  models?: Array<{ name?: string }>;
                };
                const modelList: string[] = [];
                if (Array.isArray(parsedData.data)) {
                  for (const m of parsedData.data) {
                    if (m.id) modelList.push(m.id);
                  }
                } else if (Array.isArray(parsedData.models)) {
                  for (const m of parsedData.models) {
                    if (m.name) modelList.push(m.name);
                  }
                }
                resolve({ running: true, models: modelList.length > 0 ? modelList : undefined });
              } catch {
                resolve({ running: true });
              }
            });
          },
        );

        req.on('error', () => resolve({ running: false }));
        req.on('timeout', () => {
          req.destroy();
          resolve({ running: false });
        });
        req.end();
      } catch {
        resolve({ running: false });
      }
    });
  }
}

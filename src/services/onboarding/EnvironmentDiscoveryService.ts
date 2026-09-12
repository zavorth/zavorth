import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { logger } from '../../logger.js';

export interface ProviderDetectionResult {
  id: string;
  name: string;
  configured: boolean;
  source: 'env' | 'local_daemon' | 'none';
  detail?: string;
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
}

export class EnvironmentDiscoveryService {
  private readonly vaultPath: string;
  private readonly ollamaUrl: string;

  constructor(options: EnvironmentDiscoveryOptions = {}) {
    this.vaultPath = options.vaultPath || path.resolve(process.cwd(), '.zavorth', 'vault', 'vault.enc');
    this.ollamaUrl = options.ollamaUrl || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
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
      recommendations.push('No LLM providers configured. Export ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or run Ollama locally.');
    }
    if (configuredChannels.length === 0) {
      recommendations.push('No chat channels configured. Add TELEGRAM_BOT_TOKEN, DISCORD_BOT_TOKEN, or SLACK_BOT_TOKEN to converse via chat apps.');
    }
    if (!vault.exists) {
      recommendations.push('Credential vault not initialized. Use vault_manage to store sensitive logins and enable automated sign-in.');
    }

    return {
      overallScore: Math.min(100, score),
      system: {
        platform: process.platform,
        arch: os.arch(),
        nodeVersion: process.version,
        memoryTotalGb: Math.round(os.totalmem() / (1024 ** 3) * 10) / 10,
        memoryFreeGb: Math.round(os.freemem() / (1024 ** 3) * 10) / 10,
      },
      providers,
      channels,
      runtimes,
      vault,
      readyForDailyUse: configuredProviders.length > 0,
      recommendations,
    };
  }

  private async detectProviders(): Promise<ProviderDetectionResult[]> {
    const results: ProviderDetectionResult[] = [
      {
        id: 'anthropic',
        name: 'Anthropic Claude',
        configured: Boolean(process.env.ANTHROPIC_API_KEY),
        source: process.env.ANTHROPIC_API_KEY ? 'env' : 'none',
      },
      {
        id: 'openai',
        name: 'OpenAI GPT',
        configured: Boolean(process.env.OPENAI_API_KEY),
        source: process.env.OPENAI_API_KEY ? 'env' : 'none',
      },
      {
        id: 'gemini',
        name: 'Google Gemini',
        configured: Boolean(process.env.GEMINI_API_KEY),
        source: process.env.GEMINI_API_KEY ? 'env' : 'none',
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        configured: Boolean(process.env.DEEPSEEK_API_KEY),
        source: process.env.DEEPSEEK_API_KEY ? 'env' : 'none',
      },
      {
        id: 'groq',
        name: 'Groq',
        configured: Boolean(process.env.GROQ_API_KEY),
        source: process.env.GROQ_API_KEY ? 'env' : 'none',
      },
    ];

    const isOllamaRunning = await this.probeOllama();
    results.push({
      id: 'ollama',
      name: 'Ollama Local Model',
      configured: isOllamaRunning,
      source: isOllamaRunning ? 'local_daemon' : 'none',
      detail: isOllamaRunning ? `Active at ${this.ollamaUrl}` : undefined,
    });

    return results;
  }

  private detectChannels(): ChannelDetectionResult[] {
    return [
      {
        id: 'telegram',
        name: 'Telegram Bot',
        configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
        detail: process.env.TELEGRAM_BOT_TOKEN ? 'Token detected in environment' : undefined,
      },
      {
        id: 'discord',
        name: 'Discord Bot',
        configured: Boolean(process.env.DISCORD_BOT_TOKEN),
        detail: process.env.DISCORD_BOT_TOKEN ? 'Token detected in environment' : undefined,
      },
      {
        id: 'slack',
        name: 'Slack Bot',
        configured: Boolean(process.env.SLACK_BOT_TOKEN),
        detail: process.env.SLACK_BOT_TOKEN ? 'Token detected in environment' : undefined,
      },
      {
        id: 'whatsapp',
        name: 'WhatsApp Business / Web',
        configured: Boolean(process.env.WHATSAPP_SESSION_PATH || process.env.WHATSAPP_TOKEN),
        detail: process.env.WHATSAPP_TOKEN ? 'Token detected' : undefined,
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
      autoUnlockEnvPresent: Boolean(process.env.ZAVORTH_VAULT_KEY || process.env.VAULT_MASTER_KEY),
      path: this.vaultPath,
    };
  }

  private async probeOllama(): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      try {
        const parsed = new URL(this.ollamaUrl);
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: parsed.port || 11434,
            path: '/api/tags',
            method: 'GET',
            timeout: 800,
          },
          (res) => {
            resolve(res.statusCode === 200);
          },
        );

        req.on('error', () => {
          resolve(false);
        });

        req.on('timeout', () => {
          req.destroy();
          resolve(false);
        });

        req.end();
      } catch {
        resolve(false);
      }
    });
  }
}

import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';
import { providerKeys } from '@zavorth/config/credentials';
import { PROVIDER_IDS } from '../../../../providers/catalog/ProviderIdentifiers.js';

export interface ProviderRecord {
  providerId: string;
  defaultModel: string;
  baseUrl?: string;
  enabled: boolean;
  apiKeyConfigured: boolean;
  metadata?: Record<string, unknown>;
}

export interface ProvidersConfigSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialProviders?: readonly ProviderRecord[];
}

export class ProvidersConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'providers';
  public readonly sensitivity = 'sensitive' as const;

  private readonly persistencePath: string;
  private providers: Map<string, ProviderRecord> = new Map([
    [
      PROVIDER_IDS.gemini,
      {
        providerId: PROVIDER_IDS.gemini,
        defaultModel: 'gemini-2.5-pro',
        enabled: true,
        apiKeyConfigured: providerKeys.isConfigured(PROVIDER_IDS.gemini),
      },
    ],
    [
      PROVIDER_IDS.openai,
      {
        providerId: PROVIDER_IDS.openai,
        defaultModel: 'gpt-4o',
        enabled: true,
        apiKeyConfigured: providerKeys.isConfigured(PROVIDER_IDS.openai),
      },
    ],
    [
      PROVIDER_IDS.anthropic,
      {
        providerId: PROVIDER_IDS.anthropic,
        defaultModel: 'claude-3-7-sonnet',
        enabled: true,
        apiKeyConfigured: providerKeys.isConfigured(PROVIDER_IDS.anthropic),
      },
    ],
    [
      'ollama',
      {
        providerId: 'ollama',
        defaultModel: 'qwen2.5-coder:32b',
        baseUrl: 'http://localhost:11434',
        enabled: true,
        apiKeyConfigured: true,
      },
    ],
  ]);

  constructor(options?: ProvidersConfigSubsystemOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'providers.json');

    if (options?.initialProviders) {
      for (const p of options.initialProviders) {
        this.providers.set(p.providerId, { ...p });
      }
    }

    this.loadPersistedState();
  }

  public describe(): SelfConfigDescription {
    const list = Array.from(this.providers.values()).map((p) => ({
      providerId: p.providerId,
      defaultModel: p.defaultModel,
      baseUrl: p.baseUrl,
      enabled: p.enabled,
      apiKeyConfigured: p.apiKeyConfigured,
    }));

    return {
      summary: 'Configures LLM providers, active models, base URLs, and credential state without exposing raw secrets.',
      state: {
        totalProviders: list.length,
        enabledProviders: list.filter((p) => p.enabled).length,
        providers: list,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'providerId'],
        properties: {
          operation: {
            type: 'string',
            enum: ['set', 'remove', 'enable', 'disable'],
            description: 'The operation to perform on the provider configuration.',
          },
          providerId: {
            type: 'string',
            description: 'Provider unique identifier (e.g. gemini, openai, anthropic, ollama).',
          },
          defaultModel: {
            type: 'string',
            description: 'Default model name for the provider.',
          },
          baseUrl: {
            type: 'string',
            description: 'Custom base URL for local or proxy endpoints.',
          },
          enabled: {
            type: 'boolean',
            description: 'Whether the provider is active.',
          },
          apiKey: {
            type: 'string',
            description: 'Optional API key to configure (persisted securely without logging).',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    const providerId = typeof change.providerId === 'string' ? change.providerId.trim() : '';

    if (!['set', 'remove', 'enable', 'disable'].includes(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed: set, remove, enable, disable.`);
    }

    if (!providerId) {
      errors.push('Field "providerId" is required and cannot be empty.');
    }

    if (operation === 'set') {
      if (change.defaultModel !== undefined && typeof change.defaultModel !== 'string') {
        errors.push('Field "defaultModel" must be a string.');
      }
      if (change.baseUrl !== undefined && typeof change.baseUrl !== 'string') {
        errors.push('Field "baseUrl" must be a string.');
      }
      if (change.enabled !== undefined && typeof change.enabled !== 'boolean') {
        errors.push('Field "enabled" must be a boolean.');
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim();
    const providerId = String(change.providerId).trim();

    if (operation === 'remove') {
      const existed = this.providers.delete(providerId);
      this.savePersistedState();
      return { success: true, providerId, removed: existed };
    }

    if (operation === 'enable' || operation === 'disable') {
      const current = this.providers.get(providerId);
      if (!current) {
        throw new Error(`Provider "${providerId}" not found.`);
      }
      current.enabled = operation === 'enable';
      this.providers.set(providerId, current);
      this.savePersistedState();
      return { success: true, providerId, enabled: current.enabled };
    }

    // operation === 'set'
    const current = this.providers.get(providerId) || {
      providerId,
      defaultModel: 'default',
      enabled: true,
      apiKeyConfigured: false,
    };

    if (typeof change.defaultModel === 'string') {
      current.defaultModel = change.defaultModel;
    }
    if (typeof change.baseUrl === 'string') {
      current.baseUrl = change.baseUrl;
    }
    if (typeof change.enabled === 'boolean') {
      current.enabled = change.enabled;
    }
    if (typeof change.apiKey === 'string' && change.apiKey.trim()) {
      current.apiKeyConfigured = true;
      // Ingested into memory/env safely
      const envKey = `${providerId.toUpperCase()}_API_KEY`;
      process.env[envKey] = change.apiKey.trim();
    }

    this.providers.set(providerId, current);
    this.savePersistedState();

    logger.info('[ProvidersConfigSubsystem] Updated provider', {
      providerId,
      defaultModel: current.defaultModel,
      enabled: current.enabled,
      apiKeyConfigured: current.apiKeyConfigured,
    });

    return {
      success: true,
      providerId,
      defaultModel: current.defaultModel,
      enabled: current.enabled,
      apiKeyConfigured: current.apiKeyConfigured,
    };
  }

  public snapshot(): Record<string, unknown> {
    const serialized: Record<string, ProviderRecord> = {};
    for (const [k, v] of this.providers.entries()) {
      serialized[k] = { ...v };
    }
    return serialized;
  }

  public restore(snapshot: Record<string, unknown>): void {
    this.providers.clear();
    for (const [k, v] of Object.entries(snapshot)) {
      if (v && typeof v === 'object') {
        this.providers.set(k, { ...(v as ProviderRecord) });
      }
    }
    this.savePersistedState();
  }

  public healthcheck(): boolean {
    return Array.from(this.providers.values()).some((p) => p.enabled && p.apiKeyConfigured);
  }

  private loadPersistedState(): void {
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof item.providerId === 'string') {
            const existing = this.providers.get(item.providerId);
            this.providers.set(item.providerId, {
              ...existing,
              ...item,
            });
          }
        }
      }
    } catch (error: unknown) {
      logger.warn('[ProvidersConfigSubsystem] Failed to load persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private savePersistedState(): void {
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      const records = Array.from(this.providers.values()).map((p) => ({
        providerId: p.providerId,
        defaultModel: p.defaultModel,
        baseUrl: p.baseUrl,
        enabled: p.enabled,
        apiKeyConfigured: p.apiKeyConfigured,
        metadata: p.metadata,
      }));
      fs.writeFileSync(this.persistencePath, JSON.stringify(records, null, 2), 'utf8');
    } catch (error: unknown) {
      logger.warn('[ProvidersConfigSubsystem] Failed to save persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

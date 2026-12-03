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

/**
 * Documented role names for common consumers. The schema stores any non-empty
 * string, so a provider or plugin can introduce a role without a core change.
 */
export const PROVIDER_ROLE_HINTS = [
  'llm',
  'embedding',
  'stt',
  'tts',
  'realtime',
  'image',
  'video',
  'rerank',
  'moderation',
] as const;

/** One model exposed by a provider, with optional role and capability overrides. */
export interface ProviderModelRecord {
  id: string;
  roles?: string[];
  capabilities?: string[];
  default?: boolean;
}

export interface ProviderRecord {
  providerId: string;
  defaultModel: string;
  baseUrl?: string;
  enabled: boolean;
  apiKeyConfigured: boolean;
  roles?: string[];
  capabilities?: string[];
  models?: ProviderModelRecord[];
  metadata?: Record<string, unknown>;
}

export interface ProvidersConfigSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialProviders?: readonly ProviderRecord[];
}

const MAX_CAPABILITY_LENGTH = 128;

const PROVIDER_CHANGE_FIELDS = new Set([
  'operation',
  'providerId',
  'defaultModel',
  'baseUrl',
  'enabled',
  'apiKey',
  'roles',
  'capabilities',
  'models',
  'metadata',
]);

type ParsedArray = { ok: true; values: string[] } | { ok: false; error: string };
type ParsedModels = { ok: true; models: ProviderModelRecord[] } | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStringArray(value: unknown, field: string): ParsedArray {
  if (!Array.isArray(value)) {
    return { ok: false, error: `Field "${field}" must be an array of non-empty strings.` };
  }
  const seen = new Set<string>();
  const values: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      return { ok: false, error: `Field "${field}" must contain only non-empty strings.` };
    }
    const normalized = item.trim();
    if (normalized.length > MAX_CAPABILITY_LENGTH) {
      return { ok: false, error: `Field "${field}" values must be at most ${MAX_CAPABILITY_LENGTH} characters.` };
    }
    if (seen.has(normalized)) {
      return { ok: false, error: `Field "${field}" must not contain duplicate values.` };
    }
    seen.add(normalized);
    values.push(normalized);
  }
  return { ok: true, values };
}

function parseModels(value: unknown): ParsedModels {
  if (!Array.isArray(value)) {
    return { ok: false, error: 'Field "models" must be an array.' };
  }
  const seen = new Set<string>();
  const models: ProviderModelRecord[] = [];
  for (const [index, item] of value.entries()) {
    if (!isPlainObject(item)) {
      return { ok: false, error: `Field "models[${index}]" must be an object.` };
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) {
      return { ok: false, error: `Field "models[${index}].id" is required.` };
    }
    if (id.length > MAX_CAPABILITY_LENGTH) {
      return { ok: false, error: `Field "models[${index}].id" must be at most ${MAX_CAPABILITY_LENGTH} characters.` };
    }
    if (seen.has(id)) {
      return { ok: false, error: `Field "models" contains duplicate id "${id}".` };
    }
    seen.add(id);

    let roles: string[] | undefined;
    if (item.roles !== undefined) {
      const parsed = parseStringArray(item.roles, `models[${index}].roles`);
      if (parsed.ok === false) return parsed;
      roles = parsed.values;
    }

    let capabilities: string[] | undefined;
    if (item.capabilities !== undefined) {
      const parsed = parseStringArray(item.capabilities, `models[${index}].capabilities`);
      if (parsed.ok === false) return parsed;
      capabilities = parsed.values;
    }

    if (item.default !== undefined && typeof item.default !== 'boolean') {
      return { ok: false, error: `Field "models[${index}].default" must be a boolean.` };
    }
    const defaultFlag = item.default;

    models.push({
      id,
      ...(roles ? { roles } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...(typeof defaultFlag === 'boolean' ? { default: defaultFlag } : {}),
    });
  }
  return { ok: true, models };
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
        roles: ['llm'],
        enabled: true,
        apiKeyConfigured: providerKeys.isConfigured(PROVIDER_IDS.gemini),
      },
    ],
    [
      PROVIDER_IDS.openai,
      {
        providerId: PROVIDER_IDS.openai,
        defaultModel: 'gpt-4o',
        roles: ['llm'],
        enabled: true,
        apiKeyConfigured: providerKeys.isConfigured(PROVIDER_IDS.openai),
      },
    ],
    [
      PROVIDER_IDS.anthropic,
      {
        providerId: PROVIDER_IDS.anthropic,
        defaultModel: 'claude-3-7-sonnet',
        roles: ['llm'],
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
        roles: ['llm'],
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
      roles: p.roles ?? [],
      capabilities: p.capabilities ?? [],
      models: p.models ?? [],
    }));

    return {
      summary:
        'Configures AI providers across language, speech, realtime, embedding, image, video, and deployment-defined roles without exposing raw secrets.',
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
            description: 'Provider unique identifier (e.g. gemini, openai, elevenlabs, azure-speech, ollama).',
          },
          defaultModel: {
            type: 'string',
            description: 'Compatibility alias for the default model; new consumers should resolve by role and capability.',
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
          roles: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Open role names such as llm, embedding, stt, tts, realtime, image, video, rerank, or a deployment-defined role. Replaces the current roles when provided.',
          },
          capabilities: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Provider-level capability identifiers such as meeting.pcm16WavInput or meeting.pcm16WavOutput. Replaces the current capabilities when provided.',
          },
          models: {
            type: 'array',
            description: 'Models exposed by the provider. Replaces the current model list when provided.',
            items: {
              type: 'object',
              required: ['id'],
              properties: {
                id: { type: 'string', description: 'Model identifier.' },
                roles: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Model-specific roles; omitted when the model inherits the provider roles.',
                },
                capabilities: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Model-specific capability identifiers.',
                },
                default: {
                  type: 'boolean',
                  description: 'Marks the model used when a consumer does not select one.',
                },
              },
              additionalProperties: false,
            },
          },
          metadata: {
            type: 'object',
            description: 'Deployment-defined provider metadata. Never used for secrets.',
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

    for (const field of Object.keys(change)) {
      if (!PROVIDER_CHANGE_FIELDS.has(field)) {
        errors.push(`Unknown field "${field}".`);
      }
    }

    if (!['set', 'remove', 'enable', 'disable'].includes(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed: set, remove, enable, disable.`);
    }

    if (!providerId) {
      errors.push('Field "providerId" is required and cannot be empty.');
    } else if (providerId.length > MAX_CAPABILITY_LENGTH) {
      errors.push(`Field "providerId" must be at most ${MAX_CAPABILITY_LENGTH} characters.`);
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
      if (change.apiKey !== undefined && typeof change.apiKey !== 'string') {
        errors.push('Field "apiKey" must be a string.');
      }
      if (change.roles !== undefined) {
        const parsed = parseStringArray(change.roles, 'roles');
        if (parsed.ok === false) errors.push(parsed.error);
      }
      if (change.capabilities !== undefined) {
        const parsed = parseStringArray(change.capabilities, 'capabilities');
        if (parsed.ok === false) errors.push(parsed.error);
      }
      if (change.models !== undefined) {
        const parsed = parseModels(change.models);
        if (parsed.ok === false) errors.push(parsed.error);
      }
      if (change.metadata !== undefined && !isPlainObject(change.metadata)) {
        errors.push('Field "metadata" must be an object.');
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
    const current: ProviderRecord = this.providers.get(providerId) || {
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
      const envKey = `${providerId.toUpperCase()}_API_KEY`;
      process.env[envKey] = change.apiKey.trim();
    }
    if (change.roles !== undefined) {
      const parsed = parseStringArray(change.roles, 'roles');
      if (parsed.ok === false) throw new Error(parsed.error);
      current.roles = parsed.values;
    }
    if (change.capabilities !== undefined) {
      const parsed = parseStringArray(change.capabilities, 'capabilities');
      if (parsed.ok === false) throw new Error(parsed.error);
      current.capabilities = parsed.values;
    }
    if (change.models !== undefined) {
      const parsed = parseModels(change.models);
      if (parsed.ok === false) throw new Error(parsed.error);
      current.models = parsed.models;
    }
    if (isPlainObject(change.metadata)) {
      current.metadata = { ...change.metadata };
    }
    if (current.models?.length && typeof change.defaultModel !== 'string') {
      const defaultModel = current.models.find((model) => model.default)?.id ?? current.models[0]?.id;
      if (defaultModel) current.defaultModel = defaultModel;
    }

    this.providers.set(providerId, current);
    this.savePersistedState();

    logger.info('[ProvidersConfigSubsystem] Updated provider', {
      providerId,
      defaultModel: current.defaultModel,
      roles: current.roles ?? [],
      capabilities: current.capabilities ?? [],
      enabled: current.enabled,
      apiKeyConfigured: current.apiKeyConfigured,
    });

    return {
      success: true,
      providerId,
      defaultModel: current.defaultModel,
      enabled: current.enabled,
      apiKeyConfigured: current.apiKeyConfigured,
      roles: current.roles ?? [],
      capabilities: current.capabilities ?? [],
      models: current.models ?? [],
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
        roles: p.roles,
        capabilities: p.capabilities,
        models: p.models,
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

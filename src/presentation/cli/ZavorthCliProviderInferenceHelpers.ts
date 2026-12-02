import {
  readFlag,
  idWithTime,
  getEnv
} from './ZavorthCliSharedHelpers.js';
import { getModelForProvider } from '../../shared/config/index.js';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';


type JsonObject = Record<string, unknown>;

export function getFirstEnv(names: string[]): string | undefined {
  for (const name of names) {
    const value = getEnv(name);
    if (value) return value;
  }
  return undefined;
}

export function envPrefix(value: string): string {
  return value.replace(/[^a-z0-9]+/giu, '_').replace(/^_+|_+$/gu, '').toUpperCase() || 'CHANNEL';
}

export function isProviderConfigured(provider: string): boolean {
  const normalized = provider.toLowerCase();
  if (normalized === PROVIDER_IDS.openai) return Boolean(providerKeys.resolve(PROVIDER_IDS.openai));
  if (normalized === 'openrouter') return Boolean(providerKeys.resolve('openrouter'));
  if (normalized === 'groq') return Boolean(providerKeys.resolve('groq'));
  if (normalized === 'deepseek') return Boolean(providerKeys.resolve('deepseek'));
  if (normalized === PROVIDER_IDS.gemini) return Boolean(providerKeys.resolve(PROVIDER_IDS.gemini));
  if (normalized === 'ollama') return Boolean(envString('OLLAMA_BASE_URL') || envString('OLLAMA_MODEL'));
  return false;
}

export async function inferText(provider: string, prompt: string, args: string[]): Promise<JsonObject> {
  if (!prompt.trim()) return { ok: false, reason: 'empty-prompt' };
  try {
    if (provider === 'ollama') {
      const baseUrl = (envString('OLLAMA_BASE_URL') || 'http://127.0.0.1:11434').replace(/\/$/u, '');
      const model = readFlag(args, 'model') || envString('OLLAMA_MODEL') || getModelForProvider('ollama');
      const response = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, prompt, stream: false }),
      });
      const data = await response.json() as JsonObject;
      return { ok: response.ok, status: response.status, provider, model, text: data.response || data.error || '' };
    }
    if (provider === PROVIDER_IDS.gemini) {
      const key = providerKeys.resolve(PROVIDER_IDS.gemini);
      if (!key) return { ok: false, reason: 'missing-gemini-api-key' };
      const model = readFlag(args, 'model') || envString('GEMINI_MODEL') || getModelForProvider(PROVIDER_IDS.gemini);
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent...key=${key}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      const data = await response.json() as JsonObject;
      const candidates = Array.isArray(data.candidates) ? data.candidates : [];
      const first = (candidates[0] || {}) as JsonObject;
      const content = (first.content || {}) as JsonObject;
      const parts = Array.isArray(content.parts) ? content.parts : [];
      return { ok: response.ok, status: response.status, provider, model, text: String((parts[0] as JsonObject | undefined)?.text || data.error || '') };
    }
    const openAiLike = resolveOpenAiLikeProvider(provider, args);
    if (!openAiLike.apiKey) return { ok: false, reason: `missing-${provider}-api-key` };
    const response = await fetch(`${openAiLike.baseUrl.replace(/\/$/u, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${openAiLike.apiKey}`,
      },
      body: JSON.stringify({ model: openAiLike.model, messages: [{ role: 'user', content: prompt }] }),
    });
    const data = await response.json() as JsonObject;
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const message = ((choices[0] as JsonObject | undefined)?.message || {}) as JsonObject;
    return { ok: response.ok, status: response.status, provider, model: openAiLike.model, text: String(message.content || data.error || '') };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[Zavorth Cli Live Namespaces] filesystem check failed', error);
    return { ok: false, reason: error instanceof Error ? err.message : String(error) };
  }
}

const OPENAI_COMPATIBLE_DEFAULT_BASE_URLS: Readonly<Record<string, string>> = {
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com/v1',
  [PROVIDER_IDS.openai]: 'https://api.openai.com/v1',
};

function resolveOpenAiLikeApiKey(providerId: string): string | undefined {
  switch (providerId) {
    case PROVIDER_IDS.openai:
      return providerKeys.resolve(PROVIDER_IDS.openai);
    case 'openrouter':
      return providerKeys.resolve('openrouter');
    case 'groq':
      return providerKeys.resolve('groq');
    case 'deepseek':
      return providerKeys.resolve('deepseek');
    default:
      return undefined;
  }
}

export function resolveOpenAiLikeProvider(provider: string, args: string[]): { baseUrl: string; apiKey?: string; model: string } {
  const normalized = provider.trim().toLowerCase() || PROVIDER_IDS.openai;
  const prefix = envPrefix(normalized);
  const defaultBaseUrl = OPENAI_COMPATIBLE_DEFAULT_BASE_URLS[normalized] || '';
  const baseUrl = envString(`${prefix}_BASE_URL`) || defaultBaseUrl;
  const apiKey = resolveOpenAiLikeApiKey(normalized);
  let model = readFlag(args, 'model') || envString(`${prefix}_MODEL`) || '';
  if (!model && normalized !== 'openrouter') {
    try {
      model = getModelForProvider(normalized);
    } catch {
      model = '';
    }
  }
  return { baseUrl, apiKey, model };
}

export function idFromSpec(spec: string): string {
  return spec.replace(/[^a-z0-9._-]+/giu, '-').replace(/^-+|-+$/gu, '').toLowerCase() || idWithTime('plugin');
}

export function resolveNpmCommand(): string {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

export async function postJson(url: string, body: unknown): Promise<JsonObject> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, status: response.status };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[Zavorth Cli Live Namespaces] network request failed', error);
    return { ok: false, reason: error instanceof Error ? err.message : String(error) };
  }
}

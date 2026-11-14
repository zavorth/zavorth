import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';
import { loadZavorthYaml, ZavorthYamlSchema } from '../../../../../shared/config/zavorthYaml.js';
import { findProjectRoot } from '../../../../../shared/config/configHelpers.js';
import { logger } from '../../../../../logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { PROVIDER_IDS } from '../../../../providers/catalog/ProviderIdentifiers.js';

export interface DesktopEnvVarInfo {
  readonly key: string;
  readonly prompt: string;
  readonly url: string | null;
  readonly default: string | null;
  readonly is_set: boolean;
}

export class DesktopConfigBridgeService {
  constructor(private readonly projectRoot?: string) {}

  private getRoot(): string {
    return this.projectRoot || findProjectRoot();
  }

  public getConfig(_options?: { includeDefaults?: boolean; profile?: string | null }): Record<string, unknown> {
    try {
      const root = this.getRoot();
      const yamlConfig = loadZavorthYaml(root);
      const rawObj = JSON.parse(JSON.stringify(yamlConfig)) as Record<string, unknown>;

      return {
        ...rawObj,
        display: {
          language: (yamlConfig.agent as { language?: string })?.language || 'en',
          theme: 'system',
        },
      };
    } catch (err: unknown) {
      logger.warn('[DesktopConfigBridgeService] Failed to load config:', err);
      return {};
    }
  }

  public getDefaults(): Record<string, unknown> {
    try {
      const defaults = ZavorthYamlSchema.parse({});
      return JSON.parse(JSON.stringify(defaults)) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  public getSchema(): { schema: Record<string, unknown>; ui_schema: Record<string, unknown> } {
    return {
      schema: {
        type: 'object',
        properties: {
          agent: {
            type: 'object',
            properties: {
              model: { type: 'string', description: 'Default model for agent runs' },
              provider: { type: 'string', description: 'Default provider for agent runs' },
              profile: { type: 'string', description: 'Agent operational profile' },
              language: { type: 'string', description: 'Interface language' },
            },
          },
          providers: {
            type: 'object',
            properties: {
              default: { type: 'string', description: 'Primary LLM provider' },
            },
          },
        },
      },
      ui_schema: {},
    };
  }

  public saveConfig(
    patch: Record<string, unknown>,
    _options?: { preserveLanguage?: boolean; profile?: string | null }
  ): { ok: boolean } {
    try {
      const root = this.getRoot();
      const filePath = path.join(root, 'zavorth.yml');
      let currentRaw: Record<string, unknown> = {};

      if (fs.existsSync(filePath)) {
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const loaded = yaml.load(content);
          if (typeof loaded === 'object' && loaded !== null) {
            currentRaw = loaded as Record<string, unknown>;
          }
        } catch {
          currentRaw = {};
        }
      }

      // Deep merge patch onto currentRaw
      const merge = (target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> => {
        for (const key of Object.keys(source)) {
          const sourceVal = source[key];
          const targetVal = target[key];
          if (
            sourceVal &&
            typeof sourceVal === 'object' &&
            !Array.isArray(sourceVal) &&
            targetVal &&
            typeof targetVal === 'object' &&
            !Array.isArray(targetVal)
          ) {
            merge(targetVal as Record<string, unknown>, sourceVal as Record<string, unknown>);
          } else {
            target[key] = sourceVal;
          }
        }
        return target;
      };

      const merged = merge(currentRaw, patch);
      fs.writeFileSync(filePath, yaml.dump(merged, { indent: 2 }), 'utf8');
      logger.info('[DesktopConfigBridgeService] Successfully updated zavorth.yml with new settings.');
      return { ok: true };
    } catch (err: unknown) {
      logger.error('[DesktopConfigBridgeService] Failed to save config:', err);
      return { ok: false };
    }
  }

  public getEnvVars(): Record<string, DesktopEnvVarInfo> {
    const knownKeys = [
      'ZAVORTH_DEFAULT_PROVIDER',
      'ZAVORTH_DEFAULT_MODEL',
      'GEMINI_API_KEY',
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'OLLAMA_BASE_URL',
      'GROQ_API_KEY',
    ];

    const sourceValues: Record<string, string | undefined> = {
      ZAVORTH_DEFAULT_PROVIDER: process.env.ZAVORTH_DEFAULT_PROVIDER,
      ZAVORTH_DEFAULT_MODEL: process.env.ZAVORTH_DEFAULT_MODEL,
      GEMINI_API_KEY: providerKeys.resolve(PROVIDER_IDS.gemini),
      OPENAI_API_KEY: providerKeys.resolve(PROVIDER_IDS.openai),
      ANTHROPIC_API_KEY: providerKeys.resolve(PROVIDER_IDS.anthropic),
      OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
      GROQ_API_KEY: providerKeys.resolve('groq'),
    };

    const result: Record<string, DesktopEnvVarInfo> = {};
    for (const key of knownKeys) {
      const value = sourceValues[key];
      result[key] = {
        key,
        prompt: `Environment variable ${key}`,
        url: null,
        default: null,
        is_set: Boolean(value && value.trim().length > 0),
      };
    }

    return result;
  }

  public setEnvVar(key: string, value: string): { ok: boolean } {
    const cleanKey = key.trim();
    if (!cleanKey) {
      return { ok: false };
    }
    switch (cleanKey) {
      case 'ZAVORTH_DEFAULT_PROVIDER':
        process.env.ZAVORTH_DEFAULT_PROVIDER = value;
        return { ok: true };
      case 'ZAVORTH_DEFAULT_MODEL':
        process.env.ZAVORTH_DEFAULT_MODEL = value;
        return { ok: true };
      case 'GEMINI_API_KEY':
        providerKeys.resolve(PROVIDER_IDS.gemini) = value;
        return { ok: true };
      case 'OPENAI_API_KEY':
        providerKeys.resolve(PROVIDER_IDS.openai) = value;
        return { ok: true };
      case 'ANTHROPIC_API_KEY':
        providerKeys.resolve(PROVIDER_IDS.anthropic) = value;
        return { ok: true };
      case 'OLLAMA_BASE_URL':
        process.env.OLLAMA_BASE_URL = value;
        return { ok: true };
      case 'GROQ_API_KEY':
        providerKeys.resolve('groq') = value;
        return { ok: true };
      default:
        return { ok: false };
    }
  }
}

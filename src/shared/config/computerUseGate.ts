import { loadZavorthYaml } from './zavorthYaml.js';
import { logger } from '../../logger.js';

export type ComputerUseGateSource = 'yaml' | 'env-deprecated' | 'profile-default' | 'request';

export interface ComputerUseGateInput {
  readonly yamlEnabled?: boolean | null;
  readonly yamlProfile?: string | null;
  readonly env?: NodeJS.ProcessEnv;
  readonly profileKeys?: readonly string[];
}

export interface ComputerUseExplicit {
  readonly explicit: boolean | null;
  readonly source: ComputerUseGateSource;
}

const TRUSTED_PROFILES: ReadonlySet<string> = new Set(['trusted', 'dangerous']);

let enabledDeprecationWarned = false;
let isolationDeprecationWarned = false;

function readEnvTrimmed(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function resolveComputerUseExplicit(input: ComputerUseGateInput = {}): ComputerUseExplicit {
  if (typeof input.yamlEnabled === 'boolean') {
    return { explicit: input.yamlEnabled, source: 'yaml' };
  }
  const env = input.env || process.env;
  const raw = readEnvTrimmed(env, 'ZAVORTH_COMPUTER_USE_ENABLED').toLowerCase();
  if (raw === 'true' || raw === 'false') {
    if (!enabledDeprecationWarned) {
      enabledDeprecationWarned = true;
      logger.warn('[ComputerUse] Deprecated env var: ZAVORTH_COMPUTER_USE_ENABLED; set computerUse.enabled in zavorth.yml instead.');
    }
    return { explicit: raw === 'true', source: 'env-deprecated' };
  }
  return { explicit: null, source: 'profile-default' };
}

export function resolveComputerUseProfile(input: ComputerUseGateInput = {}): string {
  const yamlProfile = typeof input.yamlProfile === 'string' ? input.yamlProfile.trim().toLowerCase() : '';
  if (yamlProfile) {
    return yamlProfile;
  }
  const env = input.env || process.env;
  const keys = input.profileKeys || ['ZAVORTH_COMPUTER_USE_PROFILE', 'ZAVORTH_MCP_PROFILE'];
  for (const key of keys) {
    const value = readEnvTrimmed(env, key).toLowerCase();
    if (value) {
      return value;
    }
  }
  return 'safe';
}

export function isTrustedExecutionProfile(profile: string): boolean {
  return TRUSTED_PROFILES.has(String(profile || '').trim().toLowerCase());
}

export function resolveComputerUseAllowed(input: ComputerUseGateInput = {}): {
  allowed: boolean;
  source: ComputerUseGateSource;
} {
  const { explicit, source } = resolveComputerUseExplicit(input);
  if (explicit !== null) {
    return { allowed: explicit, source };
  }
  return { allowed: isTrustedExecutionProfile(resolveComputerUseProfile(input)), source: 'profile-default' };
}

export interface ComputerUseYamlSection {
  readonly enabled?: boolean;
  readonly profile?: string;
  readonly browserIsolation?: string;
}

export function loadComputerUseYaml(projectRoot?: string): ComputerUseYamlSection {
  const section = loadZavorthYaml(projectRoot).computerUse;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    ...(typeof section.enabled === 'boolean' ? { enabled: section.enabled } : {}),
    ...(typeof section.profile === 'string' ? { profile: section.profile } : {}),
    ...(typeof section.browserIsolation === 'string' ? { browserIsolation: section.browserIsolation } : {}),
  };
}

export function selectBrowserIsolation(input: {
  readonly requestValue?: unknown;
  readonly yamlValue?: string | null;
  readonly envValue?: string | null;
}): { value: string; source: ComputerUseGateSource | 'none' } {
  const request = String(input.requestValue || '').trim();
  if (request) {
    return { value: request, source: 'request' };
  }
  const yaml = typeof input.yamlValue === 'string' ? input.yamlValue.trim() : '';
  if (yaml) {
    return { value: yaml, source: 'yaml' };
  }
  const env = typeof input.envValue === 'string' ? input.envValue.trim() : '';
  if (env) {
    if (!isolationDeprecationWarned) {
      isolationDeprecationWarned = true;
      logger.warn('[ComputerUse] Deprecated env var: ZAVORTH_BROWSER_ISOLATION; set computerUse.browserIsolation in zavorth.yml instead.');
    }
    return { value: env, source: 'env-deprecated' };
  }
  return { value: '', source: 'none' };
}

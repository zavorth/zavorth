import { resolveUserProviderSelection } from '../../ecosystem/application/UserSelectionResolver.js';
import { providerCatalogRegistry } from '../../providers/catalog/ProviderCatalogRegistry.js';
import { getLiveProviderDefaults } from '../../../shared/config/sections/modelsConfig.js';
import type {
  LiveProviderFamily,
  ResolvedLiveCredentials,
} from '../../providers/domain/LiveProviderProbePort.js';
import { PROVIDER_IDS } from '../../providers/catalog/ProviderIdentifiers.js';

export type { LiveProviderFamily, ResolvedLiveCredentials };

const GEMINI_FAMILY_IDS = new Set(['gemma', 'google', 'google-ai-studio', 'google-genai', 'gemini-interactions']);
const OPENAI_FAMILY_IDS = new Set(['oa', 'openai-compatible']);
const ANTHROPIC_FAMILY_IDS = new Set([PROVIDER_IDS.claude, 'anthropic-direct', 'anthropic-vertex', 'bedrock-claude']);

export function liveProviderFamilyFromId(
  providerId: string | null | undefined,
): LiveProviderFamily | null {
  const id = String(providerId || '').trim().toLowerCase();
  if (!id) return null;
  const catalogEntry = providerCatalogRegistry.get(id);
  if (catalogEntry) {
    if (catalogEntry.protocol === 'gemini_native') return PROVIDER_IDS.gemini;
    if (catalogEntry.protocol === 'claude_native' || catalogEntry.protocol === PROVIDER_IDS.anthropic) return PROVIDER_IDS.anthropic;
    if (catalogEntry.id === PROVIDER_IDS.openai) return PROVIDER_IDS.openai;
  }
  if (GEMINI_FAMILY_IDS.has(id)) return PROVIDER_IDS.gemini;
  if (ANTHROPIC_FAMILY_IDS.has(id)) return PROVIDER_IDS.anthropic;
  if (OPENAI_FAMILY_IDS.has(id)) return PROVIDER_IDS.openai;
  return null;
}

function keyForFamily(family: string, env: NodeJS.ProcessEnv): string {
  const norm = family.toLowerCase();
  if (norm === PROVIDER_IDS.gemini) return String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '').trim();
  if (norm === PROVIDER_IDS.openai) return String(env.OPENAI_API_KEY || '').trim();
  if (norm === PROVIDER_IDS.anthropic) return String(env.ANTHROPIC_API_KEY || '').trim();
  const prefix = norm.toUpperCase();
  return String(env[`${prefix}_API_KEY`] || '').trim();
}

function availableKeyFamilies(env: NodeJS.ProcessEnv): string[] {
  return ([PROVIDER_IDS.gemini, PROVIDER_IDS.openai, PROVIDER_IDS.anthropic])
    .filter((family) => keyForFamily(family, env).length >= 12);
}

/** Resolve credentials without silently overriding the provider chosen by the user. */
export function resolveLiveCredentials(input: {
  projectRoot?: string;
  env?: NodeJS.ProcessEnv;
}): ResolvedLiveCredentials {
  const env = input.env || process.env;
  const selection = resolveUserProviderSelection({ projectRoot: input.projectRoot, env });
  const selectedFamily = liveProviderFamilyFromId(selection.providerId);
  const available = availableKeyFamilies(env);

  if (selectedFamily) {
    const apiKey = keyForFamily(selectedFamily, env);
    if (apiKey.length < 12) {
      return {
        family: selectedFamily,
        providerId: selection.providerId || selectedFamily,
        modelId: selection.modelId || getLiveProviderDefaults(selectedFamily).model,
        apiKey: '',
        selection,
        credentialSource: 'none',
        reason: `Provider "${selection.providerId}" is selected but no matching API key is configured.`,
      };
    }
    return {
      family: selectedFamily,
      providerId: selection.providerId || selectedFamily,
      modelId: selection.modelId || getLiveProviderDefaults(selectedFamily).model,
      apiKey,
      selection,
      credentialSource: 'selection',
    };
  }

  if (available.length === 1) {
    const family = available[0];
    return {
      family,
      providerId: family,
      modelId: getLiveProviderDefaults(family).model,
      apiKey: keyForFamily(family, env),
      selection,
      credentialSource: 'single-key-infer',
    };
  }

  const ambiguous = available.length > 1;
  return {
    family: null,
    providerId: 'unconfigured',
    modelId: '',
    apiKey: '',
    selection,
    credentialSource: 'none',
    reason: ambiguous ? 'Multiple provider keys present and no user provider selected. Set LLM_PROVIDER / preference or leave a single key family.'
      : 'No provider selected and no API keys found (OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY).',
  };
}

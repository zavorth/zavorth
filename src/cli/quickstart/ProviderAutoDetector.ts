import { UNIVERSAL_PROVIDER_CATALOG } from '../../services/providers/catalog/UniversalProviderCatalog.js';

export type DetectedProvider = {
  provider: string;
  envKey: string;
  apiKey: string;
  defaultModel: string;
};

function readEnvKey(...keys: string[]): string | null {
  for (const key of keys) {
    const normalized = key.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    const value = process.env[normalized] || process.env[key];
    if (value && value.trim()) return value.trim();
  }
  return null;
}

export function detectAvailableProviders(): DetectedProvider[] {
  const detected: DetectedProvider[] = [];
  for (const entry of UNIVERSAL_PROVIDER_CATALOG) {
    const keys = entry.envKeys && entry.envKeys.length > 0 ? entry.envKeys : [entry.envKey];
    const apiKey = readEnvKey(...keys);
    if (apiKey) {
      const matchedKey = keys.find((k) => {
        const normalized = k.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
        return process.env[normalized] || process.env[k];
      }) || keys[0];
      detected.push({
        provider: entry.id,
        envKey: matchedKey,
        apiKey,
        defaultModel: entry.defaultModel || 'default',
      });
    }
  }
  return detected;
}

export function getDefaultModelForProvider(provider: string): string {
  const entry = UNIVERSAL_PROVIDER_CATALOG.find((e) => e.id === provider);
  return entry?.defaultModel || 'default';
}

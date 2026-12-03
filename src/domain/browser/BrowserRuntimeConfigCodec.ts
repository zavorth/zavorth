import type {
  BrowserBackendPreference,
  BrowserChannel,
  BrowserLaunchMode,
  BrowserRuntimeConfig,
} from './BrowserRuntimeContract.js';

type MutableBrowserRuntimeConfig = {
  -readonly [K in keyof BrowserRuntimeConfig]: BrowserRuntimeConfig[K];
};

/** Coerces persisted JSON into the runtime configuration, preserving defaults. */
export function coerceBrowserRuntimeConfig(
  value: unknown,
  defaults: BrowserRuntimeConfig,
): BrowserRuntimeConfig {
  if (!isRecord(value)) return defaults;

  const draft: MutableBrowserRuntimeConfig = {
    ...defaults,
    spareSessionIds: [...defaults.spareSessionIds],
  };

  if (typeof value.backend === 'string') {
    draft.backend = value.backend as BrowserBackendPreference;
  }
  if (typeof value.executablePath === 'string') {
    draft.executablePath = optionalTrim(value.executablePath);
  }
  if (typeof value.channel === 'string') {
    draft.channel = value.channel as BrowserChannel;
  }
  if (typeof value.launchMode === 'string') {
    draft.launchMode = value.launchMode as BrowserLaunchMode;
  }
  if (typeof value.profileRoot === 'string' && value.profileRoot.trim()) {
    draft.profileRoot = value.profileRoot.trim();
  }
  if (typeof value.cdpEndpoint === 'string') {
    draft.cdpEndpoint = optionalTrim(value.cdpEndpoint);
  }
  if (typeof value.cloudProviderId === 'string') {
    draft.cloudProviderId = optionalTrim(value.cloudProviderId);
  }
  if (typeof value.maxLiveBrowsers === 'number') {
    draft.maxLiveBrowsers = value.maxLiveBrowsers;
  }
  if (typeof value.idleTimeoutMs === 'number') {
    draft.idleTimeoutMs = value.idleTimeoutMs;
  }
  if (typeof value.memoryPressureMb === 'number') {
    draft.memoryPressureMb = value.memoryPressureMb;
  }
  if (Array.isArray(value.spareSessionIds)) {
    draft.spareSessionIds = value.spareSessionIds.filter(
      (entry): entry is string => typeof entry === 'string',
    );
  }
  if (typeof value.recentGraceMs === 'number') {
    draft.recentGraceMs = value.recentGraceMs;
  }

  return draft;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalTrim(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

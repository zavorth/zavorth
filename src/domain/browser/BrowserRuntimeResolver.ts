import fs from 'node:fs';
import path from 'node:path';
import {
  BrowserConfigurationError,
  type BrowserBackendKind,
  type BrowserBackendPreference,
  type BrowserChannel,
  type BrowserProbeResult,
  type BrowserResolutionSource,
  type BrowserRuntimeConfig,
  type BrowserRuntimeResolution,
} from './BrowserRuntimeContract.js';

const BACKENDS: readonly BrowserBackendPreference[] = ['auto', 'managed', 'system', 'attached-cdp', 'cloud'];
const LAUNCH_MODES = new Set(['headless', 'headed']);
const CHANNELS: readonly BrowserChannel[] = ['chrome', 'edge', 'brave', 'chromium'];
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const CDP_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:']);
const MAX_PROFILE_KEY_LENGTH = 128;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/iu;

export interface BrowserResolutionInput {
  readonly config: BrowserRuntimeConfig;
  readonly probe?: BrowserProbeResult;
  readonly cloudProviderIds?: readonly string[];
  readonly fileExists?: (candidate: string) => boolean;
}

export type LoopbackCdpResult =
  | { readonly ok: true; readonly endpoint: string }
  | { readonly ok: false; readonly error: string };

/** Validates a persisted or externally supplied runtime configuration. */
export function validateBrowserRuntimeConfig(config: BrowserRuntimeConfig): string[] {
  const errors: string[] = [];

  if (!BACKENDS.includes(config.backend)) {
    errors.push(`backend must be one of ${BACKENDS.join(', ')}.`);
  }
  if (!LAUNCH_MODES.has(config.launchMode)) {
    errors.push('launchMode must be headless or headed.');
  }
  if (!config.profileRoot.trim()) {
    errors.push('profileRoot must be a non-empty path.');
  }
  if (!Number.isInteger(config.maxLiveBrowsers) || config.maxLiveBrowsers < 1 || config.maxLiveBrowsers > 32) {
    errors.push('maxLiveBrowsers must be an integer between 1 and 32.');
  }
  if (!Number.isInteger(config.idleTimeoutMs) || config.idleTimeoutMs < 1000) {
    errors.push('idleTimeoutMs must be an integer of at least 1000.');
  }
  if (
    config.memoryPressureMb !== undefined
    && (!Number.isInteger(config.memoryPressureMb) || config.memoryPressureMb < 0)
  ) {
    errors.push('memoryPressureMb must be a non-negative integer when provided.');
  }
  if (!Number.isInteger(config.recentGraceMs) || config.recentGraceMs < 0) {
    errors.push('recentGraceMs must be a non-negative integer.');
  }
  if (config.executablePath !== undefined && !config.executablePath.trim()) {
    errors.push('executablePath cannot be empty when provided.');
  }
  if (config.channel !== undefined && !CHANNELS.includes(config.channel)) {
    errors.push(`channel must be one of ${CHANNELS.join(', ')} when provided.`);
  }
  if (config.spareSessionIds.length > 64) {
    errors.push('spareSessionIds cannot contain more than 64 entries.');
  }
  const seenSpareIds = new Set<string>();
  for (const sessionId of config.spareSessionIds) {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      errors.push('spareSessionIds must contain only non-empty strings.');
      continue;
    }
    if (sessionId.length > MAX_PROFILE_KEY_LENGTH) {
      errors.push(`spareSessionIds entries must be at most ${MAX_PROFILE_KEY_LENGTH} characters.`);
    }
    if (seenSpareIds.has(sessionId)) {
      errors.push(`spareSessionIds contains duplicate "${sessionId}".`);
    }
    seenSpareIds.add(sessionId);
  }
  if (config.backend === 'attached-cdp') {
    const endpoint = parseLoopbackCdpEndpoint(config.cdpEndpoint);
    if (endpoint.ok === false) errors.push(endpoint.error);
  }
  if (config.backend === 'cloud' && !config.cloudProviderId?.trim()) {
    errors.push('cloudProviderId is required when backend is cloud.');
  }

  return errors;
}

/**
 * Accepts only loopback CDP endpoints without embedded credentials.
 * Attached browsers are externally owned, so a non-loopback endpoint would
 * expose the control surface to the network.
 */
export function parseLoopbackCdpEndpoint(endpoint: string | undefined): LoopbackCdpResult {
  const trimmed = endpoint?.trim();
  if (!trimmed) {
    return { ok: false, error: 'cdpEndpoint is required when backend is attached-cdp.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `cdpEndpoint is not a valid URL: ${trimmed}` };
  }

  if (!CDP_PROTOCOLS.has(parsed.protocol)) {
    return { ok: false, error: 'cdpEndpoint must use http, https, ws, or wss.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'cdpEndpoint must not embed credentials.' };
  }

  const hostname = parsed.hostname.replace(/^\[/u, '').replace(/\]$/u, '').toLowerCase();
  if (!LOOPBACK_HOSTS.has(hostname)) {
    return {
      ok: false,
      error: `cdpEndpoint must target loopback (127.0.0.1, localhost, or ::1); received "${hostname}".`,
    };
  }

  return { ok: true, endpoint: parsed.toString() };
}

/** Resolves the configured backend without provisioning or launching anything. */
export function resolveBrowserRuntime(input: BrowserResolutionInput): BrowserRuntimeResolution {
  const { config } = input;
  const fileExists = input.fileExists ?? fs.existsSync;
  const probe = input.probe ?? { managed: null, system: null };

  if (config.backend === 'attached-cdp') {
    const endpoint = parseLoopbackCdpEndpoint(config.cdpEndpoint);
    if (endpoint.ok === false) {
      return unavailable('attached-cdp', 'attached-cdp', endpoint.error);
    }
    return {
      available: true,
      backend: 'attached-cdp',
      source: 'attached-cdp',
      cdpEndpoint: endpoint.endpoint,
    };
  }

  if (config.backend === 'cloud') {
    const providerId = config.cloudProviderId?.trim();
    if (!providerId) {
      return unavailable('cloud', 'cloud', 'cloudProviderId is required when backend is cloud.');
    }
    if (!input.cloudProviderIds?.includes(providerId)) {
      return unavailable(
        'cloud',
        'cloud',
        `Cloud browser provider "${providerId}" is not registered. Register the provider or choose another backend.`,
      );
    }
    return {
      available: true,
      backend: 'cloud',
      source: 'cloud',
      cloudProviderId: providerId,
    };
  }

  if (config.executablePath) {
    if (!fileExists(config.executablePath)) {
      return unavailable(
        'system',
        'configured',
        `Configured browser executable does not exist: ${config.executablePath}.`,
      );
    }
    return {
      available: true,
      backend: 'system',
      source: 'configured',
      executablePath: config.executablePath,
    };
  }

  if (config.backend === 'managed') {
    return probe.managed
      ? fromExecutable(probe.managed, 'managed')
      : unavailable(
        'managed',
        'managed',
        'The managed Chromium is not installed. Run the browser subsystem "install" operation or configure an executablePath.',
      );
  }

  if (config.backend === 'system') {
    return probe.system
      ? fromExecutable(probe.system, 'system')
      : unavailable(
        'system',
        'system',
        'No system Chromium-family browser was detected. Configure executablePath or install the managed Chromium.',
      );
  }

  if (probe.managed) return fromExecutable(probe.managed, 'managed');
  if (probe.system) return fromExecutable(probe.system, 'system');

  return unavailable(
    null,
    null,
    'No Chromium-family browser is available. Run the browser subsystem "install" operation to provision the managed Chromium.',
  );
}

/**
 * A Windows drive path is data, not a host path: when the host is POSIX the
 * resolver must keep it intact instead of prefixing the current directory.
 */
function isForeignWindowsDrivePath(value: string): boolean {
  return process.platform !== 'win32' && /^[a-zA-Z]:[\\/]/u.test(value);
}

function normalizeForeignWindowsDrivePath(value: string): string {
  return value.replace(/\\/gu, '/').replace(/\/+$/u, '');
}

/** Builds an isolated profile directory and rejects traversal attempts. */
export function resolveProfileDirectory(profileRoot: string, profileKey: string): string {
  const trimmed = profileKey.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..') {
    throw new BrowserConfigurationError('Invalid browser profile key', [
      'profileKey must be a non-empty name that is not "." or "..".',
    ]);
  }

  const sanitized = trimmed.replace(/[^a-zA-Z0-9._-]/gu, '_').slice(0, MAX_PROFILE_KEY_LENGTH);
  const withoutTrailingDots = sanitized.replace(/[. ]+$/u, '');
  if (!withoutTrailingDots || /^\.+$/u.test(withoutTrailingDots)) {
    throw new BrowserConfigurationError('Invalid browser profile key', [
      `profileKey "${profileKey}" does not contain usable characters.`,
    ]);
  }
  const safeKey = WINDOWS_RESERVED_NAME.test(withoutTrailingDots)
    ? `_${withoutTrailingDots}`
    : withoutTrailingDots;

  const foreignWindowsRoot = isForeignWindowsDrivePath(profileRoot);
  const root = foreignWindowsRoot
    ? normalizeForeignWindowsDrivePath(profileRoot)
    : path.resolve(profileRoot);
  const directory = foreignWindowsRoot
    ? `${root}/${safeKey}`
    : path.resolve(root, safeKey);
  const separator = foreignWindowsRoot ? '/' : path.sep;
  if (directory !== root && !directory.startsWith(`${root}${separator}`)) {
    throw new BrowserConfigurationError('Invalid browser profile key', [
      `profileKey "${profileKey}" escapes the configured profileRoot.`,
    ]);
  }

  return directory;
}

function fromExecutable(
  executable: { readonly backend: 'managed' | 'system'; readonly executablePath: string; readonly version?: string },
  source: 'managed' | 'system',
): BrowserRuntimeResolution {
  return {
    available: true,
    backend: executable.backend,
    source,
    executablePath: executable.executablePath,
    ...(executable.version ? { version: executable.version } : {}),
  };
}

function unavailable(
  backend: BrowserBackendKind | null,
  source: BrowserResolutionSource | null,
  hint: string,
): BrowserRuntimeResolution {
  return { available: false, backend, source, hint };
}

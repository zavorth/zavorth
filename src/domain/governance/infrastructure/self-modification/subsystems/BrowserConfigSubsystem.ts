import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';
import {
  BrowserConfigurationError,
  type BrowserBackendPreference,
  type BrowserChannel,
  type BrowserLaunchMode,
  type BrowserRuntimeConfig,
  type BrowserRuntimeConfigStorePort,
  type BrowserRuntimeControlPort,
} from '../../../../browser/BrowserRuntimeContract.js';
import { BrowserRuntimeConfigStore } from '../../../../browser/BrowserRuntimeConfigStore.js';
import { coerceBrowserRuntimeConfig } from '../../../../browser/BrowserRuntimeConfigCodec.js';
import { validateBrowserRuntimeConfig } from '../../../../browser/BrowserRuntimeResolver.js';
import { getSharedBrowserRuntime } from '../../../../browser/SharedBrowserRuntime.js';

export interface BrowserConfigSubsystemOptions {
  readonly runtime?: BrowserRuntimeControlPort;
  readonly store?: BrowserRuntimeConfigStorePort;
  readonly config?: BrowserRuntimeConfig;
}

const OPERATIONS = new Set(['set', 'install', 'repair']);
const BACKENDS: readonly BrowserBackendPreference[] = ['auto', 'managed', 'system', 'attached-cdp', 'cloud'];
const CHANNELS: readonly BrowserChannel[] = ['chrome', 'edge', 'brave', 'chromium'];
const LAUNCH_MODES: readonly BrowserLaunchMode[] = ['headless', 'headed'];
const SET_FIELDS = new Set([
  'operation',
  'backend',
  'executablePath',
  'channel',
  'launchMode',
  'profileRoot',
  'cdpEndpoint',
  'cloudProviderId',
  'maxLiveBrowsers',
  'idleTimeoutMs',
  'memoryPressureMb',
  'spareSessionIds',
  'recentGraceMs',
]);
const ACTION_FIELDS = new Set(['operation']);
const MAX_PATH_LENGTH = 2048;
const MAX_IDENTIFIER_LENGTH = 128;

type MutableBrowserRuntimeConfig = {
  -readonly [K in keyof BrowserRuntimeConfig]: BrowserRuntimeConfig[K];
};

/**
 * Governed configuration for the shared browser runtime. Chat and
 * `system_config` are the primary path; there is no dedicated settings screen.
 */
export class BrowserConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'browser';
  public readonly sensitivity = 'critical' as const;

  private readonly runtime: BrowserRuntimeControlPort;
  private readonly store: BrowserRuntimeConfigStorePort;

  constructor(options?: BrowserConfigSubsystemOptions) {
    this.runtime = options?.runtime ?? getSharedBrowserRuntime();
    this.store = options?.store ?? new BrowserRuntimeConfigStore();

    if (options?.config) {
      const errors = validateBrowserRuntimeConfig(options.config);
      if (errors.length > 0) {
        throw new BrowserConfigurationError('Invalid browser runtime configuration', errors);
      }
      this.runtime.configure(options.config);
      this.store.save(options.config);
    }
  }

  public describe(): SelfConfigDescription {
    const config = this.runtime.getConfig();
    const status = this.runtime.lastStatus();

    return {
      summary:
        'Configures the shared browser runtime used by Meeting, automation, extraction, and QA: backend, executable, profiles, launch mode, and resource limits. Never exposes credentials.',
      state: {
        backend: config.backend,
        launchMode: config.launchMode,
        executablePath: config.executablePath ?? null,
        channel: config.channel ?? null,
        cdpEndpoint: config.cdpEndpoint ?? null,
        cloudProviderId: config.cloudProviderId ?? null,
        profileRoot: config.profileRoot,
        maxLiveBrowsers: config.maxLiveBrowsers,
        idleTimeoutMs: config.idleTimeoutMs,
        memoryPressureMb: config.memoryPressureMb ?? 0,
        spareSessionIds: [...config.spareSessionIds],
        recentGraceMs: config.recentGraceMs,
        liveSessions: this.runtime.liveSessionCount(),
        availability: status
          ? {
            available: status.available,
            backend: status.backend,
            source: status.source,
            executablePath: status.executablePath ?? null,
            version: status.version ?? null,
            hint: status.hint ?? null,
          }
          : null,
      },
      changeSchema: {
        type: 'object',
        required: ['operation'],
        properties: {
          operation: {
            type: 'string',
            enum: ['set', 'install', 'repair'],
            description: 'Set runtime configuration, install the managed Chromium, or repair it.',
          },
          backend: {
            type: 'string',
            enum: ['auto', 'managed', 'system', 'attached-cdp', 'cloud'],
            description: 'Explicit backend; auto selects managed, then system. Explicit choices never fall back silently.',
          },
          executablePath: {
            type: 'string',
            description: 'Chromium-family executable to use instead of the managed install. Empty string clears it.',
          },
          channel: {
            type: 'string',
            enum: ['chrome', 'edge', 'brave', 'chromium'],
            description: 'Preferred system browser family.',
          },
          launchMode: {
            type: 'string',
            enum: ['headless', 'headed'],
            description: 'Default launch mode for new sessions.',
          },
          profileRoot: {
            type: 'string',
            description: 'Directory that holds one isolated profile per profileKey.',
          },
          cdpEndpoint: {
            type: 'string',
            description: 'Loopback CDP endpoint used only when backend is attached-cdp.',
          },
          cloudProviderId: {
            type: 'string',
            description: 'Registered cloud browser provider used only when backend is cloud.',
          },
          maxLiveBrowsers: {
            type: 'integer',
            minimum: 1,
            maximum: 32,
            description: 'Maximum concurrent browser sessions before LRU eviction.',
          },
          idleTimeoutMs: {
            type: 'integer',
            minimum: 1000,
            description: 'Idle time before a session becomes eligible for eviction.',
          },
          memoryPressureMb: {
            type: 'integer',
            minimum: 0,
            description: 'Free-memory threshold in MB; zero disables memory-pressure eviction.',
          },
          spareSessionIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Session IDs that eviction must never close.',
          },
          recentGraceMs: {
            type: 'integer',
            minimum: 0,
            description: 'Window in which a recently used session is never evicted.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';

    if (!OPERATIONS.has(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed: set, install, repair.`);
    }

    const allowed = operation === 'set' ? SET_FIELDS : ACTION_FIELDS;
    for (const field of Object.keys(change)) {
      if (!allowed.has(field)) {
        errors.push(`Unknown field "${field}" for operation "${operation}".`);
      }
    }

    if (operation === 'set') {
      validateSetFields(change, errors);
      if (errors.length === 0) {
        const next = applyChange(this.runtime.getConfig(), change);
        errors.push(...validateBrowserRuntimeConfig(next));
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> | Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim();
    if (operation === 'install' || operation === 'repair') {
      return this.runtime.provision(operation).then((result) => {
        if (!result.success) {
          throw new Error(`Browser ${operation} failed: ${result.message}`);
        }
        return { ...result };
      });
    }

    const previous = this.runtime.getConfig();
    const next = applyChange(previous, change);
    const errors = validateBrowserRuntimeConfig(next);
    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join('; ')}`);
    }

    try {
      this.store.save(next);
      this.runtime.configure(next);
    } catch (error: unknown) {
      this.rollback(previous);
      throw error;
    }
    logger.info('[BrowserConfigSubsystem] Updated browser runtime configuration', {
      backend: next.backend,
      launchMode: next.launchMode,
      maxLiveBrowsers: next.maxLiveBrowsers,
      idleTimeoutMs: next.idleTimeoutMs,
    });

    return { success: true, config: { ...next } };
  }

  public snapshot(): Record<string, unknown> {
    return { ...this.runtime.getConfig() };
  }

  public restore(snapshot: Record<string, unknown>): void {
    const previous = this.runtime.getConfig();
    const next = coerceBrowserRuntimeConfig(snapshot, previous);
    const errors = validateBrowserRuntimeConfig(next);
    if (errors.length > 0) {
      throw new Error(`Invalid browser runtime snapshot: ${errors.join('; ')}`);
    }
    try {
      this.store.save(next);
      this.runtime.configure(next);
    } catch (error: unknown) {
      this.rollback(previous);
      throw error;
    }
  }

  private rollback(previous: BrowserRuntimeConfig): void {
    try {
      this.store.save(previous);
      this.runtime.configure(previous);
    } catch (error: unknown) {
      logger.warn('[BrowserConfigSubsystem] Failed to roll back browser runtime configuration', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  public async healthcheck(): Promise<boolean> {
    return (await this.runtime.status()).available;
  }
}

function validateSetFields(change: Record<string, unknown>, errors: string[]): void {
  if (change.backend !== undefined && !BACKENDS.includes(change.backend as BrowserBackendPreference)) {
    errors.push(`backend must be one of ${BACKENDS.join(', ')}.`);
  }
  if (change.channel !== undefined && !CHANNELS.includes(change.channel as BrowserChannel)) {
    errors.push(`channel must be one of ${CHANNELS.join(', ')}.`);
  }
  if (change.launchMode !== undefined && !LAUNCH_MODES.includes(change.launchMode as BrowserLaunchMode)) {
    errors.push('launchMode must be headless or headed.');
  }
  if (change.executablePath !== undefined && !isStringWithin(change.executablePath, MAX_PATH_LENGTH)) {
    errors.push(`executablePath must be a string of at most ${MAX_PATH_LENGTH} characters.`);
  }
  if (change.profileRoot !== undefined && !isStringWithin(change.profileRoot, MAX_PATH_LENGTH)) {
    errors.push(`profileRoot must be a string of at most ${MAX_PATH_LENGTH} characters.`);
  }
  if (change.cdpEndpoint !== undefined && !isStringWithin(change.cdpEndpoint, MAX_PATH_LENGTH)) {
    errors.push(`cdpEndpoint must be a string of at most ${MAX_PATH_LENGTH} characters.`);
  }
  if (change.cloudProviderId !== undefined && !isStringWithin(change.cloudProviderId, MAX_IDENTIFIER_LENGTH)) {
    errors.push(`cloudProviderId must be a string of at most ${MAX_IDENTIFIER_LENGTH} characters.`);
  }
  if (change.maxLiveBrowsers !== undefined && !isIntegerInRange(change.maxLiveBrowsers, 1, 32)) {
    errors.push('maxLiveBrowsers must be an integer between 1 and 32.');
  }
  if (change.idleTimeoutMs !== undefined && !isIntegerInRange(change.idleTimeoutMs, 1000, Number.MAX_SAFE_INTEGER)) {
    errors.push('idleTimeoutMs must be an integer of at least 1000.');
  }
  if (change.memoryPressureMb !== undefined && !isIntegerInRange(change.memoryPressureMb, 0, Number.MAX_SAFE_INTEGER)) {
    errors.push('memoryPressureMb must be a non-negative integer.');
  }
  if (change.recentGraceMs !== undefined && !isIntegerInRange(change.recentGraceMs, 0, Number.MAX_SAFE_INTEGER)) {
    errors.push('recentGraceMs must be a non-negative integer.');
  }
  if (change.spareSessionIds !== undefined) {
    if (!Array.isArray(change.spareSessionIds)) {
      errors.push('spareSessionIds must be an array of strings.');
    } else {
      const seen = new Set<string>();
      for (const entry of change.spareSessionIds) {
        if (typeof entry !== 'string' || !entry.trim()) {
          errors.push('spareSessionIds must contain only non-empty strings.');
          continue;
        }
        if (entry.length > MAX_IDENTIFIER_LENGTH) {
          errors.push(`spareSessionIds entries must be at most ${MAX_IDENTIFIER_LENGTH} characters.`);
        }
        if (seen.has(entry)) {
          errors.push(`spareSessionIds contains duplicate "${entry}".`);
        }
        seen.add(entry);
      }
    }
  }
}

function applyChange(current: BrowserRuntimeConfig, change: Record<string, unknown>): BrowserRuntimeConfig {
  const draft: MutableBrowserRuntimeConfig = {
    ...current,
    spareSessionIds: [...current.spareSessionIds],
  };

  if (typeof change.backend === 'string') {
    draft.backend = change.backend as BrowserBackendPreference;
  }
  if (typeof change.executablePath === 'string') {
    draft.executablePath = optionalTrim(change.executablePath);
  }
  if (typeof change.channel === 'string') {
    draft.channel = change.channel as BrowserChannel;
  }
  if (typeof change.launchMode === 'string') {
    draft.launchMode = change.launchMode as BrowserLaunchMode;
  }
  if (typeof change.profileRoot === 'string') {
    draft.profileRoot = change.profileRoot.trim();
  }
  if (typeof change.cdpEndpoint === 'string') {
    draft.cdpEndpoint = optionalTrim(change.cdpEndpoint);
  }
  if (typeof change.cloudProviderId === 'string') {
    draft.cloudProviderId = optionalTrim(change.cloudProviderId);
  }
  if (typeof change.maxLiveBrowsers === 'number') {
    draft.maxLiveBrowsers = change.maxLiveBrowsers;
  }
  if (typeof change.idleTimeoutMs === 'number') {
    draft.idleTimeoutMs = change.idleTimeoutMs;
  }
  if (typeof change.memoryPressureMb === 'number') {
    draft.memoryPressureMb = change.memoryPressureMb;
  }
  if (Array.isArray(change.spareSessionIds)) {
    draft.spareSessionIds = change.spareSessionIds.filter(
      (entry): entry is string => typeof entry === 'string',
    );
  }
  if (typeof change.recentGraceMs === 'number') {
    draft.recentGraceMs = change.recentGraceMs;
  }

  return draft;
}

function isStringWithin(value: unknown, maxLength: number): boolean {
  return typeof value === 'string' && value.length <= maxLength;
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function optionalTrim(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../logger.js';
import type { MeetingProviderRuntimeConfig } from './CanonicalMeetingRuntime.js';
import {
  MEETING_PROVIDER_PROFILES,
  type MeetingProviderProfile,
} from './MeetingProviderCatalog.js';
import type { CanonicalMeetingMode } from './MeetingRuntimeContract.js';

export const MEETING_CONFIGURATION_VERSION = 1 as const;
export type MeetingConfigurationVersion = typeof MEETING_CONFIGURATION_VERSION;
export type MeetingToolPolicy = 'safe-read-only' | 'owner' | 'none';
export type MeetingProviderId = MeetingProviderProfile['id'];

/**
 * Governed, persisted Meeting selection. Credentials never live here: voice,
 * transcription, and TTS entries are provider identifiers resolved through
 * Adapter Fabric or Plugin OS bindings at participation time.
 */
export interface MeetingProviderConfiguration {
  readonly providerId: MeetingProviderId;
  readonly mode: CanonicalMeetingMode;
  readonly voiceProvider?: string;
  readonly transcriptionProvider?: string;
  readonly ttsProvider?: string;
  readonly toolPolicy?: MeetingToolPolicy;
  readonly guestName?: string;
  readonly autoJoin?: boolean;
  readonly headless?: boolean;
  readonly profileDirectory?: string;
  readonly navigationTimeoutMs?: number;
  readonly joinTimeoutMs?: number;
}

export interface MeetingConfigurationState {
  readonly version: MeetingConfigurationVersion;
  readonly providers: Readonly<Record<string, MeetingProviderConfiguration>>;
}

export type MeetingConfigurationValidation =
  | { readonly ok: true; readonly state: MeetingConfigurationState }
  | { readonly ok: false; readonly errors: readonly string[] };

export type MeetingProviderChangeResult =
  | {
    readonly ok: true;
    readonly state: MeetingConfigurationState;
    readonly providerId: MeetingProviderId;
    readonly operation: 'set' | 'remove';
    readonly config?: MeetingProviderConfiguration;
    readonly removed?: boolean;
  }
  | { readonly ok: false; readonly errors: readonly string[] };

const MAX_PROVIDER_ID_LENGTH = 64;
const MAX_PROVIDER_REFERENCE_LENGTH = 128;
const MAX_GUEST_NAME_LENGTH = 80;
const MAX_PATH_LENGTH = 2_048;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 600_000;
const MODES: readonly CanonicalMeetingMode[] = ['agent', 'bidi', 'transcribe'];
const TOOL_POLICIES: readonly MeetingToolPolicy[] = ['safe-read-only', 'owner', 'none'];

const CHANGE_FIELDS = new Set([
  'operation',
  'providerId',
  'mode',
  'voiceProvider',
  'transcriptionProvider',
  'ttsProvider',
  'toolPolicy',
  'guestName',
  'autoJoin',
  'headless',
  'profileDirectory',
  'navigationTimeoutMs',
  'joinTimeoutMs',
]);

const SET_FIELDS = new Set([
  'operation',
  'providerId',
  'mode',
  'voiceProvider',
  'transcriptionProvider',
  'ttsProvider',
  'toolPolicy',
  'guestName',
  'autoJoin',
  'headless',
  'profileDirectory',
  'navigationTimeoutMs',
  'joinTimeoutMs',
]);

const REMOVE_FIELDS = new Set(['operation', 'providerId']);

const CONFIGURATION_FIELDS = new Set([
  'providerId',
  'mode',
  'voiceProvider',
  'transcriptionProvider',
  'ttsProvider',
  'toolPolicy',
  'guestName',
  'autoJoin',
  'headless',
  'profileDirectory',
  'navigationTimeoutMs',
  'joinTimeoutMs',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function meetingProviderId(value: unknown): MeetingProviderId | undefined {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (!normalized || normalized.length > MAX_PROVIDER_ID_LENGTH) return undefined;
  return MEETING_PROVIDER_PROFILES.find((profile) => profile.id === normalized)?.id;
}

function isCanonicalMode(value: unknown): value is CanonicalMeetingMode {
  return typeof value === 'string' && MODES.includes(value as CanonicalMeetingMode);
}

function isToolPolicy(value: unknown): value is MeetingToolPolicy {
  return typeof value === 'string' && TOOL_POLICIES.includes(value as MeetingToolPolicy);
}

function isTimeout(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= MIN_TIMEOUT_MS
    && value <= MAX_TIMEOUT_MS;
}

function optionalString(
  value: unknown,
  field: string,
  maxLength: number,
  errors: string[],
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errors.push(`Field "${field}" must be a string.`);
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLength) {
    errors.push(`Field "${field}" must be at most ${maxLength} characters.`);
    return undefined;
  }
  if (trimmed.includes('\0')) {
    errors.push(`Field "${field}" must not contain null bytes.`);
    return undefined;
  }
  return trimmed;
}

function optionalBoolean(
  value: unknown,
  field: string,
  errors: string[],
): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') {
    errors.push(`Field "${field}" must be a boolean.`);
    return undefined;
  }
  return value;
}

function optionalTimeout(
  value: unknown,
  field: string,
  errors: string[],
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isTimeout(value)) {
    errors.push(`Field "${field}" must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`);
    return undefined;
  }
  return value;
}

export function defaultMeetingConfigurationState(): MeetingConfigurationState {
  return {
    version: MEETING_CONFIGURATION_VERSION,
    providers: {},
  };
}

export function defaultMeetingProviderConfiguration(
  providerId: MeetingProviderId,
): MeetingProviderConfiguration {
  return {
    providerId,
    mode: 'agent',
    toolPolicy: 'safe-read-only',
    autoJoin: true,
    headless: false,
  };
}

/**
 * Strictly normalizes a persisted or proposed Meeting configuration. Unknown
 * fields fail closed; optional credentials are never accepted here.
 */
export function normalizeMeetingConfigurationState(value: unknown): MeetingConfigurationValidation {
  const errors: string[] = [];
  if (!isPlainObject(value)) {
    return { ok: false, errors: ['Meeting configuration must be an object.'] };
  }

  const version = value.version === undefined ? MEETING_CONFIGURATION_VERSION : value.version;
  if (version !== MEETING_CONFIGURATION_VERSION) {
    errors.push(`Field "version" must be ${MEETING_CONFIGURATION_VERSION}.`);
  }

  const rawProviders = value.providers === undefined ? {} : value.providers;
  if (!isPlainObject(rawProviders)) {
    return { ok: false, errors: ['Field "providers" must be an object.'] };
  }

  const providers: Record<string, MeetingProviderConfiguration> = {};
  for (const [key, raw] of Object.entries(rawProviders)) {
    const providerId = meetingProviderId(key);
    if (!providerId) {
      errors.push(`Unknown Meeting provider "${key}".`);
      continue;
    }
    if (!isPlainObject(raw)) {
      errors.push(`Provider "${key}" must be an object.`);
      continue;
    }
    for (const field of Object.keys(raw)) {
      if (!CONFIGURATION_FIELDS.has(field)) {
        errors.push(`Unknown field "${field}" for provider "${key}".`);
      }
    }
    if (raw.providerId !== undefined && raw.providerId !== providerId) {
      errors.push(`Provider "${key}" declares a mismatched providerId.`);
    }
    const config = normalizeProviderConfiguration(providerId, raw, errors);
    if (config) providers[providerId] = config;
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    state: {
      version: MEETING_CONFIGURATION_VERSION,
      providers,
    },
  };
}

function normalizeProviderConfiguration(
  providerId: MeetingProviderId,
  raw: Record<string, unknown>,
  errors: string[],
): MeetingProviderConfiguration | undefined {
  const mode = raw.mode === undefined ? 'agent' : raw.mode;
  if (!isCanonicalMode(mode)) {
    errors.push(`Field "mode" for provider "${providerId}" must be agent, bidi, or transcribe.`);
    return undefined;
  }

  const voiceProvider = optionalString(
    raw.voiceProvider,
    `providers.${providerId}.voiceProvider`,
    MAX_PROVIDER_REFERENCE_LENGTH,
    errors,
  );
  const transcriptionProvider = optionalString(
    raw.transcriptionProvider,
    `providers.${providerId}.transcriptionProvider`,
    MAX_PROVIDER_REFERENCE_LENGTH,
    errors,
  );
  const ttsProvider = optionalString(
    raw.ttsProvider,
    `providers.${providerId}.ttsProvider`,
    MAX_PROVIDER_REFERENCE_LENGTH,
    errors,
  );
  const guestName = optionalString(
    raw.guestName,
    `providers.${providerId}.guestName`,
    MAX_GUEST_NAME_LENGTH,
    errors,
  );
  const profileDirectory = optionalString(
    raw.profileDirectory,
    `providers.${providerId}.profileDirectory`,
    MAX_PATH_LENGTH,
    errors,
  );
  const autoJoin = optionalBoolean(raw.autoJoin, `providers.${providerId}.autoJoin`, errors);
  const headless = optionalBoolean(raw.headless, `providers.${providerId}.headless`, errors);
  const navigationTimeoutMs = optionalTimeout(
    raw.navigationTimeoutMs,
    `providers.${providerId}.navigationTimeoutMs`,
    errors,
  );
  const joinTimeoutMs = optionalTimeout(
    raw.joinTimeoutMs,
    `providers.${providerId}.joinTimeoutMs`,
    errors,
  );

  let toolPolicy: MeetingToolPolicy | undefined;
  if (raw.toolPolicy !== undefined && raw.toolPolicy !== null) {
    if (!isToolPolicy(raw.toolPolicy)) {
      errors.push(`Field "toolPolicy" for provider "${providerId}" must be safe-read-only, owner, or none.`);
    } else {
      toolPolicy = raw.toolPolicy;
    }
  }

  return {
    providerId,
    mode,
    ...(voiceProvider ? { voiceProvider } : {}),
    ...(transcriptionProvider ? { transcriptionProvider } : {}),
    ...(ttsProvider ? { ttsProvider } : {}),
    ...(toolPolicy ? { toolPolicy } : {}),
    ...(guestName ? { guestName } : {}),
    ...(autoJoin !== undefined ? { autoJoin } : {}),
    ...(headless !== undefined ? { headless } : {}),
    ...(profileDirectory ? { profileDirectory } : {}),
    ...(navigationTimeoutMs !== undefined ? { navigationTimeoutMs } : {}),
    ...(joinTimeoutMs !== undefined ? { joinTimeoutMs } : {}),
  };
}

/**
 * Applies one governed change to a Meeting configuration state. `set` merges
 * the provided provider fields; `remove` deletes the provider entry. `null` or
 * an empty string clears an optional field.
 */
export function applyMeetingProviderChange(
  state: MeetingConfigurationState,
  change: Record<string, unknown>,
): MeetingProviderChangeResult {
  const errors: string[] = [];
  if (!isPlainObject(change)) {
    return { ok: false, errors: ['Meeting change must be an object.'] };
  }

  const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
  if (operation !== 'set' && operation !== 'remove') {
    return { ok: false, errors: ['Field "operation" must be set or remove.'] };
  }

  for (const field of Object.keys(change)) {
    if (!CHANGE_FIELDS.has(field)) {
      errors.push(`Unknown field "${field}".`);
      continue;
    }
    if (operation === 'remove' && !REMOVE_FIELDS.has(field)) {
      errors.push(`Field "${field}" is not valid for operation "remove".`);
    }
    if (operation === 'set' && !SET_FIELDS.has(field)) {
      errors.push(`Field "${field}" is not valid for operation "set".`);
    }
  }

  const providerId = meetingProviderId(change.providerId);
  if (!providerId) {
    errors.push('Field "providerId" must be one of the installed Meeting providers.');
  }
  if (errors.length > 0 || !providerId) {
    return { ok: false, errors };
  }

  if (operation === 'remove') {
    const providers = { ...state.providers };
    const removed = Object.prototype.hasOwnProperty.call(providers, providerId);
    delete providers[providerId];
    return {
      ok: true,
      state: { version: MEETING_CONFIGURATION_VERSION, providers },
      providerId,
      operation,
      removed,
    };
  }

  const current = state.providers[providerId] ?? defaultMeetingProviderConfiguration(providerId);
  const draft: Record<string, unknown> = { ...current };

  if (change.mode !== undefined) {
    if (!isCanonicalMode(change.mode)) {
      errors.push('Field "mode" must be agent, bidi, or transcribe.');
    } else {
      draft.mode = change.mode;
    }
  }

  assignOptionalString(draft, change, 'voiceProvider', MAX_PROVIDER_REFERENCE_LENGTH, errors);
  assignOptionalString(draft, change, 'transcriptionProvider', MAX_PROVIDER_REFERENCE_LENGTH, errors);
  assignOptionalString(draft, change, 'ttsProvider', MAX_PROVIDER_REFERENCE_LENGTH, errors);
  assignOptionalString(draft, change, 'guestName', MAX_GUEST_NAME_LENGTH, errors);
  assignOptionalString(draft, change, 'profileDirectory', MAX_PATH_LENGTH, errors);
  assignOptionalBoolean(draft, change, 'autoJoin', errors);
  assignOptionalBoolean(draft, change, 'headless', errors);
  assignOptionalTimeout(draft, change, 'navigationTimeoutMs', errors);
  assignOptionalTimeout(draft, change, 'joinTimeoutMs', errors);

  if (change.toolPolicy !== undefined) {
    if (change.toolPolicy === null || change.toolPolicy === '') {
      delete draft.toolPolicy;
    } else if (!isToolPolicy(change.toolPolicy)) {
      errors.push('Field "toolPolicy" must be safe-read-only, owner, or none.');
    } else {
      draft.toolPolicy = change.toolPolicy;
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const normalized = normalizeProviderConfiguration(providerId, draft, errors);
  if (!normalized || errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    state: {
      version: MEETING_CONFIGURATION_VERSION,
      providers: {
        ...state.providers,
        [providerId]: normalized,
      },
    },
    providerId,
    operation,
    config: normalized,
  };
}

function assignOptionalString(
  draft: Record<string, unknown>,
  change: Record<string, unknown>,
  field: string,
  maxLength: number,
  errors: string[],
): void {
  if (change[field] === undefined) return;
  if (change[field] === null || change[field] === '') {
    delete draft[field];
    return;
  }
  if (typeof change[field] !== 'string') {
    errors.push(`Field "${field}" must be a string.`);
    return;
  }
  const trimmed = String(change[field]).trim();
  if (!trimmed) {
    delete draft[field];
    return;
  }
  if (trimmed.length > maxLength) {
    errors.push(`Field "${field}" must be at most ${maxLength} characters.`);
    return;
  }
  if (trimmed.includes('\0')) {
    errors.push(`Field "${field}" must not contain null bytes.`);
    return;
  }
  draft[field] = trimmed;
}

function assignOptionalBoolean(
  draft: Record<string, unknown>,
  change: Record<string, unknown>,
  field: string,
  errors: string[],
): void {
  if (change[field] === undefined) return;
  if (change[field] === null) {
    delete draft[field];
    return;
  }
  if (typeof change[field] !== 'boolean') {
    errors.push(`Field "${field}" must be a boolean.`);
    return;
  }
  draft[field] = change[field];
}

function assignOptionalTimeout(
  draft: Record<string, unknown>,
  change: Record<string, unknown>,
  field: string,
  errors: string[],
): void {
  if (change[field] === undefined) return;
  if (change[field] === null) {
    delete draft[field];
    return;
  }
  if (!isTimeout(change[field])) {
    errors.push(`Field "${field}" must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`);
    return;
  }
  draft[field] = change[field];
}

export function meetingConfigurationPath(projectRoot = process.cwd()): string {
  return path.resolve(projectRoot, 'data', 'operational-memory', 'selfconfig', 'meeting.json');
}

export function loadMeetingConfiguration(projectRoot = process.cwd()): MeetingConfigurationState {
  return loadMeetingConfigurationFile(meetingConfigurationPath(projectRoot));
}

export function loadMeetingConfigurationFile(filePath: string): MeetingConfigurationState {
  try {
    if (!fs.existsSync(filePath)) return defaultMeetingConfigurationState();
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    const validation = normalizeMeetingConfigurationState(parsed);
    if (validation.ok === false) {
      logger.warn('[MeetingConfiguration] Ignoring invalid persisted Meeting configuration', {
        path: filePath,
        errors: validation.errors,
      });
      return defaultMeetingConfigurationState();
    }
    return validation.state;
  } catch (error: unknown) {
    logger.warn('[MeetingConfiguration] Failed to load persisted Meeting configuration', {
      path: filePath,
      error: error instanceof Error ? error.message : String(error),
    });
    return defaultMeetingConfigurationState();
  }
}

export function saveMeetingConfiguration(
  projectRoot: string,
  state: MeetingConfigurationState,
): void {
  saveMeetingConfigurationFile(meetingConfigurationPath(projectRoot), state);
}

export function saveMeetingConfigurationFile(
  filePath: string,
  state: MeetingConfigurationState,
): void {
  const validation = normalizeMeetingConfigurationState(state);
  if (validation.ok === false) {
    throw new Error(`Invalid Meeting configuration: ${validation.errors.join('; ')}`);
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const serialized = JSON.stringify(validation.state, null, 2);
  fs.writeFileSync(temporaryPath, serialized, 'utf8');
  try {
    fs.renameSync(temporaryPath, filePath);
  } catch (error: unknown) {
    try {
      fs.copyFileSync(temporaryPath, filePath);
      fs.unlinkSync(temporaryPath);
    } catch {
      try {
        fs.unlinkSync(temporaryPath);
      } catch {
        /* best-effort temp cleanup */
      }
      throw error;
    }
  }
}

/**
 * Projects governed selections onto the runtime config. Provider credentials
 * are intentionally absent; only identifiers and non-secret preferences cross.
 */
export function toMeetingRuntimeConfig(
  config: MeetingProviderConfiguration,
  workspacePath = process.cwd(),
): MeetingProviderRuntimeConfig {
  const profileDirectory = config.profileDirectory
    ? path.isAbsolute(config.profileDirectory)
      ? config.profileDirectory
      : path.resolve(workspacePath, config.profileDirectory)
    : undefined;

  const realtime: Record<string, unknown> = {};
  if (config.voiceProvider) realtime.voiceProvider = config.voiceProvider;
  if (config.transcriptionProvider) realtime.transcriptionProvider = config.transcriptionProvider;
  if (config.ttsProvider) realtime.ttsProvider = config.ttsProvider;
  if (config.toolPolicy) realtime.toolPolicy = config.toolPolicy;

  return {
    ...(profileDirectory ? { profileDirectory } : {}),
    ...(config.guestName ? { guestName: config.guestName } : {}),
    ...(config.autoJoin !== undefined ? { autoJoin: config.autoJoin } : {}),
    ...(config.headless !== undefined ? { headless: config.headless } : {}),
    ...(config.navigationTimeoutMs !== undefined
      ? { navigationTimeoutMs: config.navigationTimeoutMs }
      : {}),
    ...(config.joinTimeoutMs !== undefined ? { joinTimeoutMs: config.joinTimeoutMs } : {}),
    realtime,
  };
}

/** Field-wise merge so governed selections override plugin-provided defaults. */
export function mergeMeetingRuntimeConfigs(
  base: MeetingProviderRuntimeConfig,
  override: MeetingProviderRuntimeConfig,
): MeetingProviderRuntimeConfig {
  const { realtime: baseRealtime, ...baseRest } = base;
  const { realtime: overrideRealtime, ...overrideRest } = override;
  const realtime = { ...(baseRealtime || {}), ...(overrideRealtime || {}) };
  return {
    ...baseRest,
    ...overrideRest,
    ...(Object.keys(realtime).length > 0 ? { realtime } : {}),
  };
}

export function meetingProviderCatalog(): readonly MeetingProviderProfile[] {
  return MEETING_PROVIDER_PROFILES;
}

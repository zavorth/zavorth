import { containsOnboardingCredentialMaterial } from '../../../../../domain/onboarding/contracts/OnboardingCredentialPolicy.js';
import type {
  OnboardingJourneySnapshot,
  OnboardingPersonalizationAnswers,
  OnboardingProfileId,
  OnboardingScope,
  OnboardingUnifiedActionInput,
  OnboardingUnifiedActionResult,
  UnifiedOnboardingCatalogPayload,
  UnifiedOnboardingClientError,
  UnifiedOnboardingClientErrorKind,
} from './onboardingTypes';

const DEFAULT_SUBJECT_ID = 'local-user';
const DEFAULT_WORKSPACE_ID = 'default';

const PROFILE_IDS: readonly OnboardingProfileId[] = [
  'personal',
  'creator',
  'developer',
  'business',
  'power',
];

const PERSONALIZATION_ANSWER_KEYS: readonly (keyof OnboardingPersonalizationAnswers)[] = [
  'agentName',
  'userName',
  'preferredAddress',
  'primaryLanguage',
  'preferredTone',
  'responseDensity',
  'initiativeLevel',
  'candorLevel',
  'challengePreference',
  'externalActionPosture',
  'domain',
  'learningStyle',
  'errorHandlingDefault',
  'outputFormatDefault',
  'weekendPolicy',
  'timezone',
];

/**
 * The assistant avatar is not one of the sixteen personalization answers: it
 * is a compact selection (ADR-054) that travels alongside them. It is merged
 * on its own so the answer list stays exactly sixteen entries.
 */
const AVATAR_ANSWER_KEY = 'avatar';

export interface UnifiedOnboardingClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface UnifiedOnboardingModelPickerOptions extends UnifiedOnboardingClientOptions {
  includeAdvanced?: boolean;
  endpoint?: string;
}

export interface UnifiedOnboardingCatalogOptions extends UnifiedOnboardingClientOptions {
  refresh?: boolean;
  locale?: string;
}

export class UnifiedOnboardingRequestError extends Error implements UnifiedOnboardingClientError {
  public readonly kind: UnifiedOnboardingClientErrorKind;
  public readonly status: number;
  public readonly code: string;

  constructor(params: UnifiedOnboardingClientError) {
    super(params.message);
    this.name = 'UnifiedOnboardingRequestError';
    this.kind = params.kind;
    this.status = params.status;
    this.code = params.code;
  }

  public toClientError(): UnifiedOnboardingClientError {
    return {
      kind: this.kind,
      status: this.status,
      code: this.code,
      message: this.message,
    };
  }
}

export function toUnifiedOnboardingClientError(error: unknown): UnifiedOnboardingClientError {
  if (error instanceof UnifiedOnboardingRequestError) {
    return error.toClientError();
  }
  if (isPlainClientError(error)) {
    return {
      kind: error.kind,
      status: error.status,
      code: error.code,
      message: error.message,
    };
  }
  if (error instanceof TypeError) {
    return {
      kind: 'network',
      status: 0,
      code: 'ONBOARDING_NETWORK_ERROR',
      message: 'Unable to reach the unified onboarding service.',
    };
  }
  if (error instanceof Error) {
    return {
      kind: 'internal',
      status: 500,
      code: 'ONBOARDING_CLIENT_ERROR',
      message: 'Unexpected unified onboarding client error.',
    };
  }
  return {
    kind: 'internal',
    status: 500,
    code: 'ONBOARDING_CLIENT_ERROR',
    message: 'Unexpected unified onboarding client error.',
  };
}

/**
 * Generates an idempotent action identifier using Web Crypto UUIDs with a safe
 * fallback for restricted runtimes.
 */
export function createStableActionId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  const timePart = Date.now().toString(16).padStart(12, '0').slice(-12);
  const randomPart = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  const randomTail = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return `${randomPart}-0000-4000-8000-${timePart.slice(0, 4)}${randomTail}`;
}

/**
 * Recursively screens outgoing onboarding payloads for credential-shaped strings
 * and returns only the offending field path without exposing or retaining the value.
 */
export function findOnboardingCredentialField(payload: unknown, path = 'payload'): string | null {
  if (typeof payload === 'string') {
    return containsOnboardingCredentialMaterial(payload) ? path : null;
  }
  if (Array.isArray(payload)) {
    for (let index = 0; index < payload.length; index += 1) {
      const matched = findOnboardingCredentialField(payload[index], `${path}[${index}]`);
      if (matched) {
        return matched;
      }
    }
    return null;
  }
  if (isRecord(payload)) {
    for (const [key, value] of Object.entries(payload)) {
      if (value === null || value === undefined) {
        continue;
      }
      const nextPath = path ? `${path}.${key}` : key;
      const matched = findOnboardingCredentialField(value, nextPath);
      if (matched) {
        return matched;
      }
    }
  }
  return null;
}

/**
 * Throws a clean validation error before any network call if credential material
 * is present anywhere in the payload. Never includes secret text in errors.
 */
export function assertNoOnboardingCredentialMaterial(payload: unknown): void {
  const fieldPath = findOnboardingCredentialField(withoutTransientCredentials(payload));
  if (fieldPath) {
    throw new UnifiedOnboardingRequestError({
      kind: 'validation',
      status: 400,
      code: 'ONBOARDING_CREDENTIAL_REJECTED',
      message: `Credential-like material is not allowed in "${fieldPath}". Configure secrets via environment variables or the vault instead.`,
    });
  }
}

function withoutTransientCredentials(payload: unknown): unknown {
  if (!isRecord(payload) || payload.action !== 'apply_step' || !isRecord(payload.operation)) {
    return payload;
  }
  const operation = { ...payload.operation };
  if (operation.step === 'provider') delete operation.credential;
  if (operation.step === 'channels') delete operation.credentials;
  return { ...payload, operation };
}

/** Removes credentials before an action can be retained for a later retry. */
export function sanitizeOnboardingActionForRetry(
  payload: OnboardingUnifiedActionInput,
): OnboardingUnifiedActionInput {
  if (payload.action !== 'apply_step') return payload;
  if (payload.operation.step === 'provider') {
    const { credential: _credential, ...operation } = payload.operation;
    return { ...payload, operation };
  }
  if (payload.operation.step === 'channels') {
    return {
      ...payload,
      operation: { ...payload.operation, credentials: {} },
    };
  }
  return payload;
}

/**
 * Merges a partial personalization update onto existing answers while preserving
 * all prior non-empty answers. A field is cleared only when explicitly passed `null`.
 */
export function mergePersonalizationAnswers(
  existing: OnboardingPersonalizationAnswers | null | undefined,
  patch: OnboardingPersonalizationAnswers,
): OnboardingPersonalizationAnswers {
  const merged: OnboardingPersonalizationAnswers = {};

  if (existing) {
    for (const key of PERSONALIZATION_ANSWER_KEYS) {
      const value = existing[key];
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length > 0) {
          merged[key] = trimmed;
        }
      }
    }
  }

  for (const key of PERSONALIZATION_ANSWER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) {
      continue;
    }
    const nextValue = patch[key];
    if (nextValue === null) {
      delete merged[key];
      continue;
    }
    if (typeof nextValue === 'string') {
      const trimmed = nextValue.trim();
      if (trimmed.length > 0) {
        merged[key] = trimmed;
      }
    }
  }

  mergeAvatarAnswer(merged, existing, patch);

  return merged;
}

/**
 * Carries the assistant avatar across a merge without joining the sixteen
 * personalization answer keys. The avatar is preserved when a patch omits it
 * and removed only when it is explicitly passed `null`.
 */
function mergeAvatarAnswer(
  merged: OnboardingPersonalizationAnswers,
  existing: OnboardingPersonalizationAnswers | null | undefined,
  patch: OnboardingPersonalizationAnswers,
): void {
  const existingAvatar = existing?.[AVATAR_ANSWER_KEY];
  if (typeof existingAvatar === 'string') {
    const trimmed = existingAvatar.trim();
    if (trimmed.length > 0) {
      merged[AVATAR_ANSWER_KEY] = trimmed;
    }
  }

  if (!Object.prototype.hasOwnProperty.call(patch, AVATAR_ANSWER_KEY)) {
    return;
  }

  const nextValue = patch[AVATAR_ANSWER_KEY];
  if (nextValue === null) {
    delete merged[AVATAR_ANSWER_KEY];
    return;
  }
  if (typeof nextValue === 'string') {
    const trimmed = nextValue.trim();
    if (trimmed.length > 0) {
      merged[AVATAR_ANSWER_KEY] = trimmed;
    }
  }
}

/**
 * Extracts the selected canonical profile ID from the `profile` step evidence refs.
 */
export function extractSelectedProfileId(
  snapshot: OnboardingJourneySnapshot | null | undefined,
): OnboardingProfileId | null {
  if (!snapshot) {
    return null;
  }
  const profileStep = snapshot.steps.find((step) => step.id === 'profile');
  if (!profileStep) {
    return null;
  }
  for (const ref of profileStep.evidenceRefs) {
    if (!ref.startsWith('profile:')) {
      continue;
    }
    const candidate = ref.slice('profile:'.length) as OnboardingProfileId;
    if ((PROFILE_IDS as readonly string[]).includes(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function normalizeOnboardingScope(scope?: Partial<OnboardingScope>): OnboardingScope {
  const subjectId = typeof scope?.subjectId === 'string' && scope.subjectId.trim().length > 0
    ? scope.subjectId.trim()
    : DEFAULT_SUBJECT_ID;
  const workspaceId = typeof scope?.workspaceId === 'string' && scope.workspaceId.trim().length > 0
    ? scope.workspaceId.trim()
    : DEFAULT_WORKSPACE_ID;

  return { subjectId, workspaceId };
}

export async function fetchUnifiedOnboardingSnapshot(
  scope: Partial<OnboardingScope> = {},
  options: UnifiedOnboardingClientOptions = {},
): Promise<OnboardingJourneySnapshot> {
  const normalizedScope = normalizeOnboardingScope(scope);
  assertNoOnboardingCredentialMaterial(normalizedScope);

  const query = new URLSearchParams({
    subjectId: normalizedScope.subjectId,
    workspaceId: normalizedScope.workspaceId,
  });
  const url = buildUrl(options.baseUrl, `/api/onboarding/unified?${query.toString()}`);

  const payload = await requestJson<{ success: boolean; snapshot?: OnboardingJourneySnapshot }>(
    url,
    {
      method: 'GET',
      credentials: 'same-origin',
      headers: options.headers,
      signal: options.signal,
    },
    options.fetchImpl,
  );

  if (!payload || payload.success !== true || !payload.snapshot) {
    throw new UnifiedOnboardingRequestError({
      kind: 'internal',
      status: 500,
      code: 'ONBOARDING_INVALID_RESPONSE',
      message: 'Unified onboarding snapshot response was missing expected snapshot data.',
    });
  }

  return payload.snapshot;
}

export async function fetchUnifiedOnboardingCatalog(
  options: UnifiedOnboardingCatalogOptions = {},
): Promise<UnifiedOnboardingCatalogPayload> {
  const params = new URLSearchParams();
  if (typeof options.locale === 'string' && options.locale.trim().length > 0) {
    params.set('locale', options.locale.trim());
  }
  if (options.refresh) {
    params.set('refresh', '1');
  }
  const queryString = params.toString();
  const path = queryString
    ? `/api/onboarding/unified/catalog?${queryString}`
    : '/api/onboarding/unified/catalog';
  const url = buildUrl(options.baseUrl, path);

  const payload = await requestJson<{ success: boolean; catalog?: UnifiedOnboardingCatalogPayload }>(
    url,
    {
      method: 'GET',
      credentials: 'same-origin',
      headers: options.headers,
      signal: options.signal,
    },
    options.fetchImpl,
  );

  if (!payload || payload.success !== true || !payload.catalog) {
    throw new UnifiedOnboardingRequestError({
      kind: 'internal',
      status: 500,
      code: 'ONBOARDING_INVALID_CATALOG_RESPONSE',
      message: 'Unified onboarding catalog response was missing expected catalog data.',
    });
  }

  return payload.catalog;
}

/**
 * Fetches supplementary model-picker metadata. Non-fatal when unavailable,
 * unauthenticated, or failing.
 */
export async function fetchOptionalModelPicker(
  options: UnifiedOnboardingModelPickerOptions = {},
): Promise<Record<string, unknown> | null> {
  const includeAdvanced = options.includeAdvanced ?? true;
  const endpoint = options.endpoint ?? '/api/onboarding/model-picker';
  const separator = endpoint.includes('?') ? '&' : '?';
  const url = buildUrl(
    options.baseUrl,
    `${endpoint}${separator}includeAdvanced=${includeAdvanced ? 'true' : 'false'}`,
  );
  const fetchFn = resolveFetch(options.fetchImpl);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: options.headers,
      signal: options.signal,
    });
    if (!response.ok) {
      return null;
    }
    const parsed: unknown = await response.json().catch(() => null);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function postUnifiedOnboardingAction(
  payload: OnboardingUnifiedActionInput,
  options: UnifiedOnboardingClientOptions = {},
): Promise<OnboardingUnifiedActionResult> {
  assertNoOnboardingCredentialMaterial(payload);

  const url = buildUrl(options.baseUrl, '/api/onboarding/unified');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  const responsePayload = await requestJson<
    { success: boolean } & Partial<OnboardingUnifiedActionResult>
  >(
    url,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(payload),
      signal: options.signal,
    },
    options.fetchImpl,
  );

  if (
    !responsePayload ||
    responsePayload.success !== true ||
    !responsePayload.snapshot ||
    !responsePayload.receipt ||
    typeof responsePayload.replayed !== 'boolean'
  ) {
    throw new UnifiedOnboardingRequestError({
      kind: 'internal',
      status: 500,
      code: 'ONBOARDING_INVALID_MUTATION_RESPONSE',
      message: 'Unified onboarding action response was missing expected snapshot or receipt data.',
    });
  }

  return {
    snapshot: responsePayload.snapshot,
    receipt: responsePayload.receipt,
    replayed: responsePayload.replayed,
  };
}

async function requestJson<TResponse>(
  url: string,
  init: RequestInit,
  fetchImpl?: typeof fetch,
): Promise<TResponse> {
  const fetchFn = resolveFetch(fetchImpl);
  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch {
    throw new UnifiedOnboardingRequestError({
      kind: 'network',
      status: 0,
      code: 'ONBOARDING_NETWORK_ERROR',
      message: 'Network request to unified onboarding endpoint failed.',
    });
  }

  const parsedBody: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw normalizeHttpError(response.status, parsedBody, response.statusText);
  }

  return parsedBody as TResponse;
}

function normalizeHttpError(
  status: number,
  body: unknown,
  statusText?: string,
): UnifiedOnboardingRequestError {
  const kind = mapStatusToErrorKind(status);
  const { code, message } = extractErrorDetails(status, body, statusText);
  return new UnifiedOnboardingRequestError({
    kind,
    status,
    code,
    message,
  });
}

function mapStatusToErrorKind(status: number): UnifiedOnboardingClientErrorKind {
  if (status === 401 || status === 403) {
    return 'auth';
  }
  if (status === 409) {
    return 'conflict';
  }
  if (status >= 500) {
    return 'internal';
  }
  return 'validation';
}

function extractErrorDetails(
  status: number,
  body: unknown,
  statusText?: string,
): { code: string; message: string } {
  const defaultCode = defaultCodeForStatus(status);
  const defaultMessage = defaultMessageForStatus(status, statusText);

  if (!isRecord(body)) {
    return { code: defaultCode, message: defaultMessage };
  }

  const errorField = body.error;
  if (isRecord(errorField)) {
    const code = readNonEmptyString(errorField.code) || readNonEmptyString(errorField.type) || defaultCode;
    return { code, message: defaultMessage };
  }

  return { code: defaultCode, message: defaultMessage };
}

function defaultCodeForStatus(status: number): string {
  if (status === 401) return 'ONBOARDING_AUTH_REQUIRED';
  if (status === 403) return 'ONBOARDING_FORBIDDEN';
  if (status === 400) return 'ONBOARDING_VALIDATION_ERROR';
  if (status === 409) return 'ONBOARDING_CONFLICT';
  if (status >= 500) return 'ONBOARDING_INTERNAL_ERROR';
  return 'ONBOARDING_REQUEST_ERROR';
}

function defaultMessageForStatus(status: number, statusText?: string): string {
  if (status === 401) return 'Authentication required.';
  if (status === 403) return 'Forbidden.';
  if (status === 400) return 'Invalid onboarding request.';
  if (status === 409) return 'Onboarding revision or idempotency conflict.';
  if (status >= 500) return 'Internal unified onboarding server error.';
  return statusText && statusText.trim().length > 0
    ? statusText.trim()
    : `Request failed with status ${status}.`;
}

function buildUrl(baseUrl: string | undefined, path: string): string {
  if (!baseUrl) {
    return path;
  }
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  return `${normalizedBase}${path}`;
}

function resolveFetch(fetchImpl?: typeof fetch): typeof fetch {
  if (fetchImpl) {
    return fetchImpl;
  }
  if (typeof globalThis.fetch !== 'function') {
    throw new UnifiedOnboardingRequestError({
      kind: 'network',
      status: 0,
      code: 'ONBOARDING_FETCH_UNAVAILABLE',
      message: 'Global fetch implementation is unavailable in this environment.',
    });
  }
  return globalThis.fetch.bind(globalThis);
}

function readNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPlainClientError(value: unknown): value is UnifiedOnboardingClientError {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.kind === 'auth' ||
      value.kind === 'validation' ||
      value.kind === 'conflict' ||
      value.kind === 'network' ||
      value.kind === 'internal') &&
    typeof value.status === 'number' &&
    typeof value.code === 'string' &&
    typeof value.message === 'string'
  );
}

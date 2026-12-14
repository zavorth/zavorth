import {
  ONBOARDING_DEFAULT_WORKSPACE_ID,
  ONBOARDING_PROFILE_IDS,
  PERSONALIZATION_ANSWER_KEYS,
  type OnboardingJourneySnapshot,
  type OnboardingModelPickerPayload,
  type OnboardingPersonalizationAnswers,
  type OnboardingProfileId,
  type OnboardingScope,
  type OnboardingUnifiedActionInput,
  type OnboardingUnifiedActionResult,
  type UnifiedOnboardingCatalogPayload,
  type UnifiedOnboardingClientError,
  type UnifiedOnboardingClientErrorKind,
} from './onboardingTypes';

const DEFAULT_SUBJECT_ID = 'local-user';

// Packaged Electron serves the renderer from file://; there a root-relative
// request resolves to file:///C:/api/... instead of the local gateway. Keep the
// same default origin the desktop bridge uses when no runtime URL is known.
const DEFAULT_DESKTOP_GATEWAY_ORIGIN = 'http://127.0.0.1:20128';

const CREDENTIAL_PATTERNS: readonly RegExp[] = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
  /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|passwd|pwd)\b\s*[:=]\s*["']?[^\s"']{6,}/i,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i,
  /\bsk-(?:[A-Za-z0-9]+-)*[A-Za-z0-9_-]{12,}\b/i,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/i,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  /\b(?:sk_live|sk_test|rk_live)_[0-9A-Za-z]{12,}\b/,
  /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/,
];

type WindowWithOnboardingBaseUrl = Window & {
  __ZAVORTH_ONBOARDING_BASE_URL__?: unknown;
};

export interface UnifiedOnboardingClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface UnifiedOnboardingModelPickerOptions extends UnifiedOnboardingClientOptions {
  includeAdvanced?: boolean;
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

export function containsOnboardingCredentialMaterial(value: string): boolean {
  return CREDENTIAL_PATTERNS.some((pattern) => pattern.test(value));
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
      message: error.message || 'Unable to reach the unified onboarding service.',
    };
  }
  if (error instanceof Error) {
    return {
      kind: 'internal',
      status: 500,
      code: 'ONBOARDING_CLIENT_ERROR',
      message: error.message || 'Unexpected unified onboarding client error.',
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
 *
 * The avatar rides along with the answers but is not one of the sixteen answer
 * keys, so it is carried over and patched on its own: a patch that answers a
 * question never erases the face, and a patch that names a face never touches
 * the questions.
 */
export function mergePersonalizationAnswers(
  existing: OnboardingPersonalizationAnswers | null | undefined,
  patch: OnboardingPersonalizationAnswers,
): OnboardingPersonalizationAnswers {
  const merged: {
    -readonly [K in keyof OnboardingPersonalizationAnswers]: OnboardingPersonalizationAnswers[K];
  } = {};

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

    if (typeof existing.avatar === 'string') {
      const trimmedAvatar = existing.avatar.trim();
      if (trimmedAvatar.length > 0) {
        merged.avatar = trimmedAvatar;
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

  if (Object.prototype.hasOwnProperty.call(patch, 'avatar')) {
    const nextAvatar = patch.avatar;
    if (nextAvatar === null) {
      delete merged.avatar;
    } else if (typeof nextAvatar === 'string') {
      const trimmedAvatar = nextAvatar.trim();
      if (trimmedAvatar.length > 0) {
        merged.avatar = trimmedAvatar;
      }
    }
  }

  return merged;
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
    if ((ONBOARDING_PROFILE_IDS as readonly string[]).includes(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function normalizeOnboardingScope(scope?: Partial<OnboardingScope>): OnboardingScope {
  const subjectId =
    typeof scope?.subjectId === 'string' && scope.subjectId.trim().length > 0
      ? scope.subjectId.trim()
      : DEFAULT_SUBJECT_ID;
  const workspaceId =
    typeof scope?.workspaceId === 'string' && scope.workspaceId.trim().length > 0
      ? scope.workspaceId.trim()
      : ONBOARDING_DEFAULT_WORKSPACE_ID;

  return { subjectId, workspaceId };
}

export function resolveOnboardingBaseUrl(explicitBaseUrl?: string): string {
  if (typeof explicitBaseUrl === 'string' && explicitBaseUrl.trim().length > 0) {
    return stripTrailingSlash(explicitBaseUrl.trim());
  }
  if (typeof window !== 'undefined') {
    const windowBase = (window as WindowWithOnboardingBaseUrl).__ZAVORTH_ONBOARDING_BASE_URL__;
    if (typeof windowBase === 'string' && windowBase.trim().length > 0) {
      return stripTrailingSlash(windowBase.trim());
    }
  }
  return '';
}

export function normalizeGatewayHttpUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    return '';
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }
  const converted = trimmed
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
  try {
    const parsed = new URL(converted);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return stripTrailingSlash(parsed.origin);
    }
    return '';
  } catch {
    return '';
  }
}

export async function resolveOnboardingBaseUrlAsync(explicitBaseUrl?: string): Promise<string> {
  const syncBaseUrl = resolveOnboardingBaseUrl(explicitBaseUrl);
  if (syncBaseUrl) {
    return syncBaseUrl;
  }
  if (typeof window !== 'undefined' && typeof window.zavorthDesktop?.ipcInvoke === 'function') {
    try {
      const status = await window.zavorthDesktop.ipcInvoke('zavorth:gateway:status');
      if (isRecord(status)) {
        const httpBaseUrl = normalizeGatewayHttpUrl(status.url);
        if (httpBaseUrl) {
          return httpBaseUrl;
        }
      }
    } catch {
      // Fall through: a packaged app still has the local gateway default.
    }
  }
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return DEFAULT_DESKTOP_GATEWAY_ORIGIN;
  }
  return '';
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
  const url = await buildUrlAsync(options.baseUrl, `/api/onboarding/unified?${query.toString()}`);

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
  const url = await buildUrlAsync(options.baseUrl, path);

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
): Promise<OnboardingModelPickerPayload | null> {
  const includeAdvanced = options.includeAdvanced ?? true;
  const url = await buildUrlAsync(
    options.baseUrl,
    `/api/onboarding/model-picker?includeAdvanced=${includeAdvanced ? 'true' : 'false'}`,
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
    return isRecord(parsed) ? (parsed as OnboardingModelPickerPayload) : null;
  } catch {
    return null;
  }
}

export async function postUnifiedOnboardingAction(
  payload: OnboardingUnifiedActionInput,
  options: UnifiedOnboardingClientOptions = {},
): Promise<OnboardingUnifiedActionResult> {
  assertNoOnboardingCredentialMaterial(payload);

  const url = await buildUrlAsync(options.baseUrl, '/api/onboarding/unified');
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
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Network request to unified onboarding endpoint failed.';
    throw new UnifiedOnboardingRequestError({
      kind: 'network',
      status: 0,
      code: 'ONBOARDING_NETWORK_ERROR',
      message,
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
    const code =
      readNonEmptyString(errorField.code) || readNonEmptyString(errorField.type) || defaultCode;
    const message = readNonEmptyString(errorField.message) || defaultMessage;
    return { code, message };
  }

  if (typeof errorField === 'string' && errorField.trim().length > 0) {
    return { code: defaultCode, message: errorField.trim() };
  }

  const message = readNonEmptyString(body.message) || defaultMessage;
  return { code: defaultCode, message };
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

function stripTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

async function buildUrlAsync(baseUrl: string | undefined, path: string): Promise<string> {
  const resolved = await resolveOnboardingBaseUrlAsync(baseUrl);
  return resolved ? `${resolved}${path}` : path;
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

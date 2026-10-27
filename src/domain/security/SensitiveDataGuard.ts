import { redactSecretValue, detectSecretKinds } from './SecretRedactionService.js';
import type { AgentToolCapability } from './AgentSecurityPolicyEngine.js';
import { collapseWhitespace } from '../../i18n/caseInsensitiveReplace.js';

export type SensitiveDataFinding = {
  path: string;
  kind:
    | 'sensitive-key'
    | 'secret-assignment'
    | 'private-key'
    | 'provider-token'
    | 'bearer-token'
    | 'cloud-access-key'
    | 'jwt-token'
    | 'credential-url'
    | 'secret-ref';
  preview: string;
};

/**
 * Optional context for actor-aware secret-ref handling. When `isAuthorizedRef`
 * is provided, `secret-ref:<id>` strings pointing to credentials owned by
 * another actor are treated as sensitive findings (detect) and redacted
 * (redact) instead of passing through freely.
 */
export interface SensitiveDataGuardContext {
  actorId?: string;
  /**
   * Ownership probe supplied by the host (the guard has no direct vault
   * access). Must resolve synchronously: if it returns a Promise the guard
   * fails fast instead of guessing, because the sync API cannot await it.
   */
  isAuthorizedRef?: (refId: string, actorId: string) => boolean | Promise<boolean>;
}

const SENSITIVE_KEY_PATTERN =
  /(?:api[_-]?key|apiKey|access[_-]?token|accessToken|auth[_-]?token|authToken|authorization|client[_-]?secret|clientSecret|credential|password|private[_-]?key|privateKey|refresh[_-]?token|refreshToken|secret|token)/i;

const SECRET_REF_PATTERN = /^secret-ref:[a-z0-9_.:/-]+$/i;
const SECRET_REF_EXTRACT_PATTERN = /secret-ref:([a-z0-9_.:/-]+)/gi;
const REDACTED_PATTERN = /^\[?(?:redacted|redacted-secret|secret-redacted)\]?$/i;
const REDACTED_SECRET_PLACEHOLDER = '[redacted-secret]';

const EXFILTRATION_CAPABILITIES = new Set<AgentToolCapability>([
  'configuration',
  'credential',
  'desktop',
  'external-send',
  'mcp',
  'network',
  'plugin',
  'shell',
  'skill',
  'webhook',
]);

export function requiresSensitiveDataEgressGuard(capabilities: AgentToolCapability[]): boolean {
  return capabilities.some((capability) => EXFILTRATION_CAPABILITIES.has(capability));
}

export function detectSensitiveData(
  value: unknown,
  context?: SensitiveDataGuardContext,
): SensitiveDataFinding[] {
  const findings: SensitiveDataFinding[] = [];
  detectSensitiveDataInternal(value, '$', findings, new WeakSet<object>(), context);
  return findings;
}

export function redactSensitiveText(value: unknown): string {
  return redactSecretValue(value);
}

export function redactSensitiveData(
  value: unknown,
  context?: SensitiveDataGuardContext,
): unknown {
  return redactSensitiveDataInternal(value, new WeakSet<object>(), context);
}

function detectSensitiveDataInternal(
  value: unknown,
  path: string,
  findings: SensitiveDataFinding[],
  seen: WeakSet<object>,
  context?: SensitiveDataGuardContext,
): void {
  if (typeof value === 'string') {
    const unauthorizedRefs = unauthorizedSecretRefIds(value, context);
    if (unauthorizedRefs.length > 0) {
      findings.push({ path, kind: 'secret-ref', preview: preview(value) });
    }
    if (unauthorizedRefs.length === 0 && isAllowedSecretReference(value)) {
      return;
    }
    for (const kind of detectSecretKinds(value)) {
      findings.push({ path, kind, preview: preview(value) });
    }
    return;
  }

  if (!value || typeof value !== 'object') {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      detectSensitiveDataInternal(entry, `${path}[${index}]`, findings, seen, context),
    );
    return;
  }

  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const entryPath = `${path}.${key}`;
    if (SENSITIVE_KEY_PATTERN.test(key) && isSensitiveKeyValue(entry, context)) {
      findings.push({ path: entryPath, kind: 'sensitive-key', preview: preview(entry) });
      continue;
    }
    detectSensitiveDataInternal(entry, entryPath, findings, seen, context);
  }
}

function redactSensitiveDataInternal(
  value: unknown,
  seen: WeakSet<object>,
  context?: SensitiveDataGuardContext,
): unknown {
  if (typeof value === 'string') {
    if (!context?.isAuthorizedRef) {
      // No ownership probe configured: current behavior (refs pass free).
      return isAllowedSecretReference(value) ? value : redactSensitiveText(value);
    }
    const unauthorizedRefs = unauthorizedSecretRefIds(value, context);
    const withRefsRedacted = replaceUnauthorizedSecretRefs(value, unauthorizedRefs);
    if (isAllowedSecretReference(value)) {
      return unauthorizedRefs.length === 0 ? value : withRefsRedacted;
    }
    return redactSensitiveText(withRefsRedacted);
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => redactSensitiveDataInternal(entry, seen, context));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY_PATTERN.test(key) && isSensitiveKeyValue(entry, context)
      ? REDACTED_SECRET_PLACEHOLDER
      : redactSensitiveDataInternal(entry, seen, context);
  }
  return output;
}

function isSensitiveKeyValue(
  value: unknown,
  context?: SensitiveDataGuardContext,
): boolean {
  if (typeof value !== 'string') {
    return value !== null && value !== undefined;
  }
  const normalized = value.trim();
  if (normalized.length === 0) {
    return false;
  }
  if (!isAllowedSecretReference(normalized)) {
    return true;
  }
  // Exact secret ref: sensitive only when an ownership probe rejects it.
  if (!context?.isAuthorizedRef) {
    return false;
  }
  return unauthorizedSecretRefIds(normalized, context).length > 0;
}

function isAllowedSecretReference(value: string): boolean {
  const normalized = String(value || '').trim();
  return SECRET_REF_PATTERN.test(normalized) || REDACTED_PATTERN.test(normalized);
}

/**
 * Returns the ids of `secret-ref:<id>` occurrences inside `value` that the
 * ownership probe rejects for the acting actor. Without a probe (or without a
 * context) the list is empty, matching the historical pass-through behavior.
 * Fails fast on async probes: the guard is synchronous and must not guess.
 */
function unauthorizedSecretRefIds(
  value: string,
  context: SensitiveDataGuardContext | undefined,
): string[] {
  const probe = context?.isAuthorizedRef;
  if (!probe) {
    return [];
  }
  const actorId = typeof context.actorId === 'string' ? context.actorId.trim() : '';
  if (!actorId) {
    throw new Error('SensitiveDataGuard: isAuthorizedRef probe requires a non-empty context.actorId.');
  }

  const unauthorized: string[] = [];
  for (const match of value.matchAll(SECRET_REF_EXTRACT_PATTERN)) {
    const refId = match[1];
    if (!refId) {
      continue;
    }
    const verdict = probe(refId, actorId);
    if (typeof verdict === 'boolean') {
      if (!verdict) {
        unauthorized.push(refId);
      }
      continue;
    }
    throw new Error(
      `SensitiveDataGuard: isAuthorizedRef returned a Promise for ref '${refId}'; the guard validates synchronously. Provide a synchronous ownership probe (e.g. an allowlist built from vault.list({ actorId })).`,
    );
  }
  return unauthorized;
}

function replaceUnauthorizedSecretRefs(value: string, unauthorizedRefIds: string[]): string {
  if (unauthorizedRefIds.length === 0) {
    return value;
  }
  const unauthorized = new Set(unauthorizedRefIds);
  return value.replace(SECRET_REF_EXTRACT_PATTERN, (fullMatch, refId: string) =>
    unauthorized.has(refId) ? REDACTED_SECRET_PLACEHOLDER : fullMatch,
  );
}

function preview(value: unknown): string {
  const text = redactSensitiveText(collapseWhitespace(String(value || '')).trim());
  return text.length <= 100 ? text : `${text.slice(0, 97)}...`;
}

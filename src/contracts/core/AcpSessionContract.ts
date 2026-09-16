/**
 * ACP (Agent Communication Protocol) session contracts and structured redaction.
 * Absorbed from the OpenClaw 2.0 acp-core pattern, adapted for Zavorth's provider-agnostic
 * and English-first runtime architecture.
 */

export type SessionInteractionMode =
  | 'interactive'
  | 'autonomous'
  | 'supervised'
  | 'read_only'
  | 'paired_companion';

export interface SessionLineageMeta {
  readonly rootSessionId: string;
  readonly parentSessionId?: string | null;
  readonly lineageDepth: number;
  readonly forkTurnIndex?: number | null;
  readonly branchReason?: string | null;
  readonly spawnedAt: string;
}

const SENSITIVE_KEY_PATTERNS = [
  /token/i,
  /secret/i,
  /password/i,
  /api[_-]?key/i,
  /credential/i,
  /authorization/i,
  /bearer/i,
  /private[_-]?key/i,
];

const BEARER_AUTH_PATTERN = /Bearer\s+([A-Za-z0-9\-._~+/]+=*)/gi;

/**
 * Redacts raw credentials from string values (e.g. Bearer eyJ... -> Bearer [REDACTED]).
 */
export function redactAuthString(value: string): string {
  if (!value) {
    return value;
  }
  return value.replace(BEARER_AUTH_PATTERN, 'Bearer [REDACTED]');
}

/**
 * Checks whether a property key matches known sensitive auth patterns.
 */
function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

/**
 * Recursively deep-redacts sensitive authorization headers, bearer tokens,
 * passwords, and credentials from objects before returning them to remote clients.
 */
export function redactStructuredAuth<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === 'string') {
    return redactAuthString(input) as unknown as T;
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactStructuredAuth(item)) as unknown as T;
  }

  if (typeof input === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        if (value === null || value === undefined) {
          copy[key] = value;
        } else if (typeof value === 'string') {
          copy[key] = '[REDACTED]';
        } else if (typeof value === 'object' && !Array.isArray(value)) {
          const nested: Record<string, unknown> = {};
          for (const [subKey, subVal] of Object.entries(value as Record<string, unknown>)) {
            nested[subKey] = typeof subVal === 'object' ? redactStructuredAuth(subVal) : '[REDACTED]';
          }
          copy[key] = nested;
        } else {
          copy[key] = '[REDACTED]';
        }
      } else {
        copy[key] = redactStructuredAuth(value);
      }
    }
    return copy as T;
  }

  return input;
}

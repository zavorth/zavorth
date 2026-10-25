/**
 * Shared secret redaction for surfaces that echo, store or persist text.
 *
 * Any surface that mirrors operator-provided text must redact secret material
 * first: several of these values are written to JSON receipts, queue state and
 * logs on disk, so an unredacted echo becomes a stored credential.
 *
 * The keyword patterns intentionally require a separator (`token=`, `api key:`)
 * or a secret-shaped value, so ordinary prose such as "token budget" or
 * "credential rotation" is never mangled.
 */

/** Redaction placeholder written in place of any detected secret. */
export const SECRET_REDACTED = '[SECRET_REDACTED]';

/**
 * Keywords that introduce a secret value. English and Portuguese forms plus
 * private-key/credential labels seen across scanners.
 */
const SECRET_KEYWORD =
  '(?:token|api[_ -]?key|secret|senha|password|chave|private[_ -]?key|credentials?)';

/** `keyword <separator> value`, e.g. `token=abc123`, `api key: "abc123"`. */
export const SECRET_ASSIGNED_VALUE_PATTERN: RegExp = new RegExp(
  `\\b${SECRET_KEYWORD}\\s*[:=]\\s*["']?([^\\s,;"']+)["']?`,
  'gi',
);

/** `keyword value`, e.g. `com token abc-def`. Value must look secret-shaped. */
export const SECRET_SPACED_VALUE_PATTERN: RegExp = new RegExp(
  `\\b${SECRET_KEYWORD}\\s+(["']?[A-Za-z0-9][A-Za-z0-9_]*(?:[-_][A-Za-z0-9_]+)+["']?)\\b`,
  'gi',
);

/**
 * Keyword-free value shapes: provider prefixes, auth headers and JWT-shaped
 * tokens. Thresholds are deliberately low; these run in redaction paths where
 * recall beats precision.
 */
export const SECRET_VALUE_SHAPE_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/-]+={0,2}/gi,
  /\b(?:sk-proj-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{8,})\b/g,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{8,})\b/g,
  /\b(?:hf_[A-Za-z0-9]{8,})\b/g,
  /\b(?:AIza[0-9A-Za-z_-]{8,})\b/g,
  /\b(?:xox[baprs]-[A-Za-z0-9-]{8,})\b/g,
  /\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g,
];

/** Full shared detection set: value shapes plus keyword-then-value forms. */
export const SECRET_PATTERNS: readonly RegExp[] = [
  ...SECRET_VALUE_SHAPE_PATTERNS,
  SECRET_ASSIGNED_VALUE_PATTERN,
  SECRET_SPACED_VALUE_PATTERN,
];

/**
 * Redact secret material in `value`, keeping the surrounding keyword when the
 * pattern captured one so the sentence still reads sensibly.
 *
 * Patterns are module-level and carry the global flag, so lastIndex is reset
 * before every use to keep repeated calls deterministic. The redaction token
 * is injectable because domain logs and receipts keep their own marker.
 */
export function redactSecrets(value: string, redactionToken: string = SECRET_REDACTED): string {
  let redacted = value;
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    redacted = redacted.replace(pattern, (...args: unknown[]) => {
      const match = String(args[0] ?? '');
      // With at least one capture group the callback receives
      // [match, group, offset, string]; without one it is [match, offset, string].
      const captured = args.length > 3 && typeof args[1] === 'string' ? args[1] : null;
      if (captured) return match.replace(captured, redactionToken);
      return redactionToken;
    });
  }
  return redacted;
}

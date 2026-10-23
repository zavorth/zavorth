import type { SensitiveDataFinding } from './SensitiveDataGuard.js';

/**
 * How a masked value is written back. A plain string replaces every match
 * with the same text; a function decides per match, so a surface can keep a
 * prefix hint without owning the secret formats.
 */
export type RedactionMarker = string | ((matched: string) => string);

function applyMarker(marker: RedactionMarker, matched: string): string {
  return typeof marker === 'function' ? marker(matched) : marker;
}

export const REDACTED_SECRET = '[redacted-secret]';

/**
 * Policy knobs a surface may adjust without owning the secret formats.
 */
export interface RedactionOptions {
  /**
   * Minimum length of the token BODY (the part after the prefix) that still
   * counts as a secret. The central default is the bar that separates a real
   * token from a word; a surface that also treats short, test-shaped strings
   * as secrets lowers it. It can only lower the central bar, never raise it.
   */
  readonly minTokenBodyLength?: number;
}

export interface SecretTokenFormat {
  readonly name: string;
  readonly kind: SensitiveDataFinding['kind'];
  readonly prefixes: readonly string[];
  readonly minLength: number;
  readonly alphabet: 'alphanumeric' | 'alphanumeric-dash' | 'alphanumeric-underscore' | 'token-segment' | 'base64url';
}

export interface SecretAssignmentKey {
  readonly name: string;
  readonly kind: 'secret-assignment';
  readonly keys: readonly string[];
  readonly minValueLength: number;
}

const TOKEN_FORMATS: readonly SecretTokenFormat[] = [
  {
    name: 'slack-token',
    kind: 'provider-token',
    prefixes: ['xoxb-', 'xoxp-', 'xoxr-', 'xoxs-', 'xoxe-', 'xapp-'],
    minLength: 12,
    alphabet: 'alphanumeric-dash',
  },
  {
    name: 'github-token',
    kind: 'provider-token',
    prefixes: ['ghp_', 'gho_', 'ghu_', 'github_pat_'],
    minLength: 12,
    alphabet: 'alphanumeric-underscore',
  },
  {
    name: 'huggingface-token',
    kind: 'provider-token',
    prefixes: ['hf_'],
    minLength: 12,
    alphabet: 'alphanumeric-underscore',
  },
  {
    name: 'gitlab-token',
    kind: 'provider-token',
    prefixes: ['glpat-'],
    minLength: 12,
    alphabet: 'alphanumeric-dash',
  },
  {
    name: 'openai-style-token',
    kind: 'provider-token',
    prefixes: ['sk-'],
    minLength: 12,
    alphabet: 'token-segment',
  },
  {
    name: 'google-api-key',
    kind: 'provider-token',
    prefixes: ['AIza'],
    minLength: 20,
    alphabet: 'alphanumeric-underscore',
  },
  {
    name: 'aws-access-key',
    kind: 'cloud-access-key',
    prefixes: ['AKIA', 'ASIA'],
    minLength: 16,
    alphabet: 'alphanumeric',
  },
  {
    name: 'jwt-token',
    kind: 'jwt-token',
    prefixes: ['eyJ'],
    minLength: 30,
    alphabet: 'base64url',
  },
];

const BEARER_MIN_LENGTH = 20;
const HEX_SECRET_MIN_LENGTH = 32;
const BASE64_SECRET_MIN_LENGTH = 40;
const CREDENTIAL_URL_SCHEME_DELIMITER = '://';

function isAlphanumeric(character: string): boolean {
  return (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
}

function isBase64Character(character: string): boolean {
  return isAlphanumeric(character) || character === '+' || character === '/';
}

function isHexCharacter(character: string): boolean {
  return (character >= '0' && character <= '9') || (character >= 'a' && character <= 'f') || (character >= 'A' && character <= 'F');
}

function isBase64UrlCharacter(character: string): boolean {
  return isAlphanumeric(character) || character === '-' || character === '_' || character === '.';
}

function isTokenSegmentCharacter(character: string): boolean {
  return isAlphanumeric(character) || character === '-' || character === '_';
}

function isWordBoundaryBefore(text: string, index: number): boolean {
  if (index <= 0) return true;
  const previous = text.charAt(index - 1);
  return !isAlphanumeric(previous) && previous !== '-' && previous !== '_';
}

function isAlphabetCharacter(character: string, alphabet: SecretTokenFormat['alphabet']): boolean {
  if (alphabet === 'alphanumeric') return isAlphanumeric(character);
  if (alphabet === 'alphanumeric-dash') return isAlphanumeric(character) || character === '-';
  if (alphabet === 'alphanumeric-underscore') return isAlphanumeric(character) || character === '_';
  if (alphabet === 'token-segment') return isTokenSegmentCharacter(character);
  return isBase64UrlCharacter(character);
}

const DISCORD_TOKEN_SEGMENT_LENGTHS: readonly [number, number, number] = [24, 6, 27];

function redactSegmentedTokens(text: string, marker: RedactionMarker): string {
  let result = text;
  let scanIndex = 0;
  while (scanIndex < result.length) {
    const [firstMin, secondMin, thirdMin] = DISCORD_TOKEN_SEGMENT_LENGTHS;
    if (!isTokenSegmentCharacter(result.charAt(scanIndex)) || !isWordBoundaryBefore(result, scanIndex)) {
      scanIndex += 1;
      continue;
    }
    let firstEnd = scanIndex + 1;
    while (firstEnd < result.length && isTokenSegmentCharacter(result.charAt(firstEnd))) {
      firstEnd += 1;
    }
    if (firstEnd - scanIndex < firstMin || result.charAt(firstEnd) !== '.') {
      scanIndex = firstEnd;
      continue;
    }
    let secondEnd = firstEnd + 1;
    while (secondEnd < result.length && isTokenSegmentCharacter(result.charAt(secondEnd))) {
      secondEnd += 1;
    }
    if (secondEnd - firstEnd - 1 < secondMin || result.charAt(secondEnd) !== '.') {
      scanIndex = secondEnd;
      continue;
    }
    let thirdEnd = secondEnd + 1;
    while (thirdEnd < result.length && isTokenSegmentCharacter(result.charAt(thirdEnd))) {
      thirdEnd += 1;
    }
    if (thirdEnd - secondEnd - 1 < thirdMin) {
      scanIndex = thirdEnd;
      continue;
    }
    const segmentedReplacement = applyMarker(marker, result.slice(scanIndex, thirdEnd));
    result = result.slice(0, scanIndex) + segmentedReplacement + result.slice(thirdEnd);
    scanIndex += segmentedReplacement.length;
  }
  return result;
}

function redactTokenFormats(text: string, marker: RedactionMarker, minTokenBodyLength?: number): string {
  let result = text;
  for (const format of TOKEN_FORMATS) {
    for (const prefix of format.prefixes) {
      // A surface may lower the bar for this format, never raise it.
      const threshold = minTokenBodyLength === undefined
        ? format.minLength
        : Math.min(format.minLength, prefix.length + minTokenBodyLength);
      let searchFrom = 0;
      for (;;) {
        const prefixIndex = result.indexOf(prefix, searchFrom);
        if (prefixIndex < 0) break;
        if (!isWordBoundaryBefore(result, prefixIndex)) {
          searchFrom = prefixIndex + prefix.length;
          continue;
        }
        let tokenEnd = prefixIndex + prefix.length;
        while (tokenEnd < result.length && isAlphabetCharacter(result.charAt(tokenEnd), format.alphabet)) {
          tokenEnd += 1;
        }
        const tokenLength = tokenEnd - prefixIndex;
        if (tokenLength >= threshold) {
          const tokenReplacement = applyMarker(marker, result.slice(prefixIndex, tokenEnd));
          result = result.slice(0, prefixIndex) + tokenReplacement + result.slice(tokenEnd);
          searchFrom = prefixIndex + tokenReplacement.length;
        } else {
          searchFrom = tokenEnd;
        }
      }
    }
  }
  return result;
}

function redactBase64Blobs(text: string, marker: RedactionMarker): string {
  let result = text;
  let scanIndex = 0;
  while (scanIndex < result.length) {
    const character = result.charAt(scanIndex);
    if (!isBase64Character(character) || !isWordBoundaryBefore(result, scanIndex)) {
      scanIndex += 1;
      continue;
    }
    let runEnd = scanIndex + 1;
    while (runEnd < result.length && isBase64Character(result.charAt(runEnd))) {
      runEnd += 1;
    }
    while (runEnd < result.length && result.charAt(runEnd) === '=') {
      runEnd += 1;
    }
    const runLength = runEnd - scanIndex;
    if (runLength >= BASE64_SECRET_MIN_LENGTH) {
      const replacement = applyMarker(marker, result.slice(scanIndex, runEnd));
      result = result.slice(0, scanIndex) + replacement + result.slice(runEnd);
      scanIndex += replacement.length;
    } else {
      scanIndex = runEnd;
    }
  }
  return result;
}

function redactHexSecrets(text: string, marker: RedactionMarker): string {
  let result = text;
  let scanIndex = 0;
  while (scanIndex < result.length) {
    const character = result.charAt(scanIndex);
    if (!isHexCharacter(character) || !isWordBoundaryBefore(result, scanIndex)) {
      scanIndex += 1;
      continue;
    }
    let runEnd = scanIndex + 1;
    while (runEnd < result.length && isHexCharacter(result.charAt(runEnd))) {
      runEnd += 1;
    }
    const runLength = runEnd - scanIndex;
    if (runLength >= HEX_SECRET_MIN_LENGTH) {
      const replacement = applyMarker(marker, result.slice(scanIndex, runEnd));
      result = result.slice(0, scanIndex) + replacement + result.slice(runEnd);
      scanIndex += replacement.length;
    } else {
      scanIndex = runEnd;
    }
  }
  return result;
}

function redactBearerTokens(text: string, marker: RedactionMarker): string {
  let result = text;
  let searchFrom = 0;
  for (;;) {
    const bearerIndex = result.toLowerCase().indexOf('bearer', searchFrom);
    if (bearerIndex < 0) break;
    const afterBearer = bearerIndex + 'bearer'.length;
    let whitespaceEnd = afterBearer;
    while (whitespaceEnd < result.length && (result.charAt(whitespaceEnd) === ' ' || result.charAt(whitespaceEnd) === '\t')) {
      whitespaceEnd += 1;
    }
    let tokenEnd = whitespaceEnd;
    while (tokenEnd < result.length && isBase64UrlCharacter(result.charAt(tokenEnd))) {
      tokenEnd += 1;
    }
    const tokenLength = tokenEnd - whitespaceEnd;
    if (tokenLength >= BEARER_MIN_LENGTH) {
      const bearerReplacement = applyMarker(marker, result.slice(whitespaceEnd, tokenEnd));
      result = result.slice(0, whitespaceEnd) + bearerReplacement + result.slice(tokenEnd);
      searchFrom = whitespaceEnd + bearerReplacement.length;
    } else {
      searchFrom = whitespaceEnd;
    }
  }
  return result;
}

function normalizeAssignmentKey(key: string): string {
  let normalized = '';
  for (const character of key.toLowerCase()) {
    const isAllowed = (character >= 'a' && character <= 'z') || (character >= '0' && character <= '9');
    if (isAllowed) normalized += character;
  }
  return normalized;
}

function isSensitiveAssignmentKey(key: string): boolean {
  const normalized = normalizeAssignmentKey(key);
  if (normalized.length === 0) return false;
  const keySegments = [
    'api_key',
    'access_token',
    'auth_token',
    'client_secret',
    'credential',
    'password',
    'passcode',
    'senha',
    'clave',
    'private_key',
    'refresh_token',
    'secret',
    'token',
    'cookie',
  ];
  return keySegments.some((segment) => normalized.endsWith(segment) || normalized === segment || normalized.endsWith(segment.replace('_', '')));
}

function redactAssignments(text: string, marker: RedactionMarker): string {
  let result = text;
  let scanIndex = 0;
  while (scanIndex < result.length) {
    const separatorIndex = result.indexOf('=', scanIndex);
    let colonIndex = result.indexOf(':', scanIndex);
    if (colonIndex >= 0 && separatorIndex >= 0) colonIndex = Math.min(colonIndex, separatorIndex);
    const at = separatorIndex < 0 ? colonIndex : separatorIndex;
    if (at < 0) break;

    let keyStart = at;
    while (keyStart > 0) {
      const previous = result.charAt(keyStart - 1);
      const isKeyCharacter = (previous >= 'a' && previous <= 'z') || (previous >= 'A' && previous <= 'Z') || (previous >= '0' && previous <= '9') || previous === '_' || previous === '-' || previous === '.';
      if (!isKeyCharacter) break;
      keyStart -= 1;
    }
    const keyName = result.slice(keyStart, at);
    if (!isSensitiveAssignmentKey(keyName)) {
      scanIndex = at + 1;
      continue;
    }

    let valueStart = at + 1;
    while (valueStart < result.length && (result.charAt(valueStart) === ' ' || result.charAt(valueStart) === '\t')) {
      valueStart += 1;
    }
    const quote = result.charAt(valueStart);
    const isQuoted = quote === '"' || quote === "'";
    if (isQuoted) valueStart += 1;
    let valueEnd = valueStart;
    while (valueEnd < result.length) {
      const character = result.charAt(valueEnd);
      if (isQuoted) {
        if (character === quote) break;
      } else if (character === ',' || character === ';' || character === '"' || character === "'" || character === ' ' || character === '\t' || character === '\n' || character === '\r') {
        break;
      }
      valueEnd += 1;
    }
    const valueLength = valueEnd - valueStart;
    const minLength = keyName.toLowerCase().includes('pass') ? 6 : 8;
    if (valueLength >= minLength) {
      const assignmentEnd = isQuoted && valueEnd < result.length ? valueEnd + 1 : valueEnd;
      const valueReplacement = applyMarker(marker, result.slice(valueStart, valueEnd));
      // The separator and the quotes are kept: a consumer that unmasks the
      // value later (the credential vault) must find the original shape.
      const separator = result.slice(at, valueStart - (isQuoted ? 1 : 0));
      const quotePair = isQuoted ? quote : '';
      result = result.slice(0, keyStart) + `${keyName}${separator}${quotePair}${valueReplacement}${quotePair}` + result.slice(assignmentEnd);
      scanIndex = keyStart + keyName.length + valueReplacement.length + 1;
    } else {
      scanIndex = valueEnd;
    }
  }
  return result;
}

function redactPrivateKeyBlocks(text: string, marker: RedactionMarker): string {
  const BEGIN_MARKER = '-----BEGIN';
  const END_MARKER = '-----END';
  const PRIVATE_KEY_SUFFIX = 'PRIVATE KEY-----';
  let result = text;
  let searchFrom = 0;
  for (;;) {
    const beginIndex = result.indexOf(BEGIN_MARKER, searchFrom);
    if (beginIndex < 0) break;
    const beginKeyIndex = result.indexOf(PRIVATE_KEY_SUFFIX, beginIndex);
    if (beginKeyIndex < 0) break;
    const endMarkerIndex = result.indexOf(END_MARKER, beginKeyIndex);
    if (endMarkerIndex < 0) break;
    const endKeyIndex = result.indexOf(PRIVATE_KEY_SUFFIX, endMarkerIndex);
    if (endKeyIndex < 0) break;
    const blockEnd = endKeyIndex + PRIVATE_KEY_SUFFIX.length;
    const matched = result.slice(beginIndex, blockEnd);
    const replacement = applyMarker(marker, matched);
    result = result.slice(0, beginIndex) + replacement + result.slice(blockEnd);
    searchFrom = beginIndex + replacement.length;
  }
  return result;
}

function redactCredentialUrls(text: string, marker: RedactionMarker): string {
  let result = text;
  let searchFrom = 0;
  for (;;) {
    const schemeIndex = result.indexOf(CREDENTIAL_URL_SCHEME_DELIMITER, searchFrom);
    if (schemeIndex < 0) break;
    const afterScheme = schemeIndex + CREDENTIAL_URL_SCHEME_DELIMITER.length;
    const colonIndex = result.indexOf(':', afterScheme);
    if (colonIndex < 0 || colonIndex > afterScheme + 256) {
      searchFrom = afterScheme;
      continue;
    }
    const atIndex = result.indexOf('@', colonIndex);
    if (atIndex < 0 || atIndex > colonIndex + 512) {
      searchFrom = afterScheme;
      continue;
    }
    const hostStart = atIndex + 1;
    let hostEnd = hostStart;
    while (hostEnd < result.length && result.charAt(hostEnd) !== '/' && result.charAt(hostEnd) !== ' ' && result.charAt(hostEnd) !== '\t' && result.charAt(hostEnd) !== '\n') {
      hostEnd += 1;
    }
    const credentialReplacement = applyMarker(marker, result.slice(afterScheme, hostStart));
    result = result.slice(0, afterScheme) + credentialReplacement + result.slice(hostStart);
    searchFrom = afterScheme + credentialReplacement.length;
  }
  return result;
}

export function redactSecretText(
  text: string,
  marker: RedactionMarker = REDACTED_SECRET,
  options: RedactionOptions = {},
): string {
  let result = String(text || '');
  result = redactPrivateKeyBlocks(result, marker);
  result = redactTokenFormats(result, marker, options.minTokenBodyLength);
  result = redactSegmentedTokens(result, marker);
  result = redactBearerTokens(result, marker);
  result = redactHexSecrets(result, marker);
  result = redactBase64Blobs(result, marker);
  result = redactAssignments(result, marker);
  result = redactCredentialUrls(result, marker);
  return result;
}

/**
 * Whether a text holds something that must not travel further.
 *
 * The detector is deliberately more sensitive than the redactor: a value that
 * is too short to be redacted can still be a secret, and a detector that
 * misses one is a leak. It therefore also reports an assignment whose key
 * names a credential, even when the value is too short to be masked.
 */
export function looksLikeSecret(text: string, options: RedactionOptions = {}): boolean {
  const original = String(text || '');
  if (!original) return false;
  if (redactSecretText(original, PROBE_MARKER, options) !== original) {
    return true;
  }
  return mentionsSensitiveAssignmentKey(original);
}

/** Marker used to probe a text without changing its shape. */
const PROBE_MARKER = '\u0000';

const ASSIGNMENT_KEYWORD_PATTERN = /([A-Za-z_][A-Za-z0-9_.-]*)\s*[:=]\s*["']?[^\s"']*/g;

function mentionsSensitiveAssignmentKey(text: string): boolean {
  for (const match of text.matchAll(ASSIGNMENT_KEYWORD_PATTERN)) {
    const key = match[1];
    if (key && isSensitiveAssignmentKey(key)) {
      return true;
    }
  }
  return false;
}

export function detectSecretKinds(text: string): SensitiveDataFinding['kind'][] {
  const original = String(text || '');
  const kinds: SensitiveDataFinding['kind'][] = [];
  const recordKindWhenChanged = (
    step: (input: string, marker: RedactionMarker) => string,
    kind: SensitiveDataFinding['kind'],
  ): void => {
    if (step(original, REDACTED_SECRET) !== original) {
      kinds.push(kind);
    }
  };
  recordKindWhenChanged(redactPrivateKeyBlocks, 'private-key');
  recordKindWhenChanged(redactTokenFormats, 'provider-token');
  recordKindWhenChanged(redactSegmentedTokens, 'provider-token');
  recordKindWhenChanged(redactBearerTokens, 'bearer-token');
  recordKindWhenChanged(redactAssignments, 'secret-assignment');
  recordKindWhenChanged(redactCredentialUrls, 'credential-url');
  return kinds;
}

export function redactSecretValue(value: unknown): string {
  return redactSecretText(String(value || ''));
}

/**
 * The marker shape the product writes back: `[redacted-secret]` (canonical),
 * `[redacted <kind>]` (per-surface) and the upper-case kind markers of the PII
 * and transaction families (`[REDACTED_EMAIL]`, `[REDACTED_PATH]`).
 */
const REDACTION_MARKER_SOURCE = '\\[redacted(?:[\\s_-]+[a-z0-9]+){0,3}\\]';
const LEADING_REDACTION_MARKER = new RegExp(`^${REDACTION_MARKER_SOURCE}`, 'i');
const TRAILING_ASSIGNMENT_MARKER = new RegExp(`=\\s*${REDACTION_MARKER_SOURCE}$`, 'i');

/**
 * Reports whether a value already carries a redaction marker instead of
 * content, so a caller can skip re-masking it.
 *
 * Accepts every marker the product writes: the canonical
 * `REDACTED_SECRET` (`[redacted-secret]`), the per-surface
 * `[redacted <kind>]` form, and the upper-case kind markers of the PII and
 * transaction families. The upper-case secret marker the older surfaces used
 * to emit is still accepted, so text persisted before the marker unification
 * keeps reading as redacted. Matching is case-insensitive and anchored to the
 * value position — text that merely mentions a marker in a sentence is not
 * redacted text.
 */
export function isRedactedText(value: string): boolean {
  const normalized = String(value || '').trim();
  if (!normalized) return false;
  return LEADING_REDACTION_MARKER.test(normalized) || TRAILING_ASSIGNMENT_MARKER.test(normalized);
}

import type { SensitiveDataFinding } from './SensitiveDataGuard.js';

export const REDACTED_SECRET = '[redacted-secret]';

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
    minLength: 20,
    alphabet: 'alphanumeric-dash',
  },
  {
    name: 'github-token',
    kind: 'provider-token',
    prefixes: ['ghp_', 'gho_', 'ghu_', 'github_pat_'],
    minLength: 20,
    alphabet: 'alphanumeric-underscore',
  },
  {
    name: 'huggingface-token',
    kind: 'provider-token',
    prefixes: ['hf_'],
    minLength: 20,
    alphabet: 'alphanumeric-underscore',
  },
  {
    name: 'gitlab-token',
    kind: 'provider-token',
    prefixes: ['glpat-'],
    minLength: 20,
    alphabet: 'alphanumeric-dash',
  },
  {
    name: 'openai-style-token',
    kind: 'provider-token',
    prefixes: ['sk-'],
    minLength: 20,
    alphabet: 'token-segment',
  },
  {
    name: 'google-api-key',
    kind: 'provider-token',
    prefixes: ['AIza'],
    minLength: 30,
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
const CREDENTIAL_URL_SCHEME_DELIMITER = '://';

function isAlphanumeric(character: string): boolean {
  return (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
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

function redactSegmentedTokens(text: string): string {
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
    result = result.slice(0, scanIndex) + REDACTED_SECRET + result.slice(thirdEnd);
    scanIndex += REDACTED_SECRET.length;
  }
  return result;
}

function redactTokenFormats(text: string): string {
  let result = text;
  for (const format of TOKEN_FORMATS) {
    for (const prefix of format.prefixes) {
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
        if (tokenLength >= format.minLength) {
          result = result.slice(0, prefixIndex) + REDACTED_SECRET + result.slice(tokenEnd);
          searchFrom = prefixIndex + REDACTED_SECRET.length;
        } else {
          searchFrom = tokenEnd;
        }
      }
    }
  }
  return result;
}

function redactHexSecrets(text: string): string {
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
      result = result.slice(0, scanIndex) + REDACTED_SECRET + result.slice(runEnd);
      scanIndex += REDACTED_SECRET.length;
    } else {
      scanIndex = runEnd;
    }
  }
  return result;
}

function redactBearerTokens(text: string): string {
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
      result = result.slice(0, whitespaceEnd) + REDACTED_SECRET + result.slice(tokenEnd);
      searchFrom = whitespaceEnd + REDACTED_SECRET.length;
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
    'bot',
  ];
  return keySegments.some((segment) => normalized.endsWith(segment) || normalized === segment || normalized.endsWith(segment.replace('_', '')));
}

function redactAssignments(text: string): string {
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
      result = result.slice(0, keyStart) + `${keyName}=${REDACTED_SECRET}` + result.slice(assignmentEnd);
      scanIndex = keyStart + keyName.length + REDACTED_SECRET.length + 1;
    } else {
      scanIndex = valueEnd;
    }
  }
  return result;
}

function redactPrivateKeyBlocks(text: string): string {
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
    result = result.slice(0, beginIndex) + REDACTED_SECRET + result.slice(blockEnd);
    searchFrom = beginIndex + REDACTED_SECRET.length;
  }
  return result;
}

function redactCredentialUrls(text: string): string {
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
    result = result.slice(0, afterScheme) + REDACTED_SECRET + result.slice(hostStart);
    searchFrom = afterScheme + REDACTED_SECRET.length;
  }
  return result;
}

export function redactSecretText(text: string): string {
  let result = String(text || '');
  result = redactPrivateKeyBlocks(result);
  result = redactTokenFormats(result);
  result = redactSegmentedTokens(result);
  result = redactBearerTokens(result);
  result = redactHexSecrets(result);
  result = redactAssignments(result);
  result = redactCredentialUrls(result);
  return result;
}

export function detectSecretKinds(text: string): SensitiveDataFinding['kind'][] {
  const original = String(text || '');
  const kinds: SensitiveDataFinding['kind'][] = [];
  const recordKindWhenChanged = (step: (input: string) => string, kind: SensitiveDataFinding['kind']): void => {
    if (step(original) !== original) {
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

export function isRedactedText(value: string): boolean {
  const normalized = String(value || '').trim();
  return normalized === REDACTED_SECRET || normalized.startsWith(`${REDACTED_SECRET}`) || normalized.endsWith(`=${REDACTED_SECRET}`);
}

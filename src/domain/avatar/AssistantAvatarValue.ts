/**
 * AssistantAvatarValue — the single, shared contract for the assistant avatar.
 *
 * ADR-054 defines one compact string with three prefixes:
 *
 * | Prefix   | Meaning                            | Example              |
 * |----------|------------------------------------|----------------------|
 * | `emoji:` | One emoji plus a deterministic look | `emoji:🦊`           |
 * | `preset:`| A bundled, designed preset id        | `preset:aurora`      |
 * | `image:` | A locally stored artifact id         | `image:avatar-01HXYZ`|
 *
 * The value is deliberately compact: it is written verbatim to the `Avatar`
 * field of `IDENTITY.md` and read back by `PersonaContract.avatar`, so it must
 * never carry a filesystem path, a remote URL, a `data:` payload, a credential
 * or a newline.
 *
 * This module is the only place where those rules live. The onboarding schema,
 * the persona persistence service, the HTTP surface and the `avatar_set` agent
 * tool all share it, so a value accepted in one surface is accepted in all of
 * them and rejected in exactly the same way everywhere.
 */

import { containsOnboardingCredentialMaterial } from '../onboarding/contracts/OnboardingCredentialPolicy.js';

export type AssistantAvatarKind = 'emoji' | 'preset' | 'image';

/**
 * The compact avatar string. It stays a plain `string` on purpose: the value
 * is persisted as Markdown text and travels through JSON answers, so a
 * structural wrapper would add a migration without adding meaning.
 */
export type AssistantAvatarValue = string;

export type AssistantAvatarDescriptor = {
  readonly kind: AssistantAvatarKind;
  readonly payload: string;
};

export const ASSISTANT_AVATAR_EMOJI_MAX_LENGTH = 32;
export const ASSISTANT_AVATAR_PRESET_MAX_LENGTH = 64;
export const ASSISTANT_AVATAR_IMAGE_MAX_LENGTH = 160;

export const ASSISTANT_AVATAR_FORMAT_HINT =
  'Accepted formats: emoji:<1-32 characters>, preset:<lowercase preset id>, ' +
  'image:<local artifact id>. Remote URLs, data: URLs, file paths, credentials and newlines are rejected.';

const EMOJI_PATTERN = /^emoji:([^\r\n]{1,32})$/;
const PRESET_PATTERN = /^preset:([a-z0-9][a-z0-9-]{0,63})$/;
const IMAGE_PATTERN = /^image:([A-Za-z0-9][A-Za-z0-9._:-]{0,159})$/;

/** Control characters, including newlines, can never appear in an avatar. */
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001F\u007F]/;

/** `../` or `..\` path segments, in any position. */
const PATH_TRAVERSAL_PATTERN = /(?:^|[\\/])\.\.(?:[\\/]|$)/;

/** Secret-shaped identifiers that must never reach a persona file. */
const SECRET_IDENTIFIER_PATTERN =
  /\b[A-Z0-9_]*(?:API[_-]?KEY|SECRET[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|PRIVATE[_-]?KEY|CREDENTIALS?)[A-Z0-9_]*\b/i;

/**
 * Raised when an avatar value does not satisfy the contract. Callers that own
 * an HTTP surface translate it into a 400; the agent tool turns it into a
 * plain-language "nothing changed" receipt.
 */
export class AssistantAvatarValidationError extends Error {
  constructor(message: string = 'Unsupported avatar selection.') {
    super(message);
    this.name = 'AssistantAvatarValidationError';
  }
}

/** Trims surrounding whitespace; the payload itself is never rewritten. */
export function normalizeAssistantAvatarValue(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

/**
 * Describes an avatar value, or returns `null` when the value is not a legal
 * assistant avatar. This is the single gate every caller goes through.
 */
export function describeAssistantAvatar(
  value: unknown,
): AssistantAvatarDescriptor | null {
  const normalized = normalizeAssistantAvatarValue(value);
  if (!normalized) {
    return null;
  }
  if (CONTROL_CHARACTER_PATTERN.test(normalized)) {
    return null;
  }
  if (containsOnboardingCredentialMaterial(normalized)) {
    return null;
  }
  if (SECRET_IDENTIFIER_PATTERN.test(normalized)) {
    return null;
  }

  const emoji = EMOJI_PATTERN.exec(normalized);
  if (emoji) {
    const payload = emoji[1] ?? '';
    if (containsRemoteOrDataReference(payload)) {
      return null;
    }
    if (PATH_TRAVERSAL_PATTERN.test(payload)) {
      return null;
    }
    return { kind: 'emoji', payload };
  }

  const preset = PRESET_PATTERN.exec(normalized);
  if (preset) {
    return { kind: 'preset', payload: preset[1] ?? '' };
  }

  const image = IMAGE_PATTERN.exec(normalized);
  if (image) {
    const payload = image[1] ?? '';
    if (containsRemoteOrDataReference(payload)) {
      return null;
    }
    return { kind: 'image', payload };
  }

  return null;
}

/**
 * Predicate usable directly as a zod refinement, e.g.
 * `z.string().refine(isAssistantAvatarValue, 'Unsupported avatar selection.')`.
 */
export function isAssistantAvatarValue(value: unknown): value is AssistantAvatarValue {
  return describeAssistantAvatar(value) !== null;
}

/**
 * Parses an avatar value into its normalized, persisted form, or `null` when
 * the value is not a legal assistant avatar.
 */
export function parseAssistantAvatarValue(value: unknown): AssistantAvatarValue | null {
  const normalized = normalizeAssistantAvatarValue(value);
  if (!normalized) {
    return null;
  }
  return isAssistantAvatarValue(normalized) ? normalized : null;
}

/**
 * Parses an avatar value or throws {@link AssistantAvatarValidationError}.
 * Use this on write paths so a rejected value never reaches the persona file.
 */
export function assertAssistantAvatarValue(value: unknown): AssistantAvatarValue {
  const parsed = parseAssistantAvatarValue(value);
  if (!parsed) {
    throw new AssistantAvatarValidationError(
      `Unsupported avatar selection. ${ASSISTANT_AVATAR_FORMAT_HINT}`,
    );
  }
  return parsed;
}

/**
 * True when the value names a remote or inline resource instead of a local
 * artifact. A URL can never be an avatar: it breaks offline, leaks the user's
 * traffic and has no guaranteed lifetime.
 */
function containsRemoteOrDataReference(payload: string): boolean {
  const normalized = payload.trim().toLowerCase();
  if (normalized.includes('://')) {
    return true;
  }
  if (
    normalized.startsWith('data:') ||
    normalized.startsWith('file:') ||
    normalized.startsWith('javascript:')
  ) {
    return true;
  }
  return false;
}

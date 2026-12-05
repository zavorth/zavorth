/*
 * The compact avatar value.
 *
 * One string, three kinds, one source of truth:
 *
 *   emoji:<char>        one emoji on a deterministic background
 *   preset:<id>         one of the bundled Zavorth designs
 *   image:<artifactId>  a locally stored artifact
 *
 * The renderer never guesses. A value it cannot read — an unknown preset, a
 * malformed string, a deleted artifact — falls back to the assistant's
 * initials instead of rendering something broken.
 */

/** The kinds of avatar the renderer knows. */
export type AssistantAvatarKind = 'emoji' | 'preset' | 'image' | 'initials';

/** A value the renderer understood. */
export interface ParsedAssistantAvatar {
  readonly kind: Exclude<AssistantAvatarKind, 'initials'>;
  /** The emoji character, the preset identifier, or the artifact identifier. */
  readonly payload: string;
}

/** The prefixes the onboarding contract accepts. */
export const ASSISTANT_AVATAR_PREFIXES = ['emoji', 'preset', 'image'] as const;

/** Longest payload the onboarding contract accepts. */
const MAX_PAYLOAD_LENGTH = 160;

/**
 * Characters that never belong in an avatar payload.
 *
 * The payload is rendered as text or as an attribute, never as markup. This
 * is the belt to React's braces: a value that arrived from somewhere else
 * cannot smuggle a tag into the document.
 */
const UNSAFE_PAYLOAD = /[<>"'`&\u0000-\u001F\u007F]/;

/**
 * Reads a compact avatar value.
 *
 * Returns `null` when the value is empty, malformed, or of a kind this
 * version does not know.
 */
export function parseAssistantAvatarValue(
  value: string | null | undefined,
): ParsedAssistantAvatar | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const separator = trimmed.indexOf(':');
  if (separator <= 0) return null;

  const prefix = trimmed.slice(0, separator);
  const payload = trimmed.slice(separator + 1);
  if (!payload || payload.length > MAX_PAYLOAD_LENGTH) return null;
  if (UNSAFE_PAYLOAD.test(payload)) return null;

  if (prefix === 'emoji') return { kind: 'emoji', payload };
  if (prefix === 'preset') return { kind: 'preset', payload };
  if (prefix === 'image') return { kind: 'image', payload };
  return null;
}

/**
 * The initials of a name.
 *
 * One word gives one letter; several words give the first and the last. The
 * fallback is what an operator sees when nothing else was chosen, so it has
 * to read as a name rather than as a placeholder.
 */
export function assistantAvatarInitials(name: string | null | undefined): string {
  if (typeof name !== 'string') return '';
  const words = name.trim().split(/\s+/u).filter((word) => word.length > 0);
  if (words.length === 0) return '';

  const firstWord = words[0] ?? '';
  const first = [...firstWord][0] ?? '';
  if (words.length === 1) return first.toUpperCase();

  const lastWord = words[words.length - 1] ?? '';
  const last = [...lastWord][0] ?? '';
  return `${first}${last}`.toUpperCase();
}

/**
 * A stable bucket for a string.
 *
 * The same emoji always lands on the same background and the same name
 * always lands on the same plate, on every machine and in every theme.
 */
export function avatarToneIndex(seed: string, buckets: number): number {
  if (buckets <= 0) return 0;
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % buckets;
}

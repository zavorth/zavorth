/**
 * Composer URL token: validation and cursor-aware insertion.
 *
 * The composer carries a URL as the same `@url:<address>` reference the
 * transcript already understands, so no parallel attachment system is needed.
 * Keeping the insertion math pure lets the dialog and tests agree on caret
 * placement while the textarea stays the single owner of the text.
 */

const HTTP_URL_PATTERN = /^https?:\/\/\S+$/i;

export function normalizeComposerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  return HTTP_URL_PATTERN.test(trimmed) ? trimmed : null;
}

export function formatComposerUrlToken(url: string): string {
  return `@url:${url}`;
}

export interface ComposerInsertionInput {
  readonly value: string;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
}

export interface ComposerInsertion {
  readonly value: string;
  readonly caret: number;
}

/**
 * Insert `token` where the selection sits, replacing any selected slice. A
 * missing selection means "append at the end"; out-of-range values are
 * clamped so a stale textarea state can never duplicate or drop text.
 */
export function insertComposerToken(
  input: ComposerInsertionInput,
  token: string,
): ComposerInsertion {
  const length = input.value.length;
  const rawStart = input.selectionStart ?? length;
  const rawEnd = input.selectionEnd ?? rawStart;
  const start = Math.min(Math.max(0, rawStart), length);
  const end = Math.min(Math.max(start, rawEnd), length);
  return {
    value: `${input.value.slice(0, start)}${token}${input.value.slice(end)}`,
    caret: start + token.length,
  };
}

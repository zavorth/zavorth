/**
 * Stub for caseInsensitiveReplace — development only.
 * The real implementation lives in src/i18n/caseInsensitiveReplace.ts
 */

export function replaceAllCaseInsensitive(
  input: string,
  search: string,
  replacement: string,
): string {
  if (!search) return input;
  const lowerInput = input.toLowerCase();
  const lowerSearch = search.toLowerCase();
  const parts: string[] = [];
  let lastEnd = 0;
  let idx = lowerInput.indexOf(lowerSearch);
  while (idx !== -1) {
    parts.push(input.slice(lastEnd, idx));
    parts.push(replacement);
    lastEnd = idx + search.length;
    idx = lowerInput.indexOf(lowerSearch, lastEnd);
  }
  parts.push(input.slice(lastEnd));
  return parts.join('');
}

export function collapseWhitespace(input: string, separator = ' '): string {
  return input.split(/\s+/).join(separator);
}

export function collapseWhitespaceUnicode(input: string, separator = ' '): string {
  return input.split(/\s+/u).join(separator);
}
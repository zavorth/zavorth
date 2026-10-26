/**
 * Progressive tool call parser — reads whatever a partially arrived tool-call
 * argument JSON already contains.
 *
 * Providers stream tool calls as string fragments (OpenAI, Gemini, Anthropic,
 * Codex, Bedrock all deliver them). This module never throws and never waits
 * for the payload to be valid: it scans the accumulated buffer and returns
 * the complete-so-far value of each top-level string field, so a surface can
 * start painting while the model is still writing.
 */

export type PartialStringField = {
  readonly value: string;
  /** True when the closing quote was seen, so the value is final. */
  readonly closed: boolean;
};

const ESCAPE_MAP: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

function skipWhitespace(text: string, from: number): number {
  let index = from;
  while (index < text.length && /\s/.test(text[index] as string)) index += 1;
  return index;
}

/** Finds the value start of a top-level key, or -1 when absent or nested. */
function findTopLevelValueStart(text: string, field: string): number {
  const keyNeedle = `"${field}"`;
  let index = 0;
  let depth = 0;
  let inString = false;
  let escaped = false;

  while (index < text.length) {
    const char = text[index] as string;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      index += 1;
      continue;
    }

    if (char === '"') {
      const keyEnd = index + keyNeedle.length;
      if (depth === 1 && text.slice(index, keyEnd) === keyNeedle) {
        const colon = skipWhitespace(text, keyEnd);
        if (text[colon] === ':') {
          const valueStart = skipWhitespace(text, colon + 1);
          const next = text[valueStart];
          // Only string values are readable progressively.
          if (next === '"') return valueStart;
          return -1;
        }
      }
      inString = true;
      index += 1;
      continue;
    }

    if (char === '{' || char === '[') depth += 1;
    if (char === '}' || char === ']') depth = Math.max(0, depth - 1);
    index += 1;
  }

  return -1;
}

/** Reads the string value starting at the opening quote index. */
function readStringValue(text: string, openingQuoteIndex: number): PartialStringField {
  let index = openingQuoteIndex + 1;
  let value = '';
  while (index < text.length) {
    const char = text[index] as string;
    if (char === '\\') {
      const next = text[index + 1];
      if (next === undefined) return { value, closed: false };
      if (next === 'u') {
        const hex = text.slice(index + 2, index + 6);
        if (hex.length < 4) return { value, closed: false };
        value += String.fromCharCode(Number.parseInt(hex, 16));
        index += 6;
        continue;
      }
      value += ESCAPE_MAP[next] ?? next;
      index += 2;
      continue;
    }
    if (char === '"') {
      return { value, closed: true };
    }
    value += char;
    index += 1;
  }
  return { value, closed: false };
}

/**
 * Extracts the complete-so-far value of a top-level string field from a
 * partially arrived tool-call argument JSON. Returns null when the field has
 * not started, or is not a string.
 */
export function extractPartialStringField(
  accumulatedArguments: string,
  field: string,
): PartialStringField | null {
  if (!accumulatedArguments || !field) return null;
  const valueStart = findTopLevelValueStart(accumulatedArguments, field);
  if (valueStart === -1) return null;
  return readStringValue(accumulatedArguments, valueStart);
}

/**
 * Splits a partially arrived widget markup into its streaming channels.
 * Mirrors the closed-payload decomposition, but tolerates a cut anywhere:
 * an unterminated `<style>` yields the CSS read so far, and an unterminated
 * script yields the statements read so far.
 */
export function decomposePartialWidgetMarkup(markup: string): {
  css: string;
  html: string;
  jsExpressions: string;
} {
  if (!markup) return { css: '', html: '', jsExpressions: '' };

  let css = '';
  let html = markup;
  const styleOpen = markup.search(/<style[^>]*>/i);
  const styleClose = markup.search(/<\/style>/i);
  if (styleOpen !== -1) {
    const contentStart = markup.indexOf('>', styleOpen) + 1;
    if (styleClose !== -1) {
      css = markup.slice(contentStart, styleClose).trim();
      html = `${markup.slice(0, styleOpen)}${markup.slice(styleClose + '</style>'.length)}`;
    } else {
      css = markup.slice(contentStart).trim();
      html = markup.slice(0, styleOpen);
    }
  }

  let jsExpressions = '';
  const scriptOpen = html.search(/<script[^>]*>/i);
  if (scriptOpen !== -1) {
    const codeStart = html.indexOf('>', scriptOpen) + 1;
    const scriptClose = html.search(/<\/script>/i);
    const code = scriptClose !== -1 ? html.slice(codeStart, scriptClose) : html.slice(codeStart);
    jsExpressions = code.trim();
    html =
      scriptClose !== -1
        ? `${html.slice(0, scriptOpen)}${html.slice(scriptClose + '</script>'.length)}`
        : html.slice(0, scriptOpen);
  }

  return { css, html: html.trim(), jsExpressions };
}

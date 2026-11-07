/**
 * Removes everything that is not executable code, so a scanner cannot report a
 * construct that only looks live.
 *
 * Both the env-boundary ratchet and the import-integrity gate read raw source
 * with a regular expression, and a regex cannot tell a live import from an
 * example inside a string or a line that was commented out. The import gate
 * learned this the expensive way — it reported three "broken imports" that
 * existed only inside `// await import('./gone.js')` comments, which is exactly
 * the noise that gets a gate switched off.
 *
 * The scanners need different amounts of stripping, so the options are separate:
 *
 *   - `stripComments` removes comments only. The import gate uses this one,
 *     because an import specifier is *always* inside quotes — blanking quote
 *     contents would delete the very text it is looking for.
 *   - `stripCode` also blanks string and template literal contents. The
 *     env-boundary ratchet uses this one, because it counts `process.env`
 *     reads and a read written as `example_safe: "process.env.API_KEY"` in a
 *     security-guidance record is documentation, not a read.
 *   - `stripTemplates` removes comments and template literals, but keeps quoted
 *     strings. The import gate uses this one when it must not be fooled by
 *     generated code: a scaffold command that writes `export { X } from
 *     './X.js'` into a template literal is emitting a file, not importing one.
 *
 * All preserve every offset — blanked characters keep their position, and
 * newlines survive — so a reported line number still points at the real line.
 */

/**
 * @param {string} src raw source text
 * @param {{ quotes?: boolean, templates?: boolean }} opts what to blank
 * @returns {string} the source with the requested parts removed
 */
function strip(src, opts) {
  const { quotes = false, templates = false } = opts;
  let out = '';
  let i = 0;
  const n = src.length;

  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) out += src[k] === '\n' ? '\n' : ' ';
  };

  while (i < n) {
    const two = src.slice(i, i + 2);

    if (two === '/*') {
      const end = src.indexOf('*/', i + 2);
      blank(i, end === -1 ? n : end + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }

    if (two === '//') {
      const end = src.indexOf('\n', i + 2);
      blank(i, end === -1 ? n : end);
      i = end === -1 ? n : end;
      continue;
    }

    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      // A literal's delimiters stay so that adjacent code still parses as code;
      // only its contents are at issue.
      const blankContents = ch === '`' ? templates : quotes;
      out += ch;
      let k = i + 1;
      while (k < n) {
        if (src[k] === '\\') {
          out += blankContents ? '  ' : src.slice(k, k + 2);
          k += 2;
          continue;
        }
        if (src[k] === ch) break;
        out += src[k] === '\n' ? '\n' : blankContents ? ' ' : src[k];
        k += 1;
      }
      out += k < n ? src[k] : '';
      i = k + 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/** Removes comments, keeping string literal contents intact. */
export function stripComments(src) {
  return strip(src, {});
}

/** Removes comments and blanks the contents of every string literal. */
export function stripCode(src) {
  return strip(src, { quotes: true, templates: true });
}

/**
 * Removes comments and blanks template literals, keeping quoted strings.
 *
 * For scanners that must read specifiers inside quotes but must not be fooled
 * by a template literal that emits code rather than importing it.
 */
export function stripTemplates(src) {
  return strip(src, { templates: true });
}

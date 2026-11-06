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
 * The two scanners need different amounts of stripping, so both are exported:
 *
 *   - `stripComments` removes comments only. The import gate uses this one,
 *     because an import specifier is *always* inside quotes — blanking literal
 *     contents would delete the very text it is looking for.
 *   - `stripNonCode` also blanks the contents of quote and template literals.
 *     The env-boundary ratchet uses this one, because it counts `process.env`
 *     reads and a read written as `example_safe: "process.env.API_KEY"` in a
 *     security-guidance record is documentation, not a read.
 *
 * Both preserve every offset — blanked characters keep their position, and
 * newlines survive — so a reported line number still points at the real line.
 */

/**
 * @param {string} src raw source text
 * @param {boolean} blankLiterals also blank the contents of string literals
 * @returns {string} the source with the requested parts removed
 */
function strip(src, blankLiterals) {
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
      // A literal's delimiters stay so that adjacent code still parses as
      // code; only its contents are at issue.
      out += ch;
      let k = i + 1;
      while (k < n) {
        if (src[k] === '\\') {
          out += blankLiterals ? '  ' : src.slice(k, k + 2);
          k += 2;
          continue;
        }
        if (src[k] === ch) break;
        out += src[k] === '\n' ? '\n' : blankLiterals ? ' ' : src[k];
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
  return strip(src, false);
}

/** Removes comments and blanks the contents of string literals. */
export function stripNonCode(src) {
  return strip(src, true);
}

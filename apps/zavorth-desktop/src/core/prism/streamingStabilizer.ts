export interface StreamingSandboxedFragments {
  readonly html?: string;
  readonly css?: string;
  readonly jsFunctions?: string;
  readonly title?: string;
}

const INCOMPLETE_HEX_COLOR_RE = /^#[0-9a-fA-F]{1,5}$/;
const INCOMPLETE_URL_RE = /^https?:\/\/[^/\s]*$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Stabilizes partial JSON tool arguments while streaming so charts, metrics,
 * and declarative widgets avoid mid-token numeric jumps or broken URLs/colors.
 */
export function stabilizeStreamingArgs<T>(rawArgs: T, isStreaming: boolean): T {
  if (!isStreaming || rawArgs === null || rawArgs === undefined) {
    return rawArgs;
  }

  const stabilizeNode = (value: unknown, isTrailingLeaf: boolean): unknown => {
    if (Array.isArray(value)) {
      if (value.length === 0) return value;
      return value.map((item, idx) =>
        stabilizeNode(item, isTrailingLeaf && idx === value.length - 1),
      );
    }

    if (isPlainObject(value)) {
      const entries = Object.entries(value);
      const out: Record<string, unknown> = {};
      for (let i = 0; i < entries.length; i += 1) {
        const [key, val] = entries[i];
        const trailing = isTrailingLeaf && i === entries.length - 1;
        const stabilized = stabilizeNode(val, trailing);
        if (stabilized !== undefined) {
          out[key] = stabilized;
        }
      }
      return out;
    }

    if (isTrailingLeaf) {
      if (typeof value === 'number') {
        return Number.isFinite(value) ? undefined : undefined;
      }
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (INCOMPLETE_HEX_COLOR_RE.test(trimmed) || INCOMPLETE_URL_RE.test(trimmed)) {
          return undefined;
        }
      }
    }

    return value;
  };

  return stabilizeNode(rawArgs, true) as T;
}

/**
 * Drops only the arriving partial trailing row while a table/series streams.
 */
export function withoutIncompleteTrailingRow<T>(
  rows: readonly T[],
  isStreaming: boolean,
): readonly T[] {
  if (!isStreaming || rows.length <= 1) {
    return rows;
  }
  return rows.slice(0, rows.length - 1);
}

/**
 * Progressively assembles streaming HTML/CSS/JS fragments into a sandboxed
 * document that inherits host Zavorth CSS custom properties cleanly.
 */
export function assembleStreamingSandboxedDocument(
  fragments: StreamingSandboxedFragments,
): string {
  const safeCss = String(fragments.css ?? '').replace(/<\/style>/gi, '');
  const safeHtml = String(fragments.html ?? '');
  const safeJs = String(fragments.jsFunctions ?? '').replace(/<\/script>/gi, '');

  return [
    `<style>${safeCss}</style>`,
    safeHtml,
    safeJs.trim().length > 0 ? `<script>(function(){${safeJs}})();</script>` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Largest-remainder whole-percent allocator so breakdown bars always sum to 100%.
 */
export function allocateWholePercentages(values: readonly number[]): readonly number[] {
  const sanitized = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = sanitized.reduce((acc, v) => acc + v, 0);
  if (total <= 0) {
    return sanitized.map(() => 0);
  }
  const exact = sanitized.map((v) => (v / total) * 100);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((acc, v) => acc + v, 0);
  const order = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floors[order[i].idx] += 1;
    remainder -= 1;
  }
  return floors;
}

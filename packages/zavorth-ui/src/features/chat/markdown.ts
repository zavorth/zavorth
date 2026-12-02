/**
 * Small, dependency-free Markdown primitives used by the rich message body.
 *
 * The renderer deliberately owns its parser, but the fragile parts — table
 * rows, link destinations and reference definitions — live here so they can be
 * tested without mounting React.
 */

export type MarkdownTableAlignment = 'left' | 'center' | 'right' | null;

export interface MarkdownDestination {
  readonly url: string;
  readonly title?: string | undefined;
}

export interface MarkdownTable {
  readonly header: readonly string[];
  readonly alignments: readonly MarkdownTableAlignment[];
  readonly rows: readonly (readonly string[])[];
  /** First line after the table. */
  readonly endIndex: number;
}

export interface MarkdownReferenceMatch {
  readonly label: string;
  readonly reference: string;
  readonly rawLength: number;
}

const TABLE_DELIMITER_CELL = /^:?-+:?$/;

function unescapeMarkdown(value: string): string {
  return value.replace(/\\([\\`*_[\]{}()#+\-.!|>~])/g, '$1');
}

function isEscaped(value: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && value[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

/**
 * Splits one table row into cells. Pipes escaped with a backslash and pipes
 * inside inline code spans do not split a cell.
 */
export function splitMarkdownTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith('|')) {
    text = text.slice(1);
  }
  if (text.endsWith('|') && !isEscaped(text, text.length - 1)) {
    text = text.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  let inCode = false;
  let codeFenceLength = 0;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;

    if (char === '`') {
      let runLength = 1;
      while (text[i + runLength] === '`') {
        runLength += 1;
      }
      if (!inCode) {
        inCode = true;
        codeFenceLength = runLength;
      } else if (runLength === codeFenceLength) {
        inCode = false;
        codeFenceLength = 0;
      }
      current += '`'.repeat(runLength);
      i += runLength - 1;
      continue;
    }

    if (!inCode && char === '\\' && i + 1 < text.length) {
      const next = text[i + 1]!;
      if (next === '|' || next === '\\') {
        current += next;
        i += 1;
        continue;
      }
    }

    if (!inCode && char === '|') {
      cells.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  cells.push(current);
  return cells.map((cell) => unescapeMarkdown(cell.trim()));
}

/** True when the line contains a pipe that is neither escaped nor inside code. */
export function containsUnescapedPipe(line: string): boolean {
  let inCode = false;
  let codeFenceLength = 0;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;

    if (char === '`') {
      let runLength = 1;
      while (line[i + runLength] === '`') {
        runLength += 1;
      }
      if (!inCode) {
        inCode = true;
        codeFenceLength = runLength;
      } else if (runLength === codeFenceLength) {
        inCode = false;
        codeFenceLength = 0;
      }
      i += runLength - 1;
      continue;
    }

    if (!inCode && char === '|' && !isEscaped(line, i)) {
      return true;
    }
  }

  return false;
}

function parseTableAlignment(cell: string): MarkdownTableAlignment | undefined {
  const trimmed = cell.trim();
  if (!TABLE_DELIMITER_CELL.test(trimmed)) {
    return undefined;
  }
  const left = trimmed.startsWith(':');
  const right = trimmed.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return null;
}

/**
 * Parses a GFM-style table beginning at `startIndex`. The header may omit the
 * leading and trailing pipes; the delimiter row is consumed and never rendered.
 */
export function parseMarkdownTable(
  lines: readonly string[],
  startIndex: number,
): MarkdownTable | null {
  const headerLine = lines[startIndex] ?? '';
  const delimiterLine = lines[startIndex + 1] ?? '';
  if (!containsUnescapedPipe(headerLine) || !containsUnescapedPipe(delimiterLine)) {
    return null;
  }

  const header = splitMarkdownTableRow(headerLine);
  const delimiter = splitMarkdownTableRow(delimiterLine);
  if (header.length === 0 || delimiter.length !== header.length) {
    return null;
  }

  const alignments: MarkdownTableAlignment[] = [];
  for (const cell of delimiter) {
    const alignment = parseTableAlignment(cell);
    if (alignment === undefined) {
      return null;
    }
    alignments.push(alignment);
  }

  const rows: string[][] = [];
  let cursor = startIndex + 2;
  while (cursor < lines.length) {
    const line = lines[cursor] ?? '';
    if (!line.trim() || !containsUnescapedPipe(line)) {
      break;
    }
    const cells = splitMarkdownTableRow(line);
    const normalized = header.map((_, index) => cells[index] ?? '');
    rows.push(normalized);
    cursor += 1;
  }

  return { header, alignments, rows, endIndex: cursor };
}

function parseDestinationTitle(raw: string): string | null | undefined {
  if (!raw) return undefined;
  const first = raw[0];
  const last = raw[raw.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return unescapeMarkdown(raw.slice(1, -1));
  }
  if (first === '(' && last === ')') {
    return unescapeMarkdown(raw.slice(1, -1));
  }
  return null;
}

/**
 * Parses the content of a Markdown link/image destination, including the
 * optional title. Returns `null` when the destination is malformed.
 */
export function parseMarkdownDestination(raw: string): MarkdownDestination | null {
  const text = raw.trim();
  if (!text) return null;

  let url = '';
  let rest = '';
  if (text.startsWith('<')) {
    const closing = text.indexOf('>');
    if (closing < 0) return null;
    url = text.slice(1, closing);
    rest = text.slice(closing + 1).trim();
  } else {
    let index = 0;
    let escaped = false;
    for (; index < text.length; index += 1) {
      const char = text[index]!;
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (/\s/.test(char)) {
        break;
      }
    }
    url = text.slice(0, index);
    rest = text.slice(index).trim();
  }

  if (!url) return null;
  const title = parseDestinationTitle(rest);
  if (title === null) return null;

  return {
    url: unescapeMarkdown(url),
    ...(title !== undefined ? { title } : {}),
  };
}

/** Normalizes a reference label the way CommonMark compares them. */
export function normalizeMarkdownReferenceLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when the line is a reference definition (`[label]: destination`). */
export function isMarkdownLinkDefinitionLine(line: string): boolean {
  return /^ {0,3}\[[^\]\n]+\]:\s*\S/.test(line);
}

/**
 * Collects reference definitions from a document. Fenced code blocks are
 * ignored so a code sample cannot change how the prose is rendered.
 */
export function collectMarkdownLinkDefinitions(
  lines: readonly string[],
): Map<string, MarkdownDestination> {
  const definitions = new Map<string, MarkdownDestination>();
  let fenceMarker: string | null = null;

  for (const line of lines) {
    const trimmed = line.trimStart();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      if (fenceMarker === null) {
        fenceMarker = marker;
      } else if (fenceMarker === marker) {
        fenceMarker = null;
      }
      continue;
    }
    if (fenceMarker !== null) continue;

    const match = line.match(/^ {0,3}\[([^\]\n]+)\]:\s*(.+)$/);
    if (!match || !match[1] || !match[2]) continue;
    const destination = parseMarkdownDestination(match[2]);
    if (!destination) continue;
    const key = normalizeMarkdownReferenceLabel(match[1]);
    if (!definitions.has(key)) {
      definitions.set(key, destination);
    }
  }

  return definitions;
}

/** Matches `[label][reference]` at the start of the input. */
export function matchLeadingMarkdownReferenceLink(
  input: string,
): MarkdownReferenceMatch | null {
  const match = input.match(/^\[([^\]\n]+)\]\[([^\]\n]*)\]/);
  if (!match || !match[1]) return null;
  return {
    label: match[1],
    reference: match[2] || match[1],
    rawLength: match[0].length,
  };
}

/** Matches the shortcut form `[reference]` when it is not followed by `(` or `[`. */
export function matchLeadingMarkdownShortcutReference(
  input: string,
): MarkdownReferenceMatch | null {
  const match = input.match(/^\[([^\]\n]+)\](?!\s*[\[(])/);
  if (!match || !match[1]) return null;
  return {
    label: match[1],
    reference: match[1],
    rawLength: match[0].length,
  };
}

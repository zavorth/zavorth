/**
 * Inline reference parser and gateway resolver port for `@file`, `#path`, `/cmd`, `:url`.
 */

export type ReferenceTrigger = '@' | '#' | '/' | ':';
export type ReferenceKind = 'file' | 'path' | 'command' | 'url';

export interface ReferenceCandidate {
  readonly kind: ReferenceKind;
  readonly id: string;
  readonly label: string;
  readonly insertText: string;
  readonly detail?: string;
}

export interface ParsedReferenceToken {
  readonly trigger: ReferenceTrigger;
  readonly query: string;
  readonly startIndex: number;
  readonly endIndex: number;
}

export interface ReferenceResolverPort {
  searchFiles(query: string): Promise<readonly ReferenceCandidate[]>;
  searchPaths(query: string): Promise<readonly ReferenceCandidate[]>;
  listCommands(query: string): Promise<readonly ReferenceCandidate[]>;
  searchUrls(query: string): Promise<readonly ReferenceCandidate[]>;
}

export interface ReferenceResolutionResult {
  readonly trigger: ReferenceTrigger;
  readonly query: string;
  readonly items: readonly ReferenceCandidate[];
  readonly notFound: boolean;
}

const VALID_TRIGGERS = new Set<ReferenceTrigger>(['@', '#', '/', ':']);

/**
 * Extracts an active reference token immediately preceding `cursorIndex`.
 */
export function parseReferenceToken(
  text: string,
  cursorIndex: number,
): ParsedReferenceToken | null {
  const safeCursor = Math.min(Math.max(0, cursorIndex), text.length);
  const before = text.slice(0, safeCursor);
  const match = before.match(/(?:^|\s)([@#/:])([^\s]*)$/);
  if (!match) return null;

  const trigger = match[1] as ReferenceTrigger;
  if (!VALID_TRIGGERS.has(trigger)) return null;

  const query = match[2] ?? '';
  const startIndex = safeCursor - query.length - 1;
  return {
    trigger,
    query,
    startIndex,
    endIndex: safeCursor,
  };
}

/**
 * Resolves a reference token against the injected gateway/workspace port.
 */
export async function resolveReferences(
  port: ReferenceResolverPort,
  trigger: ReferenceTrigger,
  query: string,
): Promise<ReferenceResolutionResult> {
  let items: readonly ReferenceCandidate[] = [];
  switch (trigger) {
    case '@':
      items = await port.searchFiles(query);
      break;
    case '#':
      items = await port.searchPaths(query);
      break;
    case '/':
      items = await port.listCommands(query);
      break;
    case ':':
      items = await port.searchUrls(query);
      break;
  }

  return {
    trigger,
    query,
    items,
    notFound: items.length === 0,
  };
}

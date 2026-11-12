/**
 * Agent mentions.
 *
 * A mention is a plain `@handle` token inside the composer's text. This module
 * answers two questions and owns both answers:
 *
 *   - "what is the user typing right now?" — the query the autocomplete shows;
 *   - "who is addressed in this text?" — the agents a message is delivered to.
 *
 * It is pure on purpose: no store, no DOM, no clock. The composer asks it
 * what to suggest, the session bus asks it whom to deliver to, and the tests
 * ask it what it means.
 *
 * The composer is a single-line input, so the grammar is deliberately small: a
 * token starts at an `@` that is not glued to a word and runs over
 * `[A-Za-z0-9._-]`.
 */

/** The maximum number of agents offered at once. */
const MAX_RESULTS = 8;

const HANDLE_CHARACTER = /[A-Za-z0-9._-]/;
const WORD_CHARACTER = /[A-Za-z0-9_]/;

/** An agent of the roster, reduced to what a mention needs. */
export interface MentionSource {
  readonly id: string;
  readonly name: string;
  readonly role: string;
}

/** An agent that can be addressed with a mention. */
export interface MentionCandidate {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly role: string;
}

/** The mention token the caret currently sits in. */
export interface MentionQuery {
  /** Index of the `@` character. */
  readonly start: number;
  /** Index just after the typed token. */
  readonly end: number;
  /** The typed token without the `@`, lowercased. */
  readonly text: string;
}

/** A mention resolved against the roster. */
export interface ResolvedMention {
  readonly botId: string;
  readonly handle: string;
  /** Index of the `@` character. */
  readonly start: number;
  /** Index just after the handle. */
  readonly end: number;
}

/**
 * Reduces a name to the slug a mention may use.
 *
 * `"Sentinel Guard"` becomes `"sentinel-guard"`; the separators a person
 * cannot type are the ones that go away.
 */
export function slugifyHandle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Builds the mention candidates of a roster.
 *
 * The handle is the agent id, exactly the handle the roster displays, so what
 * the composer inserts is what the user already sees.
 */
export function buildMentionCandidates(bots: readonly MentionSource[]): MentionCandidate[] {
  return bots.map((bot) => ({
    id: bot.id,
    handle: bot.id,
    name: bot.name,
    role: bot.role,
  }));
}

/**
 * Finds the mention token the caret sits in.
 *
 * The token may open anywhere in the text. It is rejected when the `@` is
 * glued to a word (an e-mail address), when it follows another `@`, or when
 * it is inside inline code.
 */
export function findMentionQuery(text: string, caret: number): MentionQuery | null {
  const position = Math.max(0, Math.min(caret, text.length));

  let tokenStart = position;
  while (tokenStart > 0 && HANDLE_CHARACTER.test(text[tokenStart - 1] ?? '')) {
    tokenStart -= 1;
  }

  if (tokenStart === 0 || text[tokenStart - 1] !== '@') return null;

  const start = tokenStart - 1;
  if (start > 0 && !isMentionBoundary(text, start)) return null;

  return { start, end: position, text: text.slice(start + 1, position).toLowerCase() };
}

/**
 * Orders the agents that answer a query.
 *
 * An exact handle comes first, then a handle prefix, then the name. The
 * collapsed forms let a person type `sentinelguard` for `sentinel-guard`.
 */
export function filterMentionCandidates(
  candidates: readonly MentionCandidate[],
  query: string,
): MentionCandidate[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return candidates.slice(0, MAX_RESULTS);

  const scored = candidates
    .map((candidate) => ({ candidate, score: matchScore(candidate, needle) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => left.score - right.score);

  return scored.slice(0, MAX_RESULTS).map((entry) => entry.candidate);
}

/**
 * Resolves every agent addressed by a text.
 *
 * An agent addressed twice is reported once. A handle that belongs to nobody
 * is left alone — it is ordinary prose, not a delivery instruction.
 */
export function resolveMentions(
  text: string,
  candidates: readonly MentionCandidate[],
): ResolvedMention[] {
  const resolved: ResolvedMention[] = [];
  const addressed = new Set<string>();

  for (const match of text.matchAll(/@([A-Za-z0-9._-]+)/g)) {
    const start = match.index ?? 0;
    if (!isMentionBoundary(text, start)) continue;

    const token = match[1]?.toLowerCase() ?? '';
    const candidate = candidates.find((entry) => matchesToken(entry, token));
    if (!candidate || addressed.has(candidate.id)) continue;

    addressed.add(candidate.id);
    resolved.push({
      botId: candidate.id,
      handle: candidate.handle,
      start,
      end: start + match[0].length,
    });
  }

  return resolved;
}

/**
 * Whether an `@` at the given index opens a mention.
 *
 * The `@` must not follow a word character (that is an e-mail address), must
 * not follow another `@`, and must not sit inside inline code.
 */
function isMentionBoundary(text: string, index: number): boolean {
  if (index === 0) return true;

  const previous = text[index - 1] ?? '';
  if (WORD_CHARACTER.test(previous)) return false;
  if (previous === '`' || previous === '@') return false;
  return true;
}

/** The forms a candidate answers to, from the most to the least specific. */
interface MentionForms {
  readonly handle: string;
  readonly collapsed: string;
  readonly name: string;
  readonly collapsedName: string;
}

function formsOf(candidate: MentionCandidate): MentionForms {
  const handle = candidate.handle.toLowerCase();
  const name = slugifyHandle(candidate.name);
  return {
    handle,
    collapsed: handle.replace(/[^a-z0-9]/g, ''),
    name,
    collapsedName: name.replace(/-/g, ''),
  };
}

/** The rank of a candidate for a query; a negative rank is no match at all. */
function matchScore(candidate: MentionCandidate, needle: string): number {
  const forms = formsOf(candidate);
  const collapsedNeedle = needle.replace(/[^a-z0-9]/g, '');

  if (forms.handle === needle) return 0;
  if (forms.collapsed === collapsedNeedle) return 1;
  if (forms.handle.startsWith(needle)) return 2;
  if (forms.collapsed.startsWith(collapsedNeedle)) return 3;
  if (forms.name.startsWith(needle)) return 4;
  if (forms.collapsedName.startsWith(collapsedNeedle)) return 5;
  return -1;
}

/** Whether a typed token names a candidate. */
function matchesToken(candidate: MentionCandidate, token: string): boolean {
  const forms = formsOf(candidate);
  const collapsedToken = token.replace(/[^a-z0-9]/g, '');

  return (
    forms.handle === token ||
    forms.collapsed === collapsedToken ||
    forms.name === token ||
    forms.collapsedName === collapsedToken
  );
}

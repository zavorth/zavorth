export interface ParsedCitation {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly domain: string;
  readonly faviconUrl?: string | undefined;
  readonly snippet?: string | undefined;
}

const CITATION_DIRECTIVE_GLOBAL_RE = /::citation\{([^}]+)\}/gi;
const LEADING_CITATION_RE = /^::citation\{([^}]+)\}/i;
const ATTR_PAIR_RE = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;

function normalizeSafeHttpUrl(raw: string | undefined): { url: string; domain: string } | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return {
      url: parsed.toString(),
      domain: parsed.hostname.toLowerCase().replace(/^www\./, ''),
    };
  } catch {
    return null;
  }
}

export function parseCitationAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  ATTR_PAIR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_PAIR_RE.exec(rawAttrs)) !== null) {
    const key = match[1]?.toLowerCase();
    if (!key) continue;
    attrs[key] = (match[2] ?? match[3] ?? match[4] ?? '').trim();
  }
  return attrs;
}

export function buildParsedCitation(
  rawAttrs: string,
  fallbackId: string,
): ParsedCitation | null {
  const attrs = parseCitationAttrs(rawAttrs);
  const safe = normalizeSafeHttpUrl(attrs.url);
  if (!safe) return null;

  const domain = attrs.domain || safe.domain;
  const title = attrs.title || domain;
  const id = attrs.id || fallbackId;
  const faviconRaw = attrs.favicon;
  const safeFavicon = faviconRaw ? normalizeSafeHttpUrl(faviconRaw)?.url : undefined;
  const snippet = attrs.snippet || undefined;

  return {
    id,
    url: safe.url,
    title,
    domain,
    faviconUrl: safeFavicon,
    snippet,
  };
}

/**
 * Matches one or more consecutive `::citation{...}` directives at the start of
 * `input` (optionally separated by whitespace, commas, or semicolons) so
 * adjacent citations render as a compact grouped pill (`Source +N`).
 */
export function matchLeadingCitationGroup(
  input: string,
): { citations: ParsedCitation[]; rawLength: number } | null {
  const first = input.match(LEADING_CITATION_RE);
  if (!first || !first[1]) return null;

  const firstCitation = buildParsedCitation(first[1], '1');
  if (!firstCitation) return null;

  const citations: ParsedCitation[] = [firstCitation];
  const seenUrls = new Set<string>([firstCitation.url]);
  let consumed = first[0].length;

  while (consumed < input.length) {
    const rest = input.slice(consumed);
    const sepMatch = rest.match(/^[\s,;]+/);
    const sepLen = sepMatch ? sepMatch[0].length : 0;
    const nextSlice = rest.slice(sepLen);
    const nextMatch = nextSlice.match(LEADING_CITATION_RE);
    if (!nextMatch || !nextMatch[1]) {
      break;
    }
    const nextCitation = buildParsedCitation(nextMatch[1], String(citations.length + 1));
    if (nextCitation && !seenUrls.has(nextCitation.url)) {
      seenUrls.add(nextCitation.url);
      citations.push(nextCitation);
    }
    consumed += sepLen + nextMatch[0].length;
  }

  return { citations, rawLength: consumed };
}

/**
 * Extracts deduplicated citations from `::citation{...}` directives across a
 * message body for the ChatGPT-style expandable Sources cluster drawer.
 */
export function extractCitationsFromText(text: string): ParsedCitation[] {
  if (!text || !text.includes('::citation{')) {
    return [];
  }

  const byUrl = new Map<string, ParsedCitation>();
  CITATION_DIRECTIVE_GLOBAL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CITATION_DIRECTIVE_GLOBAL_RE.exec(text)) !== null) {
    const rawAttrs = match[1];
    if (!rawAttrs) continue;
    const parsed = buildParsedCitation(rawAttrs, String(byUrl.size + 1));
    if (!parsed) continue;
    if (!byUrl.has(parsed.url)) {
      byUrl.set(parsed.url, parsed);
    }
  }

  return Array.from(byUrl.values());
}

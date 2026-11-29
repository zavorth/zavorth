export interface ParsedCitation {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly domain: string;
  readonly faviconUrl?: string | undefined;
  readonly snippet?: string | undefined;
}

export interface DomainBadgeDescriptor {
  readonly initials: string;
  readonly toneClass: string;
}

const DOMAIN_BADGE_TONES: readonly string[] = [
  'bg-zv-accent-soft text-zv-accent border-zv-line-subtle',
  'bg-zv-success-soft text-zv-success border-zv-line-subtle',
  'bg-zv-warning-soft text-zv-warning border-zv-line-subtle',
  'bg-zv-info-soft text-zv-info border-zv-line-subtle',
  'bg-zv-raised text-zv-primary border-zv-line-subtle',
];

/**
 * Computes a deterministic initials monogram and semantic theme-token badge
 * class for any domain so source icons never fall back to a plain gray globe.
 */
export function getDomainBadgeDescriptor(domainOrHost: string): DomainBadgeDescriptor {
  const clean =
    String(domainOrHost || 'web')
      .trim()
      .toLowerCase()
      .replace(/^www\./, '') || 'web';

  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }

  const root = clean.split('.')[0] || 'w';
  const initials = root.slice(0, 1).toUpperCase();
  const toneClass = DOMAIN_BADGE_TONES[Math.abs(hash) % DOMAIN_BADGE_TONES.length]!;
  return { initials, toneClass };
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

/**
 * Normalizes LLM-emitted spaces and trailing punctuation around citation pills
 * (`text ::citation{...}.` -> `text. ::citation{...}`) so prose punctuation
 * stays attached cleanly to the sentence instead of floating after the pill.
 */
export function normalizeCitationPunctuation(text: string): string {
  if (!text || !text.includes('::citation{')) {
    return text;
  }
  return text.replace(
    /[ \t]+((?:::citation\{[^}]+\}(?:[ \t,;]*))+)([.,;:!?])/g,
    (_m, group: string, punct: string) => `${punct} ${group.trimEnd()}`,
  );
}

const MANUAL_SOURCES_FOOTER_RE =
  /^\s*(?:\*\*|__)?(?:fontes|sources|refer[êe]ncias|references)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(?:\[[^\]]+\]\(https?:\/\/[^)]+\)(?:\s*[·•,|/]\s*)?)+\s*$/i;

/**
 * Strips redundant trailing `Sources: [A](...) · [B](...)` lines when inline
 * `::citation{...}` directives already populate `SourcesClusterDrawer`.
 */
export function stripRedundantSourcesFooter(text: string): string {
  if (!text || !text.includes('::citation{')) {
    return text;
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  while (lines.length > 0) {
    const last = (lines[lines.length - 1] ?? '').trim();
    if (!last) {
      lines.pop();
      continue;
    }
    if (MANUAL_SOURCES_FOOTER_RE.test(last)) {
      lines.pop();
      continue;
    }
    break;
  }
  return lines.join('\n');
}

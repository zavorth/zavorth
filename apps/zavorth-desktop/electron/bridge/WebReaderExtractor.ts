import net from 'node:net';

export interface ReaderOutgoingLink {
  readonly title: string;
  readonly url: string;
}

export interface BrowserReaderResult {
  readonly ok: boolean;
  readonly url: string;
  readonly finalUrl: string;
  readonly host: string;
  readonly statusCode: number;
  readonly frameBlocked: boolean;
  readonly frameBlockReason?: string;
  readonly title: string;
  readonly description?: string;
  readonly faviconUrl?: string;
  readonly heroImageUrl?: string;
  readonly paragraphs: readonly string[];
  readonly links: readonly ReaderOutgoingLink[];
  readonly error?: string;
}

const MAX_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 8_000;

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (net.isIP(host) === 0) return false;
  if (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  const octets = host.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n))) return false;
  const [a, b] = octets;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export function decodeHtmlEntities(text: string): string {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripTagsAndCollapse(raw: string): string {
  return decodeHtmlEntities(String(raw || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectFrameBlocking(headers: Headers): {
  readonly blocked: boolean;
  readonly reason?: string;
} {
  const xfo = String(headers.get('x-frame-options') || '').trim().toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return { blocked: true, reason: `X-Frame-Options: ${xfo}` };
  }

  const csp = String(headers.get('content-security-policy') || '');
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (faMatch?.[1]) {
    const directive = faMatch[1].trim().toLowerCase();
    if (directive === "'none'" || directive === "'self'" || !directive.includes('*')) {
      return { blocked: true, reason: `CSP frame-ancestors ${directive}` };
    }
  }

  return { blocked: false };
}

function resolveSafeHttpUrl(candidate: string | undefined, baseUrl: string): string | undefined {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return undefined;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return undefined;
    }
    if (isPrivateOrLoopbackHost(resolved.hostname)) {
      return undefined;
    }
    return resolved.toString();
  } catch {
    return undefined;
  }
}

function extractMetaContent(html: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const p1 = new RegExp(
    `<meta\\b[^>]*(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i',
  );
  const p2 = new RegExp(
    `<meta\\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']${escaped}["'][^>]*>`,
    'i',
  );
  const m = html.match(p1) ?? html.match(p2);
  return m?.[1] ? decodeHtmlEntities(m[1].trim()) : undefined;
}

export function parseReaderDocumentFromHtml(
  rawHtml: string,
  pageUrl: string,
  headers?: Headers,
  statusCode = 200,
): BrowserReaderResult {
  const parsedUrl = new URL(pageUrl);
  const host = parsedUrl.hostname.replace(/^www\./i, '');
  const framing = headers ? detectFrameBlocking(headers) : { blocked: false };

  const titleMatch = rawHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title =
    extractMetaContent(rawHtml, 'og:title') ||
    (titleMatch?.[1] ? stripTagsAndCollapse(titleMatch[1]) : '') ||
    host;

  const description =
    extractMetaContent(rawHtml, 'og:description') ||
    extractMetaContent(rawHtml, 'description');

  const faviconMatch =
    rawHtml.match(
      /<link\b[^>]*rel=["'][^"']*\b(?:icon|shortcut icon|apple-touch-icon)\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i,
    ) ||
    rawHtml.match(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*\b(?:icon|shortcut icon|apple-touch-icon)\b[^"']*["'][^>]*>/i,
    );
  const faviconUrl =
    resolveSafeHttpUrl(faviconMatch?.[1], pageUrl) ??
    resolveSafeHttpUrl('/favicon.ico', parsedUrl.origin);

  const heroImageUrl =
    resolveSafeHttpUrl(extractMetaContent(rawHtml, 'og:image:secure_url'), pageUrl) ||
    resolveSafeHttpUrl(extractMetaContent(rawHtml, 'og:image'), pageUrl) ||
    resolveSafeHttpUrl(extractMetaContent(rawHtml, 'twitter:image'), pageUrl);

  const cleanedHtml = rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(?:nav|footer|header|aside)\b[\s\S]*?<\/(?:nav|footer|header|aside)>/gi, ' ');

  const mainSection =
    cleanedHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
    cleanedHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
    cleanedHtml;

  const paragraphBlocks = Array.from(
    mainSection.matchAll(/<(p|h1|h2|h3|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi),
  )
    .map((m) => stripTagsAndCollapse(m[2] || ''))
    .filter((text) => text.length >= 28)
    .filter((text, idx, arr) => arr.indexOf(text) === idx)
    .slice(0, 18);

  const links: ReaderOutgoingLink[] = [];
  const seenLinks = new Set<string>();
  for (const anchor of mainSection.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const resolved = resolveSafeHttpUrl(anchor[1], pageUrl);
    if (!resolved || seenLinks.has(resolved)) continue;
    const anchorTitle = stripTagsAndCollapse(anchor[2] || '');
    if (anchorTitle.length < 4) continue;
    seenLinks.add(resolved);
    links.push({ title: anchorTitle.slice(0, 96), url: resolved });
    if (links.length >= 8) break;
  }

  return {
    ok: true,
    url: pageUrl,
    finalUrl: pageUrl,
    host,
    statusCode,
    frameBlocked: framing.blocked,
    frameBlockReason: framing.reason,
    title: title.slice(0, 180),
    description: description?.slice(0, 320),
    faviconUrl,
    heroImageUrl,
    paragraphs: paragraphBlocks,
    links,
  };
}

export async function fetchBrowserReaderPage(rawUrl: string): Promise<BrowserReaderResult> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return {
      ok: false,
      url: rawUrl,
      finalUrl: rawUrl,
      host: '',
      statusCode: 0,
      frameBlocked: false,
      title: 'Invalid URL',
      paragraphs: [],
      links: [],
      error: 'Invalid URL',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      url: parsed.toString(),
      finalUrl: parsed.toString(),
      host: parsed.hostname,
      statusCode: 0,
      frameBlocked: false,
      title: parsed.hostname || 'Unsupported URL',
      paragraphs: [],
      links: [],
      error: `Unsupported protocol: ${parsed.protocol}`,
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      url: parsed.toString(),
      finalUrl: parsed.toString(),
      host: parsed.hostname,
      statusCode: 0,
      frameBlocked: false,
      title: parsed.hostname,
      paragraphs: [],
      links: [],
      error: 'Local or private network addresses do not require reader extraction.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
    (timer as unknown as { unref: () => void }).unref();
  }

  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });

    const finalUrl = response.url || parsed.toString();
    const framing = detectFrameBlocking(response.headers);
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();

    if (!response.ok) {
      return {
        ok: false,
        url: parsed.toString(),
        finalUrl,
        host: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        statusCode: response.status,
        frameBlocked: framing.blocked,
        frameBlockReason: framing.reason,
        title: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        paragraphs: [],
        links: [],
        error: `HTTP ${response.status}`,
      };
    }

    if (contentType && !/(text\/html|text\/plain|application\/xhtml\+xml)/.test(contentType)) {
      return {
        ok: true,
        url: parsed.toString(),
        finalUrl,
        host: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        statusCode: response.status,
        frameBlocked: framing.blocked,
        frameBlockReason: framing.reason,
        title: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        paragraphs: [],
        links: [],
      };
    }

    const rawText = (await response.text()).slice(0, MAX_BYTES);
    return parseReaderDocumentFromHtml(rawText, finalUrl, response.headers, response.status);
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out'
        : error instanceof Error
        ? error.message
        : String(error);
    return {
      ok: false,
      url: parsed.toString(),
      finalUrl: parsed.toString(),
      host: parsed.hostname.replace(/^www\./i, ''),
      statusCode: 0,
      frameBlocked: false,
      title: parsed.hostname.replace(/^www\./i, ''),
      paragraphs: [],
      links: [],
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
